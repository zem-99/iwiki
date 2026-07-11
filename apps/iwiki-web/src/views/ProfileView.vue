<script setup lang="ts">
import { useRouter } from 'vue-router';
import AddDocButton from '@/components/AddDocButton.vue';
import { useProfilePage } from '@/composables/wiki/useProfilePage';
import { useApiTokens } from '@/composables/wiki/useApiTokens';
import { useUserAvatar } from '@/composables/useUserAvatar';

const router = useRouter();
const {
  wiki,
  activeTab,
  actionLoading,
  remindLoading,
  remindDone,
  remindError,
  handleRemind,
  requestTypeLabel,
  myDocuments,
  recentRead,
  myRequests,
  pendingApprovals,
  excerpt,
  openDoc,
  logout,
  startNewDocument,
  statusLabel,
  statusClass,
  approvalUrl,
  copyText,
  handleApprove,
  handleReject,
  switchTab,
} = useProfilePage();

const {
  tokens,
  tokensLoading,
  tokenName,
  createLoading,
  createError,
  revokeLoading,
  createdToken,
  showTokenModal,
  tokenCopied,
  handleCreateToken,
  handleRevokeToken,
  closeTokenModal,
  markTokenCopied,
} = useApiTokens();

const avatarUrl = useUserAvatar();
</script>

