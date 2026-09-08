<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { useWikiStore } from '@/stores/wiki';

const route = useRoute();
const router = useRouter();
const wiki = useWikiStore();

/** 桌面默认展开面板 */
const open = ref(true);
const expanded = ref<Set<string>>(new Set());

const spaceId = computed(() => route.params.spaceId as string | undefined);
const activeId = computed(() => route.params.pageId as string | undefined);
const space = computed(() => (spaceId.value ? wiki.getSpace(spaceId.value) : undefined));

type NavItem = {
  id: string;
  label: string;
  depth: number;
  hasChildren: boolean;
};

/** 当前页的祖先链（用于自动展开到当前文档所在层级） */
const ancestorIds = computed(() => {
  const id = activeId.value;
  if (!id) return [] as string[];
  const chain = wiki.getPageAncestorsFromCache(id);
  if (!chain) return [] as string[];
  return chain.slice(0, -1).map((p) => p.id);
});

/**
 * 按层懒加载渲染：只遍历「已加载」的元数据，
 * 展开某节点时才向服务端要它的直接子级。
 */
function walkVisible(spaceIdValue: string, parentId: string | null, depth: number, out: NavItem[]) {
  const pages = wiki
    .getChildPages(spaceIdValue, parentId)
    .slice()
    .sort((a, b) => a.title.localeCompare(b.title, 'zh'));
  for (const p of pages) {
    const hasChildren = Boolean(p.hasChildren) || wiki.getChildPages(spaceIdValue, p.id).length > 0;
    out.push({ id: p.id, label: p.title, depth, hasChildren });
    if (hasChildren && expanded.value.has(p.id)) {
      walkVisible(spaceIdValue, p.id, depth + 1, out);
    }
  }
}

const visibleItems = computed(() => {
  const sid = spaceId.value;
  if (!sid) return [] as NavItem[];
  const out: NavItem[] = [];
  walkVisible(sid, null, 0, out);
  return out;
});

const totalCount = computed(() => wiki.countViewablePagesBySpaceRecursive(spaceId.value ?? ''));

/** 只加载「当前文档所在层级」这一层，不整树展开 */
async function ensureLoadedToActive() {
  const sid = spaceId.value;
  const id = activeId.value;
  if (!sid || !id) return;
  await wiki.ensureCatalog(sid, null);
  for (const pid of ancestorIds.value) {
    await wiki.ensureCatalog(sid, pid);
  }
}

watch(
  [spaceId, activeId, ancestorIds],
  () => {
    const next = new Set(expanded.value);
    for (const pid of ancestorIds.value) next.add(pid);
    expanded.value = next;
    void ensureLoadedToActive();
  },
  { immediate: true }
);

watch(
  () => route.params.pageId,
  () => {
    if (typeof window !== 'undefined' && window.innerWidth > 900) open.value = true;
  }
);

function isOpen(id: string) {
  return expanded.value.has(id);
}

async function toggleExpand(id: string) {
  const sid = spaceId.value;
  if (!sid) return;
  const next = new Set(expanded.value);
  if (next.has(id)) {
    next.delete(id);
  } else {
    next.add(id);
    await wiki.ensureCatalog(sid, id);
  }
  expanded.value = next;
}

/** 点标题：只进入，不展开/收起 */
function onSelect(item: NavItem) {
  if (!spaceId.value || item.id === activeId.value) return;
  router.push({ name: 'page', params: { spaceId: spaceId.value, pageId: item.id } });
}

/** 点右侧箭头：只展开/收起，不跳转 */
function onToggleOnly(item: NavItem) {
  void toggleExpand(item.id);
}
</script>

<template>
  <div
    v-if="spaceId && totalCount"
    class="doc-nav-panel"
    :class="{ 'doc-nav-panel--folded': !open }"
  >
    <button type="button" class="doc-nav-panel__toggle" @click="open = !open">
      <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
        <path d="M4 6h16M4 12h10M4 18h16" />
      </svg>
      <span class="doc-nav-panel__title">{{ open ? space?.name || '目录' : '目录' }}</span>
      <span class="doc-nav-panel__count">{{ totalCount }}</span>
    </button>
    <nav v-if="open" class="doc-nav-panel__nav" aria-label="本空间目录">
      <div
        v-for="item in visibleItems"
        :key="item.id"
        class="doc-nav-panel__row"
        :class="{ 'doc-nav-panel__row--active': activeId === item.id }"
        :style="{ paddingLeft: `${0.35 + item.depth * 0.65}rem` }"
      >
        <button
          type="button"
          class="doc-nav-panel__main"
          :title="item.label"
          @click="onSelect(item)"
        >
          <span class="doc-nav-panel__dot" :data-depth="Math.min(item.depth, 3)" />
          <span class="doc-nav-panel__label">{{ item.label }}</span>
        </button>
        <button
          v-if="item.hasChildren"
          type="button"
          class="doc-nav-panel__chevron"
          :class="{ 'doc-nav-panel__chevron--open': isOpen(item.id) }"
          :aria-label="isOpen(item.id) ? '收起子目录' : '展开子目录'"
          :aria-expanded="isOpen(item.id)"
          @click="onToggleOnly(item)"
        >
          <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2">
            <path d="M9 18l6-6-6-6" />
          </svg>
        </button>
        <span v-else class="doc-nav-panel__chevron-spacer" aria-hidden="true" />
      </div>
    </nav>
  </div>
