<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import DocNavPanel from '@/components/DocNavPanel.vue';
import EditRequestButton from '@/components/EditRequestButton.vue';
import PermissionGate from '@/components/PermissionGate.vue';
import { usePageReader } from '@/composables/wiki/usePageReader';
import { formatPageEditorsSummary } from '@/utils/page-editors';

const {
  wiki,
  space,
  page,
  canView,
  canEdit,
  goSpaces,
  goEdit,
} = usePageReader();

const editorsModalOpen = ref(false);

const pageEditors = computed(() => {
  const p = page.value;
  if (!p) return [];
  if (p.editors?.length) return p.editors;
  return [{ id: p.editorId, name: p.editor }];
});

const editorsSummary = computed(() =>
  formatPageEditorsSummary(pageEditors.value, wiki.allUsers.length || undefined)
);

watch(
  () => page.value?.id,
  () => {
    if (wiki.allUsers.length === 0) {
      void wiki.loadUsers();
    }
  },
  { immediate: true }
);

function openEditorsModal() {
  if (editorsSummary.value.expandable) {
    editorsModalOpen.value = true;
  }
}
</script>

<template>
  <div v-if="page" class="doc-page">
    <div class="doc-page__scroll">
      <PermissionGate v-if="!canView" :page="page" />
      <article v-else-if="space" class="doc-article iwiki-animate-in">
        <nav class="doc-article__breadcrumb" aria-label="面包屑">
          <button type="button" class="doc-article__crumb" @click="goSpaces">文档</button>
          <span class="doc-article__sep">/</span>
          <span class="doc-article__crumb-text">{{ space.name }}</span>
        </nav>

        <header class="doc-article__header">
          <div class="doc-article__header-main">
            <h1 class="doc-article__title">{{ page.title }}</h1>
            <div class="doc-article__meta">
              <button
                type="button"
                class="doc-article__editors"
                :class="{ 'doc-article__editors--link': editorsSummary.expandable }"
                @click="openEditorsModal"
              >
                编辑人：{{ editorsSummary.label }}
              </button>
              <span class="doc-article__dot" />
              <time>{{ page.updatedAt }}</time>
              <span class="doc-article__dot" />
              <span>{{ page.viewCount }} 次阅读</span>
              <SlTag>{{ wiki.visibilityLabel(page.visibility) }}</SlTag>
            </div>
          </div>
          <SlButton
            v-if="canEdit"
            variant="secondary"
            size="sm"
            class="doc-article__edit"
            @click="goEdit"
          >
            编辑
          </SlButton>
          <EditRequestButton v-else :page="page" class="doc-article__edit" />
        </header>

        <div class="doc-article__body iwiki-prose">
          <SlMarkdownView :content="page.content" />
        </div>
      </article>
    </div>
    <DocNavPanel v-if="canView" />

    <SlModal v-model="editorsModalOpen" title="文档编辑人" width="420px">
      <ul class="doc-editors-list">
        <li v-for="editor in pageEditors" :key="editor.id" class="doc-editors-list__item">
          <span class="doc-editors-list__name">{{ editor.name }}</span>
          <span v-if="editor.id === page?.editorId" class="doc-editors-list__tag">创建者</span>
        </li>
      </ul>
    </SlModal>
  </div>
  <div v-else class="doc-page__empty">
    <SlEmpty title="文档不存在">
      <SlButton @click="goSpaces">返回文档</SlButton>
    </SlEmpty>
  </div>
</template>

<style scoped>
.doc-page {
  position: relative;
  min-height: calc(100vh - var(--iwiki-header-h));
  background: var(--iwiki-bg);
}
.doc-page__scroll {
  min-height: calc(100vh - var(--iwiki-header-h));
  padding: 2rem 1.5rem 6rem;
  display: flex;
  justify-content: center;
}
.doc-page__empty {
  padding: 4rem 1.25rem;
  display: flex;
  justify-content: center;
}
.doc-article {
  width: 100%;
  max-width: var(--iwiki-prose-width);
}
.doc-article__breadcrumb {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 0.375rem;
  font-size: 0.75rem;
  color: var(--iwiki-muted-fg);
  margin-bottom: 1.25rem;
}
.doc-article__crumb {
  border: none;
  background: none;
  padding: 0;
  font-family: inherit;
  font-size: inherit;
  color: var(--iwiki-primary);
  cursor: pointer;
}
.doc-article__crumb:hover { text-decoration: underline; }
.doc-article__crumb-text { color: var(--iwiki-muted-fg); }
.doc-article__sep { opacity: 0.4; }
.doc-article__header {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 1rem;
  padding-bottom: 1.5rem;
  margin-bottom: 2rem;
  border-bottom: 1px solid var(--iwiki-border-subtle);
}
.doc-article__header-main { min-width: 0; flex: 1; }
.doc-article__title {
  font-size: 2rem;
  font-weight: 700;
  letter-spacing: -0.035em;
  line-height: 1.2;
  margin: 0 0 0.875rem;
  color: var(--iwiki-fg);
}
.doc-article__meta {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 0.5rem;
  font-size: 0.8125rem;
  color: var(--iwiki-muted-fg);
}
.doc-article__editors {
  border: none;
  background: none;
  padding: 0;
  font: inherit;
  color: inherit;
}
.doc-article__editors--link {
  color: var(--iwiki-primary);
  cursor: pointer;
}
.doc-article__editors--link:hover {
  text-decoration: underline;
}
.doc-article__dot {
  width: 3px;
  height: 3px;
  border-radius: 50%;
  background: currentColor;
  opacity: 0.45;
}
.doc-article__edit { flex-shrink: 0; margin-top: 0.25rem; }
.doc-article__body {
  padding: 0 0.125rem;
}
.doc-editors-list {
  list-style: none;
  margin: 0;
  padding: 0;
  display: flex;
  flex-direction: column;
  gap: 0.625rem;
}
.doc-editors-list__item {
  display: flex;
  align-items: center;
  gap: 0.5rem;
}
.doc-editors-list__name {
  font-size: 0.9375rem;
  color: var(--iwiki-fg);
}
.doc-editors-list__tag {
  font-size: 0.6875rem;
  color: var(--iwiki-primary);
  background: var(--iwiki-primary-soft);
  padding: 0.125rem 0.375rem;
  border-radius: 999px;
}
@media (max-width: 900px) {
  .doc-page__scroll { padding: 1.5rem 1.125rem 5rem; }
  .doc-article__title { font-size: 1.625rem; }
  .doc-article__header {
    flex-direction: column;
    align-items: stretch;
  }
  .doc-article__edit { align-self: flex-start; }
  /* 宽表格/代码块等在窄屏内横向滚动，不撑破页面 */
  .doc-article { min-width: 0; }
  .doc-article__body { overflow-x: auto; }
}
@media (max-width: 640px) {
  .doc-page__scroll { padding: 1.25rem 1rem 4rem; }
  .doc-article__title { font-size: 1.375rem; }
  .doc-article__breadcrumb { margin-bottom: 1rem; }
}
</style>
