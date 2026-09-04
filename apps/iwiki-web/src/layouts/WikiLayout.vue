<script setup lang="ts">
import { computed, watch } from 'vue';
import { useRoute } from 'vue-router';
import { useWikiUiStore } from '@/stores/wiki-ui';
import WikiHeader from '@/components/WikiHeader.vue';
import WikiFooter from '@/components/WikiFooter.vue';
import WikiTreeSidebar from '@/components/WikiTreeSidebar.vue';
import WikiInlineSearch from '@/components/WikiInlineSearch.vue';
import AiChatPanel from '@/components/AiChatPanel.vue';

const route = useRoute();
const ui = useWikiUiStore();

watch(
  () => [route.name, route.params.pageId, route.params.spaceId] as const,
  ([name, pageId, spaceId]) => {
    ui.syncRoute(name, pageId as string | undefined, spaceId as string | undefined);
    ui.closeSidebarMobile();
  },
  { immediate: true }
);

const showSidebar = computed(() =>
  ['spaces', 'my-documents', 'team-templates', 'page', 'page-edit', 'space', 'space-catalog'].includes(
    String(route.name)
  )
);

const isDocPage = computed(() =>
  route.name === 'page' || route.name === 'page-edit'
);
</script>

<template>
  <div class="iwiki-app">
    <div class="iwiki-shell">
      <WikiTreeSidebar v-if="showSidebar" />
      <div
        v-if="showSidebar && ui.sidebarMobileOpen"
        class="iwiki-sidebar-backdrop"
        aria-hidden="true"
        @click="ui.closeSidebarMobile()"
      />
      <div class="iwiki-column">
        <WikiHeader :show-brand="!showSidebar" :show-sidebar-toggle="showSidebar" />
        <main
          class="iwiki-main"
          :class="{
            'iwiki-main--doc': isDocPage,
            'iwiki-main--with-sidebar': showSidebar,
            'iwiki-main--search': ui.searchOpen,
          }"
        >
          <WikiInlineSearch v-if="ui.searchOpen" />
          <div v-else class="iwiki-main__view">
            <RouterView />
          </div>
        </main>
        <WikiFooter v-if="!isDocPage && !ui.searchOpen && route.name !== 'spaces'" />
      </div>
    </div>

    <AiChatPanel v-if="ui.aiFloating" placement="float" />
  </div>
</template>

<style scoped>
.iwiki-app {
  min-height: 100vh;
  background: var(--iwiki-bg);
}
.iwiki-shell {
  display: flex;
  min-height: 100vh;
}
.iwiki-column {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
}
.iwiki-main {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
  padding: 1.75rem 0 2.5rem;
}
.iwiki-main--with-sidebar {
  padding: 0;
  background: var(--iwiki-card);
}
.iwiki-main--doc {
  padding: 0;
}
.iwiki-main--search {
  padding: 0;
}
.iwiki-main__view {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
}
.iwiki-sidebar-backdrop {
  display: none;
}
@media (max-width: 900px) {
  .iwiki-sidebar-backdrop {
    display: block;
    position: fixed;
    inset: 0;
    z-index: 45;
    background: rgba(15, 23, 42, 0.35);
  }
}
</style>