<template>
  <div class="iwiki-container iwiki-container--narrow profile-page iwiki-animate-in">
    <header class="profile-head iwiki-surface">
      <SlAvatar :name="wiki.currentUser.name" :src="avatarUrl" size="lg" />
      <div class="profile-head__info">
        <h1 class="profile-head__name">{{ wiki.currentUser.name }}</h1>
        <p v-if="wiki.currentUser.email" class="profile-head__email">{{ wiki.currentUser.email }}</p>
      </div>
      <button
        v-if="wiki.isPlatformAdmin"
        type="button"
        class="profile-head__admin"
        @click="router.push({ name: 'admin' })"
      >
        平台管理
      </button>
      <AddDocButton @click="startNewDocument" />
      <button type="button" class="profile-head__logout" @click="logout">退出</button>
    </header>

    <section class="profile-section">
      <div class="profile-section__tabs">
        <button
          type="button"
          class="profile-tab"
          :class="{ 'profile-tab--active': activeTab === 'requests' }"
          @click="switchTab('requests')"
        >
          我的申请
          <span v-if="myRequests.filter((r) => r.status === 'pending').length" class="profile-tab__badge">
            {{ myRequests.filter((r) => r.status === 'pending').length }}
          </span>
        </button>
        <button
          type="button"
          class="profile-tab"
          :class="{ 'profile-tab--active': activeTab === 'approvals' }"
          @click="switchTab('approvals')"
        >
          待我审批
          <span v-if="pendingApprovals.length" class="profile-tab__badge profile-tab__badge--warn">
            {{ pendingApprovals.length }}
          </span>
        </button>
      </div>

      <div v-if="activeTab === 'requests'">
        <ul v-if="myRequests.length" class="profile-access">
          <li v-for="req in myRequests" :key="req.id" class="profile-access__item iwiki-surface">
            <div class="profile-access__main">
              <div class="profile-access__head">
                <h3 class="profile-access__title">{{ req.pageTitle }}</h3>
                <span
                  class="profile-access__type"
                  :class="{ 'profile-access__type--edit': req.type === 'edit' }"
                >
                  {{ requestTypeLabel(req.type) }}
                </span>
                <span class="profile-access__status" :class="statusClass(req.status)">
                  {{ statusLabel(req.status) }}
                </span>
              </div>
              <p class="profile-access__meta">
                {{ req.spaceName }} · {{ wiki.visibilityLabel(req.pageVisibility) }}
              </p>
              <p class="profile-access__approver">
                审批人：<strong>{{ req.approverName }}</strong>
                <span class="profile-access__time"> · {{ req.createdAt }}</span>
              </p>
              <p v-if="remindError?.id === req.id" class="profile-access__error">
                {{ remindError.message }}
              </p>
            </div>
            <div class="profile-access__actions">
              <SlButton
                v-if="req.status === 'approved'"
                size="sm"
                @click="openDoc(req.spaceId, req.pageId)"
              >
                查看文档
              </SlButton>
              <template v-else-if="req.status === 'pending'">
                <SlButton
                  size="sm"
                  :disabled="remindLoading === req.id"
                  @click="handleRemind(req.id)"
                >
                  {{
                    remindLoading === req.id
                      ? '发送中…'
                      : remindDone === req.id
                        ? '已发送提醒'
                        : '发送邮件提醒'
                  }}
                </SlButton>
                <SlButton size="sm" variant="secondary" @click="copyText(approvalUrl(req))">
                  复制审批链接
                </SlButton>
              </template>
            </div>
          </li>
        </ul>
        <p v-else class="iwiki-empty">暂无权限申请记录</p>
      </div>

      <div v-else>
        <ul v-if="pendingApprovals.length" class="profile-access">
          <li v-for="req in pendingApprovals" :key="req.id" class="profile-access__item iwiki-surface">
            <div class="profile-access__main">
              <div class="profile-access__head">
                <h3 class="profile-access__title">{{ req.pageTitle }}</h3>
                <span
                  class="profile-access__type"
                  :class="{ 'profile-access__type--edit': req.type === 'edit' }"
                >
                  {{ requestTypeLabel(req.type) }}
                </span>
                <span class="profile-access__status profile-access__status--pending">待处理</span>
              </div>
              <p class="profile-access__meta">{{ req.spaceName }} · {{ wiki.visibilityLabel(req.pageVisibility) }}</p>
              <p class="profile-access__approver">
                申请人：<strong>{{ req.userName }}</strong>
                <span class="profile-access__time"> · {{ req.createdAt }}</span>
              </p>
              <p v-if="req.message" class="profile-access__message">留言：{{ req.message }}</p>
            </div>
            <div class="profile-access__actions">
              <SlButton
                size="sm"
                :disabled="actionLoading === req.id"
                @click="handleApprove(req.id)"
              >
                批准
              </SlButton>
              <SlButton
                size="sm"
                variant="secondary"
                :disabled="actionLoading === req.id"
                @click="handleReject(req.id)"
              >
                拒绝
              </SlButton>
            </div>
          </li>
        </ul>
        <p v-else class="iwiki-empty">暂无待审批的权限申请</p>
      </div>
    </section>

    <section class="profile-section">
      <h2 class="iwiki-section-label">我的文档</h2>
      <ul v-if="myDocuments.length" class="profile-docs">
        <li
          v-for="doc in myDocuments"
          :key="doc.id"
          class="profile-doc iwiki-surface"
          @click="openDoc(doc.spaceId, doc.id)"
        >
          <div class="profile-doc__body">
            <h3 class="profile-doc__title">{{ doc.title }}</h3>
            <p class="profile-doc__content">{{ excerpt(doc.content) }}</p>
            <span class="profile-doc__meta">
              {{ wiki.getSpace(doc.spaceId)?.name }} · {{ wiki.visibilityLabel(doc.visibility) }} · {{ doc.updatedAt }}
            </span>
          </div>
          <svg class="profile-doc__arrow" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
            <path d="M9 18l6-6-6-6"/>
          </svg>
        </li>
      </ul>
      <p v-else class="iwiki-empty">还没有文档，点击右上角 + 添加</p>
    </section>

    <section class="profile-section">
      <h2 class="iwiki-section-label">API Token</h2>
      <div class="profile-tokens iwiki-surface">
        <p class="profile-tokens__desc">
          用于脚本或 AI 助手调用 iWiki 开放 API（请求头 <code>Authorization: Bearer iwk_...</code>），
          与你本人拥有相同的文档权限。使用说明见
          <code>docs/skills/iwiki-api/SKILL.md</code>。
        </p>
        <form class="profile-tokens__form" @submit.prevent="handleCreateToken">
          <SlInput
            v-model="tokenName"
            placeholder="Token 名称，如：Cursor 助手"
            class="profile-tokens__input"
          />
          <SlButton size="sm" :disabled="createLoading || !tokenName.trim()" @click="handleCreateToken">
            {{ createLoading ? '创建中…' : '创建 Token' }}
          </SlButton>
        </form>
        <p v-if="createError" class="profile-tokens__error">{{ createError }}</p>
        <ul v-if="tokens.length" class="profile-tokens__list">
          <li v-for="t in tokens" :key="t.id" class="profile-tokens__item">
            <div class="profile-tokens__info">
              <span class="profile-tokens__name">{{ t.name }}</span>
              <span class="profile-tokens__meta">
                创建于 {{ t.createdAt.slice(0, 10) }} ·
                {{ t.lastUsedAt ? `最近使用 ${t.lastUsedAt.slice(0, 10)}` : '从未使用' }}
              </span>
            </div>
            <SlButton
              size="sm"
              variant="secondary"
              :disabled="revokeLoading === t.id"
              @click="handleRevokeToken(t.id)"
            >
              {{ revokeLoading === t.id ? '吊销中…' : '吊销' }}
            </SlButton>
          </li>
        </ul>
        <p v-else-if="!tokensLoading" class="profile-tokens__empty">暂无 Token</p>
      </div>
    </section>

    <section v-if="recentRead.length" class="profile-section">
      <h2 class="iwiki-section-label">最近阅读</h2>
      <ul class="iwiki-list">
        <li
          v-for="{ page, space } in recentRead"
          :key="page!.id"
          class="iwiki-list__item"
          @click="openDoc(page!.spaceId, page!.id)"
        >
          <div class="iwiki-list__body">
            <span class="iwiki-list__title">{{ page!.title }}</span>
            <span class="iwiki-list__meta">{{ space!.name }}</span>
          </div>
          <svg class="iwiki-list__arrow" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
            <path d="M9 18l6-6-6-6"/>
          </svg>
        </li>
      </ul>
    </section>

    <SlModal :model-value="showTokenModal" title="Token 创建成功" width="480px" @update:model-value="closeTokenModal">
      <template v-if="createdToken">
        <p class="profile-tokens__modal-warn">
          请立即复制并妥善保存，<strong>该 Token 只显示这一次</strong>，关闭后无法再次查看。
        </p>
        <SlCopyField :label="createdToken.name" :value="createdToken.token" @copy="markTokenCopied" />
        <p v-if="tokenCopied" class="profile-tokens__modal-copied">已复制到剪贴板</p>
      </template>
      <template #footer>
        <SlButton @click="closeTokenModal">我已保存</SlButton>
      </template>
    </SlModal>
  </div>
