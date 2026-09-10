<script setup lang="ts">
import { computed, onMounted, ref } from 'vue';
import { useRouter } from 'vue-router';
import { api, ApiError, type TeamMember, type TeamRole, type WikiTeam } from '@/services/api';
import { useWikiStore } from '@/stores/wiki';

const wiki = useWikiStore();
const router = useRouter();
const teams = ref<WikiTeam[]>([]);
const selected = ref<WikiTeam | null>(null);
const members = ref<TeamMember[]>([]);
const loading = ref(true);
const saving = ref(false);
const error = ref('');
const newName = ref('');
const newDescription = ref('');
const searchQuery = ref('');
const searchResults = ref<{ id: string; name: string; avatarUrl?: string }[]>([]);
const spaceName = ref('');
const extraTeamId = ref('');
const extraTeamRole = ref<'viewer' | 'editor'>('viewer');
const spaceAllowedTeams = ref<{ teamId: string; role: 'viewer' | 'editor' }[]>([]);
const spaceAllowedUserIds = ref('');

const canManage = computed(() => wiki.isPlatformAdmin || selected.value?.myRole === 'owner' || selected.value?.myRole === 'admin');

function message(e: unknown) {
  return e instanceof ApiError || e instanceof Error ? e.message : '操作失败';
}

async function loadTeams(selectId?: string) {
  loading.value = true;
  error.value = '';
  try {
    teams.value = (await api.listTeams()).teams;
    const id = selectId ?? selected.value?.id;
    const next = teams.value.find((team) => team.id === id) ?? teams.value[0] ?? null;
    selected.value = next;
    members.value = next ? (await api.listTeamMembers(next.id)).members : [];
  } catch (e) { error.value = message(e); }
  finally { loading.value = false; }
}

async function choose(team: WikiTeam) {
  selected.value = team;
  searchResults.value = [];
  searchQuery.value = '';
  try { members.value = (await api.listTeamMembers(team.id)).members; }
  catch (e) { error.value = message(e); }
}

async function createTeam() {
  if (!newName.value.trim()) return;
  saving.value = true;
  try {
    const { team } = await api.createTeam({ name: newName.value.trim(), description: newDescription.value.trim() });
    newName.value = ''; newDescription.value = '';
    await loadTeams(team.id);
  } catch (e) { error.value = message(e); }
  finally { saving.value = false; }
}

async function searchUsers() {
  if (!searchQuery.value.trim()) return;
  try {
    const memberIds = new Set(members.value.map((member) => member.id));
    searchResults.value = (await api.searchUsers(searchQuery.value.trim())).users.filter((user) => !memberIds.has(user.id));
  }
  catch (e) { error.value = message(e); }
}

async function addMember(userId: string) {
  if (!selected.value) return;
  try {
    await api.addTeamMembers(selected.value.id, [userId]);
    members.value = (await api.listTeamMembers(selected.value.id)).members;
    searchResults.value = searchResults.value.filter((user) => user.id !== userId);
    await loadTeams(selected.value.id);
  } catch (e) { error.value = message(e); }
}

async function changeRole(member: TeamMember, event: Event) {
  if (!selected.value) return;
  const role = (event.target as HTMLSelectElement).value as TeamRole;
  try { await api.updateTeamMember(selected.value.id, member.id, role); member.role = role; }
  catch (e) { error.value = message(e); }
}

async function removeMember(member: TeamMember) {
  if (!selected.value || !confirm(`确定移除“${member.name}”吗？`)) return;
  try {
    await api.removeTeamMember(selected.value.id, member.id);
    members.value = members.value.filter((item) => item.id !== member.id);
  } catch (e) { error.value = message(e); }
}

async function createTeamSpace() {
  if (!selected.value || !spaceName.value.trim()) return;
  saving.value = true;
  try {
    const allowedUserIds = [...new Set(spaceAllowedUserIds.value.split(/[,，\s]+/).map((id) => id.trim()).filter(Boolean))];
    await api.createSpace({
      name: spaceName.value.trim(), teamId: selected.value.id, visibility: 'team',
      allowedTeams: spaceAllowedTeams.value, allowedUserIds,
    });
    spaceName.value = '';
    spaceAllowedTeams.value = [];
    spaceAllowedUserIds.value = '';
    await wiki.bootstrap();
    await loadTeams(selected.value.id);
  } catch (e) { error.value = message(e); }
  finally { saving.value = false; }
}

