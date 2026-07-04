<script setup lang="ts">
import { useAdminSettings } from '@/composables/admin/useAdminSettings';
import { normalizeAvatarUrl } from '@/utils/avatar';

const {
  wiki,
  loading,
  error,
  admins,
  orgSpaces,
  newAdminOAuthId,
  adminSaving,
  spaceForm,
  editingSpaceId,
  editSpaceForm,
  addAdmin,
  removeAdmin,
  createSpace,
  startEditSpace,
  saveSpace,
  deleteSpace,
  aiSettings,
  deepseekApiKey,
  mimoApiKey,
  aiSavingProvider,
  saveAiKey,
  clearAiKey,
  pageLookupId,
  pageLookup,
  pageLookupLoading,
  pageDeleteLoading,
  lookupPage,
  deletePageById,
} = useAdminSettings();
</script>

<template>
  <div class="iwiki-container iwiki-container--narrow admin-page iwiki-animate-in">
    <header class="admin-head">
      <div>
        <h1 class="admin-head__title">平台管理</h1>
        <p class="admin-head__desc">管理 OAuth 管理员、Wiki 空间与 AI 配置</p>
      </div>
    </header>

    <p v-if="error" class="admin-error">{{ error }}</p>
    <p v-if="loading" class="iwiki-empty">加载中…</p>

    <template v-else>
      <section class="admin-section iwiki-surface">
        <h2 class="iwiki-section-label">平台管理员</h2>
        <p class="admin-hint">按 SSE Market OAuth 用户 ID 添加管理员，对方登录后即可获得管理权限。</p>

        <ul v-if="admins.length" class="admin-list">
          <li v-for="admin in admins" :key="admin.oauthId" class="admin-list__item">
            <div class="admin-list__main">
              <SlAvatar
                :name="admin.name ?? admin.oauthId"
                :src="normalizeAvatarUrl(admin.avatarUrl)"
                size="sm"
              />
              <div>
                <span class="admin-list__name">{{ admin.name ?? '尚未登录过' }}</span>
                <span class="admin-list__meta">OAuth ID：{{ admin.oauthId }}</span>
              </div>
            </div>
            <SlButton
              size="sm"
              variant="secondary"
              :disabled="adminSaving"
              @click="removeAdmin(admin.oauthId)"
            >
              移除
            </SlButton>
          </li>
        </ul>
        <p v-else class="iwiki-empty">暂无管理员</p>

        <form class="admin-form" @submit.prevent="addAdmin">
          <SlInput v-model="newAdminOAuthId" placeholder="OAuth 用户 ID，如 561" />
          <SlButton type="submit" size="sm" :disabled="adminSaving || !newAdminOAuthId.trim()">
            添加管理员
          </SlButton>
        </form>
      </section>

      <section v-if="aiSettings" class="admin-section iwiki-surface">
        <h2 class="iwiki-section-label">AI 问答</h2>
        <p class="admin-hint">
          分别配置 DeepSeek 与 MiMo 的 API Key。用户可在 AI 对话框中选择已配置的模型。
        </p>

        <div class="admin-ai-status">
          <span
            class="admin-ai-status__dot"
            :class="aiSettings.configured ? 'admin-ai-status__dot--ok' : 'admin-ai-status__dot--off'"
          />
          <span v-if="aiSettings.configured">至少一个模型可用</span>
          <span v-else>尚未配置任何模型</span>
        </div>

        <div class="admin-ai-provider">
          <h3 class="admin-ai-provider__title">DeepSeek</h3>
          <div class="admin-ai-status admin-ai-status--sub">
            <span
              class="admin-ai-status__dot"
              :class="aiSettings.providers.deepseek.configured ? 'admin-ai-status__dot--ok' : 'admin-ai-status__dot--off'"
            />
            <span v-if="aiSettings.providers.deepseek.configured">
              已配置
              <template v-if="aiSettings.providers.deepseek.maskedKey">
                （{{ aiSettings.providers.deepseek.maskedKey }}）
              </template>
              <span v-if="aiSettings.providers.deepseek.source === 'env'" class="admin-ai-status__tag">来自 .env</span>
            </span>
            <span v-else>未配置</span>
          </div>
          <p v-if="aiSettings.providers.deepseek.envLocked" class="admin-hint admin-hint--warn">
            当前由环境变量 <code>DEEPSEEK_API_KEY</code> 提供。
          </p>
          <form v-else class="admin-form admin-form--stack" @submit.prevent="saveAiKey('deepseek')">
            <SlInput
              v-model="deepseekApiKey"
              type="password"
              placeholder="sk-xxxxxxxx（DeepSeek API Key）"
              autocomplete="off"
            />
            <div class="admin-form__actions">
              <SlButton type="submit" size="sm" :disabled="aiSavingProvider === 'deepseek' || !deepseekApiKey.trim()">
                保存 DeepSeek Key
              </SlButton>
              <SlButton
                v-if="aiSettings.providers.deepseek.source === 'database'"
                type="button"
                size="sm"
                variant="secondary"
                :disabled="aiSavingProvider === 'deepseek'"
                @click="clearAiKey('deepseek')"
              >
                清除
              </SlButton>
            </div>
          </form>
        </div>

        <div class="admin-ai-provider">
          <h3 class="admin-ai-provider__title">MiMo（OpenAI 兼容）</h3>
          <p class="admin-hint">
            Base URL：<code>{{ aiSettings.providers.mimo.baseUrl }}</code>
            · 请求路径：<code>{{ aiSettings.providers.mimo.baseUrl }}/chat/completions</code>
            <br />
            模型：<code>mimo-v2.5-pro</code>、<code>mimo-v2.5</code>
          </p>
          <div class="admin-ai-status admin-ai-status--sub">
            <span
              class="admin-ai-status__dot"
              :class="aiSettings.providers.mimo.configured ? 'admin-ai-status__dot--ok' : 'admin-ai-status__dot--off'"
            />
            <span v-if="aiSettings.providers.mimo.configured">
              已配置
              <template v-if="aiSettings.providers.mimo.maskedKey">
                （{{ aiSettings.providers.mimo.maskedKey }}）
              </template>
              <span v-if="aiSettings.providers.mimo.source === 'env'" class="admin-ai-status__tag">来自 .env</span>
            </span>
            <span v-else>未配置</span>
          </div>
          <p v-if="aiSettings.providers.mimo.envLocked" class="admin-hint admin-hint--warn">
            当前由环境变量 <code>MIMO_API_KEY</code> 提供。
          </p>
          <form v-else class="admin-form admin-form--stack" @submit.prevent="saveAiKey('mimo')">
            <SlInput
              v-model="mimoApiKey"
              type="password"
              placeholder="MiMo API Key"
              autocomplete="off"
            />
            <div class="admin-form__actions">
              <SlButton type="submit" size="sm" :disabled="aiSavingProvider === 'mimo' || !mimoApiKey.trim()">
                保存 MiMo Key
              </SlButton>
              <SlButton
                v-if="aiSettings.providers.mimo.source === 'database'"
                type="button"
                size="sm"
                variant="secondary"
                :disabled="aiSavingProvider === 'mimo'"
                @click="clearAiKey('mimo')"
              >
                清除
              </SlButton>
            </div>
          </form>
        </div>
      </section>

      <section class="admin-section iwiki-surface">
        <h2 class="iwiki-section-label">删除文档</h2>
        <p class="admin-hint">
          输入文档 ID（如 <code>page-xxxxxxxx</code>）查询后删除。若存在子文档，将一并删除。
        </p>

        <form class="admin-form" @submit.prevent="lookupPage">
          <SlInput v-model="pageLookupId" placeholder="文档 ID，如 page-abc12345" />
          <SlButton type="submit" size="sm" :disabled="pageLookupLoading || !pageLookupId.trim()">
            {{ pageLookupLoading ? '查询中…' : '查询' }}
          </SlButton>
        </form>

        <div v-if="pageLookup" class="admin-page-preview">
          <div class="admin-page-preview__main">
            <span class="admin-page-preview__title">{{ pageLookup.page.title }}</span>
            <span class="admin-page-preview__meta">
              ID：{{ pageLookup.page.id }} · 空间：{{ pageLookup.space.name }}
            </span>
            <span v-if="pageLookup.childCount" class="admin-page-preview__warn">
              含 {{ pageLookup.childCount }} 篇子文档，删除时将一并移除
            </span>
          </div>
          <SlButton
            size="sm"
            variant="secondary"
            :disabled="pageDeleteLoading"
            @click="deletePageById"
          >
            {{ pageDeleteLoading ? '删除中…' : '删除文档' }}
          </SlButton>
        </div>
      </section>

      <section class="admin-section iwiki-surface">
        <h2 class="iwiki-section-label">Wiki 空间</h2>

        <form class="admin-form admin-form--stack admin-block" @submit.prevent="createSpace">
          <h3 class="admin-block__title">新建空间</h3>
          <SlInput v-model="spaceForm.name" placeholder="空间名称" />
          <SlInput v-model="spaceForm.description" placeholder="描述（可选）" />
          <SlButton type="submit" size="sm" :disabled="!spaceForm.name.trim()">创建空间</SlButton>
        </form>

        <ul v-if="orgSpaces.length" class="admin-spaces">
          <li v-for="space in orgSpaces" :key="space.id" class="admin-space">
            <div v-if="editingSpaceId === space.id" class="admin-form admin-form--stack">
              <SlInput v-model="editSpaceForm.name" placeholder="空间名称" />
              <SlInput v-model="editSpaceForm.description" placeholder="描述" />
              <div class="admin-form__actions">
                <SlButton size="sm" @click="saveSpace">保存</SlButton>
                <SlButton size="sm" variant="secondary" @click="editingSpaceId = null">取消</SlButton>
              </div>
            </div>
            <template v-else>
              <div class="admin-space__main">
                <span class="admin-space__name">{{ space.name }}</span>
                <span class="admin-space__meta">
                  {{ wiki.visibilityLabel(space.visibility) }}
                  <template v-if="space.description"> · {{ space.description }}</template>
                </span>
              </div>
              <div class="admin-form__actions">
                <SlButton size="sm" variant="secondary" @click="startEditSpace(space)">编辑</SlButton>
                <SlButton size="sm" variant="secondary" @click="deleteSpace(space.id)">删除</SlButton>
              </div>
            </template>
          </li>
        </ul>
        <p v-else class="iwiki-empty">暂无空间，可在上方创建</p>
      </section>
    </template>
  </div>
