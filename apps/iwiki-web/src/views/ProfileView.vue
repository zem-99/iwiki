<script setup lang="ts">
import { useRouter } from 'vue-router';
import AddDocButton from '@/components/AddDocButton.vue';
import { useProfilePage } from '@/composables/wiki/useProfilePage';
import { useUserAvatar } from '@/composables/useUserAvatar';

const router = useRouter();
const {
  wiki,
  activeTab,
  actionLoading,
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
                <span class="profile-access__status profile-access__status--pending">待处理</span>
              </div>
              <p class="profile-access__meta">{{ req.spaceName }} · {{ wiki.visibilityLabel(req.pageVisibility) }}</p>
              <p class="profile-access__approver">
                申请人：<strong>{{ req.userName }}</strong>
                <span class="profile-access__time"> · {{ req.createdAt }}</span>
              </p>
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
</style>
