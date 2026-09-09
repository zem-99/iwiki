<script setup lang="ts">
import { computed, ref } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { useWikiStore } from '@/stores/wiki';
import { useWikiUiStore } from '@/stores/wiki-ui';
import { useAuthStore } from '@/stores/auth';
import AddDocButton from '@/components/AddDocButton.vue';
import NotificationBell from '@/components/NotificationBell.vue';
import IWikiBrand from '@/components/IWikiBrand.vue';
import { useStartNewDocument } from '@/composables/wiki/useStartNewDocument';
import { useUserAvatar } from '@/composables/useUserAvatar';

defineProps<{ showBrand?: boolean; showSidebarToggle?: boolean }>();

const route = useRoute();
const router = useRouter();
const wiki = useWikiStore();
const ui = useWikiUiStore();
const auth = useAuthStore();
const { startNewDocument } = useStartNewDocument();
const avatarUrl = useUserAvatar();

const userMenuOpen = ref(false);

const space = computed(() => {
  const id = route.params.spaceId as string | undefined;
  return id ? wiki.getSpace(id) : undefined;
});
const page = computed(() => {
  const id = route.params.pageId as string | undefined;
  return id ? wiki.getPage(id) : undefined;
});

/** 祖先链（含当前页），已加载则直接从缓存回溯，避免整树加载 */
const crumbPages = computed(() => {
  const id = route.params.pageId as string | undefined;
  if (!id) return [];
  const cached = wiki.getPageAncestorsFromCache(id);
  if (cached) return cached;
  const p = wiki.getPage(id);
  return p ? [p] : [];
});

/** 层级过深时折叠中间项，保留「前 1 + … + 后 2」，与飞书一致 */
const visibleCrumbs = computed(() => {
  const list = crumbPages.value;
  if (list.length <= 3) return list.map((p) => ({ kind: 'page' as const, page: p }));
  return [
    { kind: 'page' as const, page: list[0] },
    { kind: 'ellipsis' as const },
    ...list.slice(-2).map((p) => ({ kind: 'page' as const, page: p })),
  ];
});

function isActive(name: string) {
  return route.name === name;
}

function goProfile() {
  userMenuOpen.value = false;
  router.push({ name: 'profile' });
}

function logout() {
  userMenuOpen.value = false;
  auth.logout();
  router.replace({ name: 'login' });
}
</script>

<template>
  <header class="wiki-header">
    <div class="wiki-header__inner">
      <button
        v-if="showSidebarToggle"
        type="button"
        class="wiki-header__icon-btn wiki-header__sidebar-btn"
        aria-label="打开文档目录"
        @click="ui.toggleSidebarMobile()"
      >
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round">
          <path d="M4 6h16M4 12h16M4 18h16" />
        </svg>
      </button>

      <!-- 面包屑：文档 / 空间 / … / 当前文档 -->
      <nav v-if="space" class="wiki-header__crumbs" aria-label="位置">
        <IWikiBrand class="wiki-header__crumbs-brand" />
        <span class="wiki-header__crumb-sep">/</span>
        <button type="button" class="wiki-header__crumb" @click="router.push({ name: 'spaces' })">文档</button>
        <span class="wiki-header__crumb-sep">/</span>
        <button
          type="button"
          class="wiki-header__crumb"
          @click="router.push({ name: 'space', params: { spaceId: space.id } })"
        >
          {{ space.name }}
        </button>
        <template v-for="(crumb, idx) in visibleCrumbs" :key="`${crumb.kind}-${idx}`">
          <span class="wiki-header__crumb-sep">/</span>
          <span v-if="crumb.kind === 'ellipsis'" class="wiki-header__crumb-ellipsis">…</span>
          <button
            v-else-if="crumb.page.id !== page?.id"
            type="button"
            class="wiki-header__crumb"
            :title="crumb.page.title"
            @click="router.push({ name: 'page', params: { spaceId: crumb.page.spaceId, pageId: crumb.page.id } })"
          >
            {{ crumb.page.title }}
          </button>
          <span v-else class="wiki-header__crumb wiki-header__crumb--current" :title="crumb.page.title">
            {{ crumb.page.title }}
          </span>
        </template>
      </nav>
      <div v-else class="wiki-header__brand-wrap">
        <IWikiBrand />
        <span class="wiki-header__spacer" />
      </div>

      <div class="wiki-header__actions">
        <!-- 顶部搜索入口（飞书式，点击打开全屏搜索面板） -->
        <button
          type="button"
          class="wiki-header__search"
          :class="{ 'wiki-header__search--open': ui.searchOpen }"
          aria-label="搜索文档"
          @click="ui.openSearch()"
        >
          <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round">
            <circle cx="11" cy="11" r="7" /><path d="m20 20-3.5-3.5" />
          </svg>
          <span class="wiki-header__search-text">{{ ui.searchQuery || '搜索文档' }}</span>
          <kbd class="wiki-header__kbd">/</kbd>
        </button>

        <AddDocButton v-if="!showBrand" class="wiki-header__add" @click="startNewDocument()" />
        <NotificationBell />

        <div class="wiki-header__user-wrap">
          <button
            type="button"
            class="wiki-header__user"
            :class="{ 'wiki-header__user--open': userMenuOpen }"
            aria-label="账号"
            :aria-expanded="userMenuOpen"
            @click="userMenuOpen = !userMenuOpen"
          >
            <SlAvatar :name="wiki.currentUser.name" :src="avatarUrl" size="sm" />
          </button>
          <Transition name="user-menu">
            <div v-if="userMenuOpen" class="wiki-header__user-menu">
              <div class="wiki-header__user-card">
                <SlAvatar :name="wiki.currentUser.name" :src="avatarUrl" size="md" />
                <div class="wiki-header__user-info">
                  <span class="wiki-header__user-name">{{ wiki.currentUser.name }}</span>
                  <span class="wiki-header__user-role">文档成员</span>
                </div>
              </div>
              <button type="button" class="wiki-header__menu-item" @click="goProfile">
                <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">
                  <path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2" /><circle cx="12" cy="7" r="4" />
                </svg>
                个人设置
              </button>
              <button type="button" class="wiki-header__menu-item" @click="router.push({ name: 'my-documents' }); userMenuOpen = false">
                <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">
                  <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" /><path d="M14 2v6h6" />
                </svg>
                我的文档
              </button>
              <div class="wiki-header__menu-divider" />
              <button type="button" class="wiki-header__menu-item wiki-header__menu-item--danger" @click="logout">
                <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">
                  <path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4" /><path d="m16 17 5-5-5-5" /><path d="M21 12H9" />
                </svg>
                退出登录
              </button>
            </div>
          </Transition>
        </div>
      </div>
    </div>
  </header>