</template>

<style scoped>
.doc-nav-panel {
  position: fixed;
  right: 1.25rem;
  bottom: 5.5rem;
  width: 15.5rem;
  max-height: min(24rem, calc(100vh - 8rem));
  background: rgba(255, 255, 255, 0.97);
  backdrop-filter: blur(14px);
  border: 1px solid var(--iwiki-border-subtle);
  border-radius: 0.85rem;
  box-shadow: var(--iwiki-shadow-lg);
  z-index: 30;
  display: flex;
  flex-direction: column;
  overflow: hidden;
}
.doc-nav-panel--folded {
  width: auto;
  max-height: none;
}
.doc-nav-panel__toggle {
  display: flex;
  align-items: center;
  gap: 0.45rem;
  width: 100%;
  border: 0;
  background: var(--iwiki-muted);
  padding: 0.65rem 0.75rem;
  cursor: pointer;
  font: inherit;
  color: var(--iwiki-fg);
  border-bottom: 1px solid var(--iwiki-border-subtle);
}
.doc-nav-panel--folded .doc-nav-panel__toggle {
  border-bottom: 0;
}
.doc-nav-panel__title {
  flex: 1;
  min-width: 0;
  text-align: left;
  font-size: 0.78rem;
  font-weight: 650;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.doc-nav-panel__count {
  font-size: 0.65rem;
  font-weight: 600;
  color: var(--iwiki-muted-fg);
  background: var(--iwiki-muted);
  padding: 0.1rem 0.4rem;
  border-radius: 999px;
}
.doc-nav-panel__nav {
  overflow: auto;
  padding: 0.35rem;
  display: flex;
  flex-direction: column;
  gap: 0.1rem;
}
.doc-nav-panel__row {
  display: flex;
  align-items: center;
  gap: 0.1rem;
  border-radius: 0.45rem;
  transition: background 0.15s ease;
}
.doc-nav-panel__row:hover {
  background: var(--iwiki-muted);
}
.doc-nav-panel__row--active {
  background: var(--iwiki-primary-soft);
}
.doc-nav-panel__main {
  display: flex;
  align-items: center;
  gap: 0.4rem;
  flex: 1;
  min-width: 0;
  border: 0;
  background: transparent;
  border-radius: 0.45rem;
  padding: 0.35rem 0.25rem 0.35rem 0.35rem;
  cursor: pointer;
  font: inherit;
  font-size: 0.78rem;
  color: var(--iwiki-fg-secondary);
  text-align: left;
}
.doc-nav-panel__row--active .doc-nav-panel__main {
  color: var(--iwiki-primary-hover);
  font-weight: 600;
}
.doc-nav-panel__row:hover .doc-nav-panel__main {
  color: var(--iwiki-fg);
}
.doc-nav-panel__dot {
  width: 0.35rem;
  height: 0.35rem;
  border-radius: 50%;
  background: var(--iwiki-border-strong);
  flex-shrink: 0;
}
.doc-nav-panel__dot[data-depth='0'] {
  background: var(--iwiki-primary);
}
.doc-nav-panel__dot[data-depth='1'] {
  background: var(--iwiki-primary);
}
.doc-nav-panel__label {
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.doc-nav-panel__chevron {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 1.35rem;
  height: 1.35rem;
  flex-shrink: 0;
  margin-right: 0.15rem;
  border: 0;
  background: transparent;
  border-radius: 4px;
  color: var(--iwiki-muted-fg);
  cursor: pointer;
  padding: 0;
  transition:
    transform 0.15s ease,
    background 0.15s ease,
    color 0.15s ease;
}
.doc-nav-panel__chevron:hover {
  background: var(--iwiki-muted);
  color: var(--iwiki-fg-secondary);
}
.doc-nav-panel__chevron--open {
  transform: rotate(90deg);
}
.doc-nav-panel__chevron-spacer {
  width: 1.35rem;
  height: 1.35rem;
  margin-right: 0.15rem;
  flex-shrink: 0;
}

@media (max-width: 900px) {
  .doc-nav-panel {
    display: none;
  }
}
</style>