</template>

<style scoped>
.profile-page { padding-bottom: 2rem; }
.profile-head {
  display: flex;
  align-items: center;
  gap: 1rem;
  padding: 1.25rem 1.375rem;
  margin-bottom: 2rem;
}
.profile-head__info { flex: 1; min-width: 0; }
.profile-head__name {
  font-size: 1.25rem;
  font-weight: 700;
  letter-spacing: -0.02em;
  margin: 0 0 0.125rem;
}
.profile-head__email {
  font-size: 0.8125rem;
  color: var(--iwiki-muted-fg);
  margin: 0;
}
.profile-head__admin {
  border: 1px solid var(--iwiki-border-subtle);
  background: transparent;
  font-family: inherit;
  font-size: 0.8125rem;
  color: var(--iwiki-fg-secondary);
  cursor: pointer;
  padding: 0.375rem 0.75rem;
  border-radius: var(--iwiki-radius);
}
.profile-head__admin:hover {
  background: var(--iwiki-muted);
  color: var(--iwiki-fg);
}
.profile-head__logout {
  border: none;
  background: transparent;
  font-family: inherit;
  font-size: 0.8125rem;
  color: var(--iwiki-muted-fg);
  cursor: pointer;
  padding: 0.375rem 0.5rem;
  border-radius: var(--iwiki-radius);
}
.profile-head__logout:hover {
  color: var(--iwiki-fg);
  background: var(--iwiki-muted);
}
.profile-section { margin-bottom: 2rem; }
.profile-section__tabs {
  display: flex;
  gap: 0.375rem;
  margin-bottom: 1rem;
}
.profile-tab {
  display: inline-flex;
  align-items: center;
  gap: 0.375rem;
  padding: 0.5rem 0.875rem;
  border: 1px solid var(--iwiki-border-subtle);
  border-radius: 999px;
  background: transparent;
  font-family: inherit;
  font-size: 0.8125rem;
  font-weight: 500;
  color: var(--iwiki-fg-secondary);
  cursor: pointer;
}
.profile-tab--active {
  background: var(--iwiki-primary-soft);
  border-color: var(--iwiki-primary-border);
  color: var(--iwiki-primary);
}
.profile-tab__badge {
  min-width: 1.125rem;
  height: 1.125rem;
  padding: 0 0.3125rem;
  border-radius: 999px;
  background: var(--iwiki-primary);
  color: #fff;
  font-size: 0.625rem;
  line-height: 1.125rem;
  text-align: center;
}
.profile-tab__badge--warn { background: #d97706; }
.profile-access {
  list-style: none;
  margin: 0;
  padding: 0;
  display: flex;
  flex-direction: column;
  gap: 0.625rem;
}
.profile-access__item {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 1rem;
  padding: 1rem 1.125rem;
}
.profile-access__head {
  display: flex;
  align-items: center;
  gap: 0.625rem;
  margin-bottom: 0.375rem;
}
.profile-access__title {
  margin: 0;
  font-size: 0.9375rem;
  font-weight: 600;
}
.profile-access__status {
  font-size: 0.6875rem;
  font-weight: 600;
  padding: 0.125rem 0.5rem;
  border-radius: 999px;
}
.profile-access__status--pending { background: #fef3c7; color: #b45309; }
.profile-access__status--approved { background: #ecfdf5; color: #059669; }
.profile-access__status--rejected { background: #fef2f2; color: #dc2626; }
.profile-access__type {
  font-size: 0.6875rem;
  font-weight: 600;
  padding: 0.125rem 0.5rem;
  border-radius: 999px;
  background: var(--iwiki-muted);
  color: var(--iwiki-muted-fg);
}
.profile-access__type--edit {
  background: var(--iwiki-primary-soft);
  color: var(--iwiki-primary);
}
.profile-access__message {
  margin: 0.375rem 0 0;
  font-size: 0.8125rem;
  color: var(--iwiki-fg-secondary);
  background: var(--iwiki-muted);
  padding: 0.375rem 0.625rem;
  border-radius: var(--iwiki-radius);
}
.profile-access__error {
  margin: 0.375rem 0 0;
  font-size: 0.75rem;
  color: #dc2626;
}
.profile-access__meta {
  margin: 0 0 0.25rem;
  font-size: 0.8125rem;
  color: var(--iwiki-muted-fg);
}
.profile-access__approver {
  margin: 0;
  font-size: 0.8125rem;
  color: var(--iwiki-fg-secondary);
}
.profile-access__time { color: var(--iwiki-muted-fg); }
.profile-access__actions {
  display: flex;
  flex-shrink: 0;
  flex-wrap: wrap;
  gap: 0.375rem;
}
.profile-docs {
  list-style: none;
  margin: 0;
  padding: 0;
  display: flex;
  flex-direction: column;
  gap: 0.625rem;
}
.profile-doc {
  display: flex;
  align-items: center;
  gap: 0.75rem;
  padding: 1rem 1.125rem;
  cursor: pointer;
  transition: background var(--iwiki-duration) var(--iwiki-ease);
}
.profile-doc:hover { background: var(--iwiki-muted); }
.profile-doc:hover .profile-doc__arrow {
  opacity: 1;
  transform: translateX(2px);
}
.profile-doc__body { flex: 1; min-width: 0; }
.profile-doc__title {
  font-size: 0.9375rem;
  font-weight: 600;
  margin: 0 0 0.375rem;
  color: var(--iwiki-fg);
}
.profile-doc__content {
  font-size: 0.875rem;
  color: var(--iwiki-fg-secondary);
  margin: 0 0 0.375rem;
  line-height: 1.55;
  display: -webkit-box;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
  overflow: hidden;
}
.profile-doc__meta {
  font-size: 0.75rem;
  color: var(--iwiki-muted-fg);
}
.profile-doc__arrow {
  flex-shrink: 0;
  color: var(--iwiki-muted-fg);
  opacity: 0;
  transition: opacity var(--iwiki-duration) var(--iwiki-ease),
              transform var(--iwiki-duration) var(--iwiki-ease);
}
.profile-tokens { padding: 1rem 1.125rem; }
.profile-tokens__desc {
  margin: 0 0 0.75rem;
  font-size: 0.8125rem;
  color: var(--iwiki-fg-secondary);
  line-height: 1.6;
}
.profile-tokens__desc code {
  font-size: 0.75rem;
  background: var(--iwiki-muted);
  padding: 0.0625rem 0.3125rem;
  border-radius: 4px;
}
.profile-tokens__form {
  display: flex;
  align-items: center;
  gap: 0.5rem;
}
.profile-tokens__input { flex: 1; min-width: 0; }
.profile-tokens__error {
  margin: 0.5rem 0 0;
  font-size: 0.75rem;
  color: #dc2626;
}
.profile-tokens__list {
  list-style: none;
  margin: 0.875rem 0 0;
  padding: 0;
  display: flex;
  flex-direction: column;
}
.profile-tokens__item {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 1rem;
  padding: 0.625rem 0;
  border-top: 1px solid var(--iwiki-border-subtle);
}
.profile-tokens__info {
  display: flex;
  flex-direction: column;
  gap: 0.125rem;
  min-width: 0;
}
.profile-tokens__name {
  font-size: 0.875rem;
  font-weight: 600;
}
.profile-tokens__meta {
  font-size: 0.75rem;
  color: var(--iwiki-muted-fg);
}
.profile-tokens__empty {
  margin: 0.875rem 0 0;
  font-size: 0.8125rem;
  color: var(--iwiki-muted-fg);
}
.profile-tokens__modal-warn {
  margin: 0 0 0.75rem;
  font-size: 0.8125rem;
  color: #b45309;
  background: #fef3c7;
  padding: 0.5rem 0.75rem;
  border-radius: var(--iwiki-radius);
  line-height: 1.6;
}
.profile-tokens__modal-copied {
  margin: 0.5rem 0 0;
  font-size: 0.75rem;
  color: #059669;
}
</style>