</template>

<style scoped>
.wiki-header {
  position: sticky;
  top: 0;
  z-index: 40;
  background: var(--iwiki-card);
  border-bottom: 1px solid var(--iwiki-border-subtle);
}
.wiki-header__inner {
  display: flex;
  align-items: center;
  height: var(--iwiki-header-h);
  gap: 0.75rem;
  padding: 0 1rem;
}

/* 面包屑 */
.wiki-header__crumbs {
  display: flex;
  align-items: center;
  gap: 0.25rem;
  min-width: 0;
  flex: 1;
  font-size: 0.8125rem;
  color: var(--iwiki-fg-secondary);
}
.wiki-header__crumb {
  /* 飞书面包屑规范：单层级宽度 162px（约 10 个中文字符），超出省略 */
  max-width: 10.125rem;
  padding: 0.25rem 0.375rem;
  border: none;
  background: transparent;
  border-radius: var(--iwiki-radius-sm);
  font-family: inherit;
  font-size: inherit;
  color: var(--iwiki-fg-secondary);
  cursor: pointer;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  transition: background var(--iwiki-duration) var(--iwiki-ease),
              color var(--iwiki-duration) var(--iwiki-ease);
}
.wiki-header__crumb:hover { background: var(--iwiki-muted); color: var(--iwiki-fg); }
.wiki-header__crumb--current {
  color: var(--iwiki-fg);
  font-weight: 500;
  cursor: default;
}
.wiki-header__crumb--current:hover { background: transparent; }
.wiki-header__crumb-sep {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 1rem;
  height: 1rem;
  flex-shrink: 0;
  color: var(--iwiki-muted-fg);
  font-size: 0.75rem;
  line-height: 1;
}
.wiki-header__crumb-ellipsis {
  display: inline-flex;
  align-items: center;
  padding: 0 0.25rem;
  color: var(--iwiki-muted-fg);
  font-size: 0.8125rem;
}
.wiki-header__spacer { flex: 1; }
.wiki-header__brand-wrap {
  display: flex;
  align-items: center;
  gap: 0.75rem;
  flex: 1;
  min-width: 0;
}
.wiki-header__crumbs-brand { margin-right: 0.125rem; }

.wiki-header__icon-btn {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 1.875rem;
  height: 1.875rem;
  border: none;
  background: transparent;
  border-radius: var(--iwiki-radius);
  color: var(--iwiki-fg-secondary);
  cursor: pointer;
  flex-shrink: 0;
}
.wiki-header__icon-btn:hover { background: var(--iwiki-muted); color: var(--iwiki-fg); }
.wiki-header__sidebar-btn { display: none; }

.wiki-header__actions {
  display: flex;
  align-items: center;
  gap: 0.25rem;
  margin-left: auto;
}

