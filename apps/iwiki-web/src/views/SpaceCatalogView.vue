<script setup lang="ts">
import { computed, onMounted, ref } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { useWikiStore } from '@/stores/wiki';

const route = useRoute();
const router = useRouter();
const wiki = useWikiStore();

const spaceId = computed(() => route.params.spaceId as string);
const space = computed(() => wiki.getSpace(spaceId.value));
const loading = ref(true);
const error = ref<string | null>(null);

const childSpaces = computed(() =>
  wiki.getChildSpaces(spaceId.value).sort((a, b) => a.name.localeCompare(b.name, 'zh'))
);

const rootPages = computed(() =>
  wiki
    .getPagesBySpace(spaceId.value)
    .filter((p) => !p.parentId && wiki.canViewPage(p))
    .sort((a, b) => a.title.localeCompare(b.title, 'zh'))
);

onMounted(async () => {
  loading.value = true;
  error.value = null;
  try {
    await wiki.loadSpaceTree(spaceId.value);
  } catch (e) {
    error.value = e instanceof Error ? e.message : '加载目录失败';
  } finally {
    loading.value = false;
  }
});

function openSpace(id: string) {
  router.push({ name: 'space', params: { spaceId: id } });
}

function openPage(pageSpaceId: string, pageId: string) {
  router.push({ name: 'page', params: { spaceId: pageSpaceId, pageId } });
}
</script>

<template>
  <div v-if="space" class="space-catalog">
    <div class="space-catalog__inner">
      <header class="space-catalog__header">
        <p class="space-catalog__eyebrow">空间目录</p>
        <h1 class="space-catalog__title">{{ space.name }}</h1>
        <p class="space-catalog__desc">
          左侧目录已聚焦到本空间。可在此浏览全部子空间与文档。
        </p>
      </header>

      <p v-if="error" class="space-catalog__error">{{ error }}</p>
      <p v-else-if="loading" class="space-catalog__empty">目录加载中…</p>

      <template v-else>
        <section v-if="childSpaces.length" class="space-catalog__section">
          <h2 class="space-catalog__section-title">子空间</h2>
          <ul class="space-catalog__list">
            <li v-for="child in childSpaces" :key="child.id">
              <button type="button" class="space-catalog__item" @click="openSpace(child.id)">
                <span class="space-catalog__item-label">{{ child.name }}</span>
                <span aria-hidden="true">→</span>
              </button>
            </li>
          </ul>
        </section>

        <section v-if="rootPages.length" class="space-catalog__section">
          <h2 class="space-catalog__section-title">文档</h2>
          <ul class="space-catalog__list">
            <li v-for="p in rootPages" :key="p.id">
              <button
                type="button"
                class="space-catalog__item"
                :title="p.title"
                @click="openPage(p.spaceId, p.id)"
              >
                <span class="space-catalog__item-label">{{ p.title }}</span>
                <span aria-hidden="true">→</span>
              </button>
            </li>
          </ul>
        </section>

        <p v-if="!childSpaces.length && !rootPages.length" class="space-catalog__empty">
          此空间下暂无子项
        </p>
      </template>
    </div>
  </div>
  <div v-else class="space-catalog space-catalog--missing">
    <p>空间不存在或无权访问</p>
  </div>
</template>

<style scoped>
.space-catalog {
  min-height: calc(100vh - var(--iwiki-header-h));
  border-left: 1px solid var(--iwiki-border-subtle);
  background: var(--iwiki-bg, #f8fafc);
}
.space-catalog__inner {
  max-width: 40rem;
  margin: 0 auto;
  padding: 2.5rem 1.5rem 3rem;
}
.space-catalog__eyebrow {
  margin: 0 0 0.4rem;
  font-size: 0.7rem;
  font-weight: 650;
  letter-spacing: 0.06em;
  text-transform: uppercase;
  color: #94a3b8;
}
.space-catalog__title {
  font-size: 1.5rem;
  font-weight: 700;
  margin: 0 0 0.5rem;
}
.space-catalog__desc {
  margin: 0 0 1rem;
  color: var(--iwiki-muted-fg);
  font-size: 0.875rem;
}
.space-catalog__section {
  margin-bottom: 1.5rem;
}
.space-catalog__section-title {
  margin: 0 0 0.65rem;
  font-size: 0.75rem;
  font-weight: 650;
  color: #64748b;
}
.space-catalog__list {
  list-style: none;
  margin: 0;
  padding: 0;
  display: flex;
  flex-direction: column;
  gap: 0.35rem;
}
.space-catalog__item {
  width: 100%;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.65rem;
  padding: 0.7rem 0.85rem;
  border: 1px solid var(--iwiki-border-subtle, #e2e8f0);
  border-radius: 10px;
  background: #fff;
  text-align: left;
  cursor: pointer;
  color: inherit;
}
.space-catalog__item:hover {
  border-color: #99f6e4;
  background: #f0fdfa;
}
.space-catalog__item-label {
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font-size: 0.9rem;
  font-weight: 560;
}
.space-catalog__empty,
.space-catalog__error {
  color: var(--iwiki-muted-fg);
}
.space-catalog__more {
  margin-top: 1rem;
}
.space-catalog--missing {
  display: grid;
  place-items: center;
  color: var(--iwiki-muted-fg);
}
</style>
