<script setup lang="ts">
import { computed } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { useWikiStore } from '@/stores/wiki';

const route = useRoute();
const router = useRouter();
const wiki = useWikiStore();

const spaceId = computed(() => route.params.spaceId as string);
const space = computed(() => wiki.getSpace(spaceId.value));
const pages = computed(() =>
  wiki.getPagesBySpaceRecursive(spaceId.value).filter((p) => wiki.canViewPage(p))
);

async function createPage() {
  const id = await wiki.createPage(spaceId.value, '未命名页面');
  router.push({ name: 'page-edit', params: { spaceId: spaceId.value, pageId: id } });
}
</script>

<template>
  <div v-if="space" class="space-view">
    <div class="space-view__inner">
      <h1 class="space-view__title">{{ space.name }}</h1>
      <p class="space-view__desc">{{ space.description || '暂无描述' }}</p>
      <SlButton v-if="!pages.length" @click="createPage">创建第一篇文档</SlButton>
      <SlButton
        v-else
        @click="router.push({ name: 'page', params: { spaceId: pages[0].spaceId, pageId: pages[0].id } })"
      >
        打开文档
      </SlButton>
    </div>
  </div>
</template>

<style scoped>
.space-view {
  min-height: calc(100vh - var(--iwiki-header-h));
  border-left: 1px solid var(--iwiki-border-subtle);
  display: flex;
  align-items: center;
  justify-content: center;
}
.space-view__inner {
  text-align: center;
  padding: 2rem 1.5rem;
  max-width: 24rem;
}
.space-view__title {
  font-size: 1.375rem;
  font-weight: 700;
  margin: 0 0 0.5rem;
  letter-spacing: -0.02em;
}
.space-view__desc {
  color: var(--iwiki-muted-fg);
  font-size: 0.875rem;
  margin: 0 0 1.5rem;
  line-height: 1.6;
}
</style>