/* 顶部搜索 */
.wiki-header__search {
  display: flex;
  align-items: center;
  gap: 0.4rem;
  width: 12rem;
  height: 1.875rem;
  padding: 0 0.5rem;
  margin-right: 0.25rem;
  background: var(--iwiki-muted);
  border: 1px solid transparent;
  border-radius: var(--iwiki-radius);
  color: var(--iwiki-muted-fg);
  font-family: inherit;
  font-size: 0.8125rem;
  cursor: pointer;
  transition: width var(--iwiki-duration) var(--iwiki-ease),
              background var(--iwiki-duration) var(--iwiki-ease),
              border-color var(--iwiki-duration) var(--iwiki-ease);
}
.wiki-header__search:hover { background: var(--iwiki-border-subtle); }
.wiki-header__search--open {
  background: var(--iwiki-card);
  border-color: var(--iwiki-primary);
  box-shadow: 0 0 0 3px var(--iwiki-ring);
  color: var(--iwiki-primary);
}
.wiki-header__search svg { flex-shrink: 0; }
.wiki-header__search-text {
  flex: 1;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  text-align: left;
  color: var(--iwiki-muted-fg);
}
.wiki-header__kbd {
  flex-shrink: 0;
  padding: 0 0.25rem;
  border: 1px solid var(--iwiki-border);
  border-radius: var(--iwiki-radius-sm);
  background: var(--iwiki-card);
  font-family: var(--iwiki-mono);
  font-size: 0.6875rem;
  line-height: 1.2;
  color: var(--iwiki-muted-fg);
}

.wiki-header__add :deep(.add-doc-btn) {
  width: 1.875rem;
  height: 1.875rem;
}

/* 用户菜单 */
.wiki-header__user-wrap { position: relative; }
.wiki-header__user {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 1.875rem;
  height: 1.875rem;
  padding: 0;
  border: none;
  background: transparent;
  border-radius: 50%;
  cursor: pointer;
  transition: box-shadow var(--iwiki-duration) var(--iwiki-ease);
}
.wiki-header__user:hover,
.wiki-header__user--open { box-shadow: 0 0 0 2px var(--iwiki-primary-soft); }

.wiki-header__user-menu {
  position: absolute;
  right: 0;
  top: calc(100% + 0.5rem);
  width: 13.5rem;
  padding: 0.375rem;
  background: var(--iwiki-card);
  border: 1px solid var(--iwiki-border-subtle);
  border-radius: var(--iwiki-radius-lg);
  box-shadow: var(--iwiki-shadow-md);
  z-index: 50;
}
.wiki-header__user-card {
  display: flex;
  align-items: center;
  gap: 0.625rem;
  padding: 0.5rem 0.5rem 0.625rem;
}
.wiki-header__user-info { min-width: 0; display: flex; flex-direction: column; gap: 0.1rem; }
.wiki-header__user-name {
  font-size: 0.875rem;
  font-weight: 600;
  color: var(--iwiki-fg);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.wiki-header__user-role { font-size: 0.75rem; color: var(--iwiki-muted-fg); }

.wiki-header__menu-item {
  display: flex;
  align-items: center;
  gap: 0.5rem;
  width: 100%;
  padding: 0.4375rem 0.5rem;
  border: none;
  background: transparent;
  border-radius: var(--iwiki-radius);
  font-family: inherit;
  font-size: 0.8125rem;
  color: var(--iwiki-fg);
  text-align: left;
  cursor: pointer;
  transition: background var(--iwiki-duration) var(--iwiki-ease);
}
.wiki-header__menu-item:hover { background: var(--iwiki-muted); }
.wiki-header__menu-item svg { color: var(--iwiki-fg-secondary); flex-shrink: 0; }
.wiki-header__menu-item--danger { color: var(--iwiki-danger); }
.wiki-header__menu-item--danger svg { color: var(--iwiki-danger); }
.wiki-header__menu-divider {
  height: 1px;
  margin: 0.25rem 0;
  background: var(--iwiki-border-subtle);
}

.user-menu-enter-active,
.user-menu-leave-active { transition: opacity 0.14s var(--iwiki-ease), transform 0.14s var(--iwiki-ease); }
.user-menu-enter-from,
.user-menu-leave-to { opacity: 0; transform: translateY(-4px); }

@media (max-width: 900px) {
  .wiki-header__sidebar-btn { display: flex; }
  .wiki-header__crumbs { display: none; }
}
@media (max-width: 768px) {
  .wiki-header__search { display: none; }
  .wiki-header__kbd { display: none; }
}
@media (max-width: 640px) {
  .wiki-header__inner { gap: 0.5rem; padding: 0 0.625rem; }
}
</style>
