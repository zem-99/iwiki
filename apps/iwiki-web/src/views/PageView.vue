<script setup lang="ts">
import DocNavPanel from '@/components/DocNavPanel.vue';
import PermissionGate from '@/components/PermissionGate.vue';
import { usePageReader } from '@/composables/wiki/usePageReader';

const {
  wiki,
  space,
  page,
  canView,
  canEdit,
  goSpaces,
  goEdit,
} = usePageReader();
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
              <span>{{ page.editor }}</span>
              <span class="doc-article__dot" />
              <time>{{ page.updatedAt }}</time>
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
        </header>

        <div class="doc-article__body iwiki-prose">
          <SlMarkdownView :content="page.content" />
        </div>
      </article>
    </div>
    <DocNavPanel v-if="canView" />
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
@media (max-width: 900px) {
  .doc-page__scroll { padding: 1.5rem 1.125rem 5rem; }
  .doc-article__title { font-size: 1.625rem; }
  .doc-article__header {
    flex-direction: column;
    align-items: stretch;
  }
  .doc-article__edit { align-self: flex-start; }
}
</style>
