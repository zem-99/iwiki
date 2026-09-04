<script setup lang="ts">
import { ref } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { useWikiStore } from '@/stores/wiki';
import { useWikiUiStore } from '@/stores/wiki-ui';
import { useAuthStore } from '@/stores/auth';
import IWikiBrand from '@/components/IWikiBrand.vue';
import AddDocButton from '@/components/AddDocButton.vue';
import NotificationBell from '@/components/NotificationBell.vue';
import { useStartNewDocument } from '@/composables/wiki/useStartNewDocument';
import { useUserAvatar } from '@/composables/useUserAvatar';

defineProps<{ showBrand?: boolean; showSidebarToggle?: boolean }>();

const route = useRoute();
const router = useRouter();
const wiki = useWikiStore();
const ui = useWikiUiStore();
const auth = useAuthStore();
const mobileOpen = ref(false);
const { startNewDocument } = useStartNewDocument();
const avatarUrl = useUserAvatar();

function isActive(name: string) {
  return route.name === name;
}

function goProfile() {
  mobileOpen.value = false;
  router.push({ name: 'profile' });
}

function logout() {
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
        class="wiki-header__sidebar-btn"
        aria-label="打开文档目录"
        @click="ui.toggleSidebarMobile()"
      >
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
          <path d="M4 6h16M4 12h10M4 18h16"/>
        </svg>
      </button>

      <IWikiBrand v-if="showBrand" class="wiki-header__brand" />

      <nav v-if="showBrand" class="wiki-header__nav" aria-label="主导航">
        <button
          type="button"
          class="wiki-header__link"
          :class="{ 'wiki-header__link--active': isActive('spaces') }"
          @click="router.push({ name: 'spaces' }); mobileOpen = false"
        >
          文档
        </button>
        <button
          type="button"
          class="wiki-header__link"
          :class="{ 'wiki-header__link--active': isActive('teams') }"
          @click="router.push({ name: 'teams' }); mobileOpen = false"
        >
          团队
        </button>
      </nav>

      <div v-else class="wiki-header__spacer" />

      <div class="wiki-header__actions">
        <AddDocButton
          v-if="!showBrand"
          class="wiki-header__add"
          @click="startNewDocument()"
        />
        <button
          type="button"
          class="wiki-header__search"
          :class="{ 'wiki-header__search--active': ui.searchOpen }"
          :aria-label="ui.searchOpen ? '关闭搜索' : '搜索文档'"
          @click="ui.toggleSearch()"
        >
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
            <circle cx="11" cy="11" r="8"/><path d="m21 21-4.3-4.3"/>
          </svg>
        </button>

        <NotificationBell />

        <button type="button" class="wiki-header__user" @click="goProfile">
          <SlAvatar :name="wiki.currentUser.name" :src="avatarUrl" size="sm" />
          <span class="wiki-header__username">{{ wiki.currentUser.name }}</span>
        </button>
      </div>

      <button
        type="button"
        class="wiki-header__menu-btn"
        aria-label="菜单"
        @click="mobileOpen = !mobileOpen"
      >
        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
          <path v-if="!mobileOpen" d="M4 6h16M4 12h16M4 18h16" />
          <path v-else d="M6 6l12 12M18 6L6 18" />
        </svg>
      </button>
    </div>

    <Transition name="mobile-nav">
      <div v-if="mobileOpen" class="wiki-header__mobile">
        <button type="button" class="wiki-header__mobile-link" @click="router.push({ name: 'spaces' }); mobileOpen = false">
          文档
        </button>
        <button type="button" class="wiki-header__mobile-link" @click="router.push({ name: 'teams' }); mobileOpen = false">
          团队
        </button>
        <button type="button" class="wiki-header__mobile-link" @click="router.push({ name: 'my-documents' }); mobileOpen = false">
          我的文档
        </button>
        <button type="button" class="wiki-header__mobile-link" @click="goProfile">
          个人设置
        </button>
        <button type="button" class="wiki-header__mobile-link wiki-header__mobile-link--muted" @click="logout(); mobileOpen = false">
          退出登录
        </button>
      </div>
    </Transition>
  </header>
</template>

<style scoped>
.wiki-header {
  position: sticky;
  top: 0;
  z-index: 40;
  background: rgba(255, 255, 255, 0.92);
  backdrop-filter: blur(16px) saturate(1.2);
  border-bottom: 1px solid var(--iwiki-border-subtle);
}
.wiki-header__inner {
  display: flex;
  align-items: center;
  height: var(--iwiki-header-h);
  gap: 1rem;
  padding: 0 1.25rem;
}
.wiki-header__brand { margin-right: 0.25rem; }
.wiki-header__sidebar-btn {
  display: none;
  align-items: center;
  justify-content: center;
  width: 2.25rem;
  height: 2.25rem;
  border: 1px solid transparent;
  background: transparent;
  border-radius: var(--iwiki-radius);
  color: var(--iwiki-fg-secondary);
  cursor: pointer;
  flex-shrink: 0;
}
.wiki-header__sidebar-btn:hover {
  background: var(--iwiki-muted);
  border-color: var(--iwiki-border-subtle);
}
.wiki-header__spacer { flex: 1; }
.wiki-header__nav {
  display: flex;
  gap: 0.125rem;
  flex: 1;
}
.wiki-header__link {
  padding: 0.375rem 0.75rem;
  border: none;
  background: transparent;
  font-family: inherit;
  font-size: 0.875rem;
  font-weight: 500;
  color: var(--iwiki-fg-secondary);
  border-radius: var(--iwiki-radius);
  cursor: pointer;
  transition: color var(--iwiki-duration) var(--iwiki-ease),
              background var(--iwiki-duration) var(--iwiki-ease);
}
.wiki-header__link:hover {
  color: var(--iwiki-fg);
  background: var(--iwiki-muted);
}
.wiki-header__link--active {
  color: var(--iwiki-primary);
  background: var(--iwiki-primary-soft);
}
.wiki-header__actions {
  display: flex;
  align-items: center;
  gap: 0.375rem;
  margin-left: auto;
}
.wiki-header__add :deep(.add-doc-btn) {
  width: 2.25rem;
  height: 2.25rem;
}
.wiki-header__search {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 2.25rem;
  height: 2.25rem;
  border: 1px solid transparent;
  background: transparent;
  border-radius: var(--iwiki-radius);
  color: var(--iwiki-fg-secondary);
  cursor: pointer;
  transition: background var(--iwiki-duration) var(--iwiki-ease),
              color var(--iwiki-duration) var(--iwiki-ease),
              border-color var(--iwiki-duration) var(--iwiki-ease);
}
.wiki-header__search:hover {
  background: var(--iwiki-muted);
  color: var(--iwiki-fg);
  border-color: var(--iwiki-border-subtle);
}
.wiki-header__search--active {
  background: var(--iwiki-primary-soft);
  color: var(--iwiki-primary);
  border-color: var(--iwiki-primary-border);
}
.wiki-header__user {
  display: flex;
  align-items: center;
  gap: 0.5rem;
  border: 1px solid transparent;
  background: transparent;
  cursor: pointer;
  padding: 0.25rem 0.5rem 0.25rem 0.375rem;
  border-radius: 999px;
  font-family: inherit;
  transition: background var(--iwiki-duration) var(--iwiki-ease),
              border-color var(--iwiki-duration) var(--iwiki-ease);
}
.wiki-header__user:hover {
  background: var(--iwiki-muted);
  border-color: var(--iwiki-border-subtle);
}
.wiki-header__username {
  font-size: 0.8125rem;
  font-weight: 500;
  color: var(--iwiki-fg-secondary);
}
.wiki-header__menu-btn {
  display: none;
  padding: 0.5rem;
  border: none;
  background: transparent;
  cursor: pointer;
  color: var(--iwiki-fg);
  border-radius: var(--iwiki-radius);
}
.wiki-header__mobile {
  border-top: 1px solid var(--iwiki-border-subtle);
  padding: 0.5rem 1rem 0.75rem;
  display: flex;
  flex-direction: column;
  gap: 0.125rem;
  background: #fff;
}
.wiki-header__mobile-link {
  padding: 0.625rem 0.75rem;
  border: none;
  background: transparent;
  text-align: left;
  font-family: inherit;
  font-size: 0.875rem;
  border-radius: var(--iwiki-radius);
  cursor: pointer;
}
.wiki-header__mobile-link:hover { background: var(--iwiki-muted); }
.wiki-header__mobile-link--muted { color: var(--iwiki-muted-fg); }
.mobile-nav-enter-active, .mobile-nav-leave-active { transition: all 0.2s var(--iwiki-ease); }
.mobile-nav-enter-from, .mobile-nav-leave-to { opacity: 0; transform: translateY(-6px); }

@media (max-width: 900px) {
  .wiki-header__sidebar-btn { display: flex; }
}
@media (max-width: 768px) {
  .wiki-header__nav { display: none; }
  .wiki-header__username { display: none; }
  .wiki-header__menu-btn { display: flex; }
}
@media (max-width: 640px) {
  .wiki-header__inner {
    gap: 0.5rem;
    padding: 0 0.75rem;
  }
  .wiki-header__mobile-link {
    padding: 0.75rem;
  }
}
</style>