function addAllowedTeam() {
  if (!extraTeamId.value || extraTeamId.value === selected.value?.id) return;
  spaceAllowedTeams.value = [
    ...spaceAllowedTeams.value.filter((item) => item.teamId !== extraTeamId.value),
    { teamId: extraTeamId.value, role: extraTeamRole.value },
  ];
  extraTeamId.value = '';
}

function teamName(id: string) {
  return teams.value.find((team) => team.id === id)?.name ?? id;
}

function openTemplateLibrary() {
  if (!selected.value) return;
  router.push({ name: 'team-templates', params: { teamId: selected.value.id } });
}

onMounted(() => loadTeams());
</script>

<template>
  <div class="iwiki-container iwiki-container--wide teams-page iwiki-animate-in">
    <header class="teams-head">
      <div><h1>团队与用户组</h1><p>按班级、社团或项目组管理成员和知识空间。</p></div>
    </header>
    <p v-if="error" class="teams-error">{{ error }}</p>
    <div class="teams-layout">
      <aside class="teams-panel iwiki-surface">
        <h2>我的团队</h2>
        <button v-for="team in teams" :key="team.id" class="team-item" :class="{ active: selected?.id === team.id }" @click="choose(team)">
          <strong>{{ team.name }}</strong><span>{{ team.memberCount }} 人 · {{ team.spaceCount }} 个空间</span>
        </button>
        <p v-if="!loading && !teams.length" class="teams-muted">还没有加入团队</p>
        <form class="teams-form" @submit.prevent="createTeam">
          <h3>创建用户组</h3>
          <SlInput v-model="newName" placeholder="例如：2026级软工1班" />
          <SlInput v-model="newDescription" placeholder="简介（可选）" />
          <SlButton type="submit" size="sm" :disabled="saving || !newName.trim()">创建</SlButton>
        </form>
      </aside>

      <main v-if="selected" class="teams-panel iwiki-surface">
        <div class="team-title">
          <div><h2>{{ selected.name }}</h2><p>{{ selected.description || '暂无简介' }}</p></div>
          <div class="team-title-actions">
            <SlButton size="sm" variant="secondary" @click="openTemplateLibrary">文档模板库</SlButton>
            <SlTag>{{ selected.myRole ?? '平台管理员' }}</SlTag>
          </div>
        </div>

        <section v-if="canManage" class="teams-section">
          <h3>创建团队空间</h3>
          <form class="teams-row" @submit.prevent="createTeamSpace">
            <SlInput v-model="spaceName" placeholder="团队空间名称" />
            <SlButton type="submit" size="sm" :disabled="saving || !spaceName.trim()">创建空间</SlButton>
          </form>
          <div class="space-permissions">
            <label>额外授权用户组</label>
            <div class="teams-row">
              <select v-model="extraTeamId">
                <option value="">选择其他用户组</option>
                <option v-for="team in teams.filter((item) => item.id !== selected?.id)" :key="team.id" :value="team.id">{{ team.name }}</option>
              </select>
              <select v-model="extraTeamRole"><option value="viewer">只读</option><option value="editor">可编辑</option></select>
              <SlButton size="sm" variant="secondary" :disabled="!extraTeamId" @click="addAllowedTeam">添加授权</SlButton>
            </div>
            <div v-if="spaceAllowedTeams.length" class="permission-tags">
              <button v-for="item in spaceAllowedTeams" :key="item.teamId" type="button" @click="spaceAllowedTeams = spaceAllowedTeams.filter((x) => x.teamId !== item.teamId)">
                {{ teamName(item.teamId) }} · {{ item.role === 'editor' ? '可编辑' : '只读' }} ×
              </button>
            </div>
            <label>额外授权用户</label>
            <SlInput v-model="spaceAllowedUserIds" placeholder="输入用户 ID，多个用逗号分隔" />
          </div>
        </section>

        <section v-if="canManage" class="teams-section">
          <h3>添加成员</h3>
          <form class="teams-row" @submit.prevent="searchUsers">
            <SlInput v-model="searchQuery" placeholder="搜索姓名、邮箱或用户 ID" />
            <SlButton type="submit" size="sm" variant="secondary">搜索</SlButton>
          </form>
          <div v-if="searchResults.length" class="search-results">
            <div v-for="user in searchResults" :key="user.id" class="member-row">
              <span>{{ user.name }} <small>{{ user.id }}</small></span>
              <SlButton size="sm" @click="addMember(user.id)">加入</SlButton>
            </div>
          </div>
        </section>

        <section class="teams-section">
          <h3>成员（{{ members.length }}）</h3>
          <div v-for="member in members" :key="member.id" class="member-row">
            <div><strong>{{ member.name }}</strong><small>{{ member.email || member.id }}</small></div>
            <div class="member-actions">
              <select :value="member.role" :disabled="!canManage" @change="changeRole(member, $event)">
                <option value="owner">所有者</option><option value="admin">管理员</option><option value="member">普通成员</option>
              </select>
              <SlButton v-if="canManage && member.role !== 'owner'" size="sm" variant="secondary" @click="removeMember(member)">移除</SlButton>
            </div>
          </div>
        </section>
      </main>
      <main v-else class="teams-panel iwiki-surface teams-empty">创建或加入一个用户组后，即可建立团队空间。</main>
    </div>
  </div>