</template>

<style scoped>
.admin-page { padding-bottom: 2rem; }
.admin-head { margin-bottom: 1.5rem; }
.admin-head__title {
  font-size: 1.375rem;
  font-weight: 700;
  margin: 0 0 0.25rem;
}
.admin-head__desc {
  margin: 0;
  font-size: 0.875rem;
  color: var(--iwiki-muted-fg);
}
.admin-error {
  padding: 0.75rem 1rem;
  margin-bottom: 1rem;
  border-radius: var(--iwiki-radius);
  background: #fef2f2;
  color: #dc2626;
  font-size: 0.875rem;
}
.admin-section {
  padding: 1.25rem 1.375rem;
  margin-bottom: 1.25rem;
}
.admin-hint {
  margin: 0 0 1rem;
  font-size: 0.8125rem;
  color: var(--iwiki-muted-fg);
}
.admin-hint--warn {
  color: #b45309;
  background: #fffbeb;
  padding: 0.625rem 0.75rem;
  border-radius: var(--iwiki-radius);
}
.admin-hint--warn code {
  font-size: 0.75rem;
}
.admin-ai-status {
  display: flex;
  align-items: center;
  gap: 0.5rem;
  margin-bottom: 0.875rem;
  font-size: 0.875rem;
}
.admin-ai-status__dot {
  width: 0.5rem;
  height: 0.5rem;
  border-radius: 50%;
  flex-shrink: 0;
}
.admin-ai-status__dot--ok { background: #059669; }
.admin-ai-status__dot--off { background: #d1d5db; }
.admin-ai-status__tag {
  margin-left: 0.375rem;
  font-size: 0.6875rem;
  color: var(--iwiki-muted-fg);
}
.admin-ai-provider {
  margin-top: 1.25rem;
  padding-top: 1.25rem;
  border-top: 1px solid var(--iwiki-border-subtle);
}
.admin-ai-provider__title {
  margin: 0 0 0.625rem;
  font-size: 0.875rem;
  font-weight: 600;
}
.admin-ai-status--sub {
  margin-bottom: 0.625rem;
}
.admin-list {
  list-style: none;
  margin: 0 0 1rem;
  padding: 0;
  display: flex;
  flex-direction: column;
  gap: 0.5rem;
}
.admin-list__item {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.75rem;
  padding: 0.625rem 0;
  border-bottom: 1px solid var(--iwiki-border-subtle);
}
.admin-list__main {
  display: flex;
  align-items: center;
  gap: 0.625rem;
}
.admin-list__name {
  display: block;
  font-size: 0.875rem;
  font-weight: 600;
}
.admin-list__meta {
  display: block;
  font-size: 0.75rem;
  color: var(--iwiki-muted-fg);
}
.admin-form {
  display: flex;
  flex-wrap: wrap;
  gap: 0.5rem;
  align-items: flex-end;
}
.admin-form--stack {
  flex-direction: column;
  align-items: stretch;
}
.admin-form__actions {
  display: flex;
  gap: 0.375rem;
}
.admin-block {
  margin-bottom: 1.25rem;
  padding-bottom: 1.25rem;
  border-bottom: 1px solid var(--iwiki-border-subtle);
}
.admin-block__title {
  margin: 0 0 0.625rem;
  font-size: 0.875rem;
  font-weight: 600;
}
.admin-spaces {
  list-style: none;
  margin: 0;
  padding: 0;
  display: flex;
  flex-direction: column;
  gap: 0.5rem;
}
.admin-space {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 0.75rem;
  padding: 0.625rem 0;
  border-bottom: 1px solid var(--iwiki-border-subtle);
}
.admin-space__name {
  display: block;
  font-size: 0.875rem;
  font-weight: 500;
}
.admin-space__meta {
  display: block;
  font-size: 0.75rem;
  color: var(--iwiki-muted-fg);
}
.admin-page-preview {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 1rem;
  margin-top: 0.875rem;
  padding: 0.875rem 1rem;
  border: 1px solid var(--iwiki-border-subtle);
  border-radius: var(--iwiki-radius);
  background: var(--iwiki-muted);
}
.admin-page-preview__title {
  display: block;
  font-size: 0.9375rem;
  font-weight: 600;
  margin-bottom: 0.25rem;
}
.admin-page-preview__meta {
  display: block;
  font-size: 0.75rem;
  color: var(--iwiki-muted-fg);
}
.admin-page-preview__warn {
  display: block;
  margin-top: 0.375rem;
  font-size: 0.75rem;
  color: #b45309;
}
.admin-hint code {
  font-size: 0.75rem;
}
</style>
