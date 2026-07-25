<script setup lang="ts">
import { computed } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { useWikiStore } from '@/stores/wiki';

const route = useRoute();
const router = useRouter();
const wiki = useWikiStore();

const spaceId = computed(() => route.params.spaceId as string);
const space = computed(() => wiki.getSpace(spaceId.value));

const childSpaces = computed(() =>
  wiki.getChildSpaces(spaceId.value).sort((a, b) => a.name.localeCompare(b.name, 'zh'))
);

/** 本空间根级文档（不含子空间内的） */
const rootPages = computed(() =>
  wiki
    .getPagesBySpace(spaceId.value)
    .filter((p) => !p.parentId && (wiki.canViewPage(p) || p.locked))
    .sort((a, b) => a.title.localeCompare(b.title, 'zh'))
);

const hasEntries = computed(() => childSpaces.value.length > 0 || rootPages.value.length > 0);

function openSpace(id: string) {
  router.push({ name: 'space', params: { spaceId: id } });
}

function openPage(pageSpaceId: string, pageId: string) {
  router.push({ name: 'page', params: { spaceId: pageSpaceId, pageId } });
}

async function createPage() {
  const id = await wiki.createPage(spaceId.value, '未命名页面');
  router.push({ name: 'page-edit', params: { spaceId: spaceId.value, pageId: id } });
}
</script>

<template>
  <div v-if="space" class="space-view">
    <div class="space-view__inner">
      <header class="space-view__header">
        <p class="space-view__eyebrow">空间目录</p>
        <h1 class="space-view__title">{{ space.name }}</h1>
        <p class="space-view__desc">{{ space.description || '点击下方子空间或文档进入。' }}</p>
      </header>

      <section v-if="childSpaces.length" class="space-view__section">
        <h2 class="space-view__section-title">子空间</h2>
        <ul class="space-view__list">
          <li v-for="child in childSpaces" :key="child.id">
            <button type="button" class="space-view__item space-view__item--space" @click="openSpace(child.id)">
              <span class="space-view__item-icon" aria-hidden="true">
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75">
                  <path d="M22 19a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5l2 3h9a2 2 0 0 1 2 2z" />
                </svg>
              </span>
              <span class="space-view__item-label">{{ child.name }}</span>
              <span class="space-view__item-arrow" aria-hidden="true">→</span>
            </button>
          </li>
        </ul>
      </section>

      <section v-if="rootPages.length" class="space-view__section">
        <h2 class="space-view__section-title">文档</h2>
        <ul class="space-view__list">
          <li v-for="p in rootPages" :key="p.id">
            <button
              type="button"
              class="space-view__item space-view__item--page"
              @click="openPage(p.spaceId, p.id)"
            >
              <span class="space-view__item-icon" aria-hidden="true">
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5">
                  <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" />
                  <path d="M14 2v6h6" />
                </svg>
              </span>
              <span class="space-view__item-label">{{ p.title }}</span>
              <span class="space-view__item-arrow" aria-hidden="true">→</span>
            </button>
          </li>
        </ul>
      </section>

      <div v-if="!hasEntries" class="space-view__empty">
        <p>此空间下暂无子空间或文档</p>
        <SlButton @click="createPage">创建第一篇文档</SlButton>
      </div>
    </div>
  </div>
  <div v-else class="space-view space-view--missing">
    <p>空间不存在或无权访问</p>
  </div>
</template>

<style scoped>
.space-view {
  min-height: calc(100vh - var(--iwiki-header-h));
  border-left: 1px solid var(--iwiki-border-subtle);
  background: var(--iwiki-bg, #f8fafc);
}
.space-view__inner {
  max-width: 40rem;
  margin: 0 auto;
  padding: 2.5rem 1.5rem 3rem;
}
.space-view__header {
  margin-bottom: 2rem;
}
.space-view__eyebrow {
  margin: 0 0 0.4rem;
  font-size: 0.7rem;
  font-weight: 650;
  letter-spacing: 0.06em;
  text-transform: uppercase;
  color: #94a3b8;
}
.space-view__title {
  font-size: 1.5rem;
  font-weight: 700;
  margin: 0 0 0.5rem;
  letter-spacing: -0.02em;
  color: var(--iwiki-fg, #0f172a);
}
.space-view__desc {
  color: var(--iwiki-muted-fg, #64748b);
  font-size: 0.875rem;
  margin: 0;
  line-height: 1.6;
}
.space-view__section {
  margin-bottom: 1.75rem;
}
.space-view__section-title {
  margin: 0 0 0.65rem;
  font-size: 0.75rem;
  font-weight: 650;
  color: #64748b;
  letter-spacing: 0.02em;
}
.space-view__list {
  list-style: none;
  margin: 0;
  padding: 0;
  display: flex;
  flex-direction: column;
  gap: 0.35rem;
}
.space-view__item {
  display: flex;
  align-items: center;
  gap: 0.65rem;
  width: 100%;
  padding: 0.75rem 0.9rem;
  border: 1px solid #e8eef5;
  border-radius: 0.65rem;
  background: #fff;
  font: inherit;
  font-size: 0.9rem;
  color: #0f172a;
  cursor: pointer;
  text-align: left;
  transition:
    border-color 0.15s ease,
    background 0.15s ease,
    box-shadow 0.15s ease;
}
.space-view__item:hover {
  border-color: #bfdbfe;
  background: #f8fbff;
  box-shadow: 0 1px 2px rgba(37, 99, 235, 0.06);
}
.space-view__item-icon {
  display: flex;
  color: #2563eb;
  flex-shrink: 0;
  opacity: 0.85;
}
.space-view__item--page .space-view__item-icon {
  color: #64748b;
}
.space-view__item-label {
  flex: 1;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font-weight: 500;
}
.space-view__item-arrow {
  color: #94a3b8;
  font-size: 0.85rem;
  flex-shrink: 0;
}
.space-view__item:hover .space-view__item-arrow {
  color: #2563eb;
}
.space-view__empty {
  text-align: center;
  padding: 2rem 1rem;
  color: #64748b;
  font-size: 0.875rem;
}
.space-view__empty p {
  margin: 0 0 1rem;
}
.space-view--missing {
  display: flex;
  align-items: center;
  justify-content: center;
  color: #64748b;
}
</style>