</template>

<style scoped>
.teams-page{padding:0 1rem 3rem}.teams-head{margin-bottom:1.25rem}.teams-head h1{margin:0 0 .35rem}.teams-head p,.team-title p{margin:0;color:var(--iwiki-fg-secondary)}
.teams-layout{display:grid;grid-template-columns:minmax(240px,320px) minmax(0,1fr);gap:1rem}.teams-panel{padding:1.25rem;border:1px solid var(--iwiki-border-subtle);border-radius:var(--iwiki-radius-lg)}
.teams-panel h2,.teams-panel h3{margin-top:0}.team-item{display:flex;width:100%;flex-direction:column;gap:.2rem;text-align:left;padding:.75rem;margin:.35rem 0;border:1px solid transparent;border-radius:var(--iwiki-radius);background:transparent;cursor:pointer}.team-item:hover,.team-item.active{background:var(--iwiki-primary-soft);border-color:var(--iwiki-primary-border)}.team-item span,.teams-muted,small{color:var(--iwiki-fg-secondary);font-size:.78rem}
.team-title-actions{display:flex;align-items:center;gap:.5rem}.teams-form,.teams-section{display:flex;flex-direction:column;gap:.65rem;margin-top:1.5rem;padding-top:1.25rem;border-top:1px solid var(--iwiki-border-subtle)}.teams-row,.team-title,.member-row,.member-actions{display:flex;align-items:center;gap:.75rem}.teams-row>*:first-child{flex:1}.team-title{justify-content:space-between}.member-row{justify-content:space-between;padding:.7rem 0;border-bottom:1px solid var(--iwiki-border-subtle)}.member-row>div:first-child{display:flex;flex-direction:column;gap:.15rem}.member-actions select{padding:.45rem;border:1px solid var(--iwiki-border-subtle);border-radius:var(--iwiki-radius);background:white}.teams-error{color:#b42318}.teams-empty{display:grid;place-items:center;color:var(--iwiki-fg-secondary);min-height:260px}
.space-permissions{display:flex;flex-direction:column;gap:.55rem;padding:.8rem;background:var(--iwiki-muted);border-radius:var(--iwiki-radius)}.space-permissions label{font-size:.8rem;font-weight:600}.space-permissions select{padding:.55rem;border:1px solid var(--iwiki-border-subtle);border-radius:var(--iwiki-radius);background:white}.permission-tags{display:flex;gap:.4rem;flex-wrap:wrap}.permission-tags button{border:1px solid var(--iwiki-primary-border);border-radius:999px;background:var(--iwiki-primary-soft);color:var(--iwiki-primary);padding:.3rem .55rem;cursor:pointer}
@media(max-width:760px){.teams-layout{grid-template-columns:1fr}.teams-row{align-items:stretch;flex-direction:column}.member-row{align-items:flex-start}.member-actions{flex-wrap:wrap}}
</style>
