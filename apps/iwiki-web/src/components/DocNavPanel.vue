<script setup lang="ts">
import { computed, ref } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { useWikiStore } from '@/stores/wiki';
import type { TreeNode } from '@sse/ui';

const route = useRoute();
const router = useRouter();
const wiki = useWikiStore();
const open = ref(false);

const spaceId = computed(() => route.params.spaceId as string | undefined);
const activeId = computed(() => route.params.pageId as string | undefined);
const space = computed(() => (spaceId.value ? wiki.getSpace(spaceId.value) : undefined));

function flatten(nodes: TreeNode[], depth = 0): { id: string; label: string; depth: number }[] {
  const result: { id: string; label: string; depth: number }[] = [];
  for (const n of nodes) {
    result.push({ id: n.id, label: n.label, depth });
    if (n.children?.length) result.push(...flatten(n.children, depth + 1));
  }
  return result;
}

const flatTree = computed(() => {
  if (!spaceId.value) return [];
  return flatten(wiki.getTree(spaceId.value));
});

function onSelect(pageId: string) {
  if (spaceId.value) {
    router.push({ name: 'page', params: { spaceId: spaceId.value, pageId } });
  }
}
</script>

<template>
  <div
    v-if="spaceId && flatTree.length"
    class="doc-nav-panel"
    :class="{ 'doc-nav-panel--collapsed': !open }"
  >
    <button type="button" class="doc-nav-panel__toggle" @click="open = !open">
      <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
        <path d="M4 6h16M4 12h10M4 18h16"/>
      </svg>
      <span v-if="open" class="doc-nav-panel__title">{{ space?.name }}</span>
    </button>
    <nav v-if="open" class="doc-nav-panel__nav" aria-label="本空间目录">
      <button
        v-for="item in flatTree"
        :key="item.id"
        type="button"
        class="doc-nav-panel__link"
        :class="{ 'doc-nav-panel__link--active': activeId === item.id }"
        :style="{ paddingLeft: `${10 + item.depth * 10}px` }"
        @click="onSelect(item.id)"
      >
        {{ item.label }}
      </button>
    </nav>
  </div>
</template>

<style scoped>
.doc-nav-panel {
  position: fixed;
  right: 1.25rem;
  bottom: 5.5rem;
  width: 13.75rem;
  max-height: 18rem;
  background: rgba(255, 255, 255, 0.96);
  backdrop-filter: blur(12px);
  border: 1px solid var(--iwiki-border-subtle);
  border-radius: var(--iwiki-radius-lg);
  box-shadow: var(--iwiki-shadow-lg);
  z-index: 30;
  display: flex;
  flex-direction: column;
  overflow: hidden;
  pointer-events: auto;
  touch-action: pan-y;
}
.doc-nav-panel--collapsed {
  width: auto;
  max-height: none;
  box-shadow: var(--iwiki-shadow-md);
}
.doc-nav-panel__toggle {
  display: flex;
  align-items: center;
  gap: 0.5rem;
  padding: 0.625rem 0.875rem;
  border: none;
  background: var(--iwiki-muted);
  font-family: inherit;
  font-size: 0.6875rem;
  font-weight: 600;
  letter-spacing: 0.04em;
  text-transform: uppercase;
  color: var(--iwiki-fg-secondary);
  cursor: pointer;
  flex-shrink: 0;
  transition: background var(--iwiki-duration) var(--iwiki-ease);
}
.doc-nav-panel__toggle:hover { background: var(--iwiki-border-subtle); }
.doc-nav-panel__title {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.doc-nav-panel__nav {
  overflow-y: auto;
  overscroll-behavior: contain;
  -webkit-overflow-scrolling: touch;
  padding: 0.375rem;
  flex: 1;
  min-height: 0;
}
.doc-nav-panel__link {
  display: block;
  width: 100%;
  text-align: left;
  padding: 0.375rem 0.625rem;
  margin-bottom: 1px;
  border: none;
  background: transparent;
  font-family: inherit;
  font-size: 0.75rem;
  color: var(--iwiki-fg-secondary);
  border-radius: calc(var(--iwiki-radius) - 2px);
  cursor: pointer;
  transition: background var(--iwiki-duration) var(--iwiki-ease),
              color var(--iwiki-duration) var(--iwiki-ease);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.doc-nav-panel__link:hover {
  background: var(--iwiki-muted);
  color: var(--iwiki-fg);
}
.doc-nav-panel__link--active {
  color: var(--iwiki-primary);
  background: var(--iwiki-primary-soft);
  font-weight: 500;
}
@media (max-width: 900px) {
  .doc-nav-panel { display: none; }
}
</style>
