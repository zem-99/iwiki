<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { useWikiStore } from '@/stores/wiki';
import { useWikiUiStore } from '@/stores/wiki-ui';
import { useSidebarResize } from '@/composables/useSidebarResize';
import IWikiBrand from '@/components/IWikiBrand.vue';
import WikiTreeBranch, { type BranchNode } from '@/components/WikiTreeBranch.vue';
import WikiTreeContextMenu from '@/components/WikiTreeContextMenu.vue';
import { useWikiTreeContextMenu } from '@/composables/wiki/useWikiTreeContextMenu';
import type { TreeContextTarget } from '@/composables/wiki/tree-context-types';

const route = useRoute();
const router = useRouter();
const wiki = useWikiStore();
const ui = useWikiUiStore();
const { resizing, startResize } = useSidebarResize();

const {
  menuOpen,
  menuX,
  menuY,
  menuItems,
  openMenu,
  closeMenu,
  handleMenuSelect,
  showCreateSpace,
  newSpaceName,
  submitCreateSpace,
  createSpaceParentLabel,
  showPublish,
  publishTargetSpaceId,
  publishVisibility,
  sharedSpaces,
  submitPublish,
} = useWikiTreeContextMenu();

const expanded = ref<Set<string>>(new Set(wiki.spaces.map((s) => s.id)));

watch(
  () => wiki.spaces,
  (spaces) => {
    for (const s of spaces) expanded.value.add(s.id);
  },
  { immediate: true }
);

const activePageId = computed(() => route.params.pageId as string | undefined);
const activeSpaceId = computed(() => route.params.spaceId as string | undefined);
const isSpacesHome = computed(() => route.name === 'spaces');

function buildPageNodes(spaceId: string, isPersonal: boolean, parentId: string | null): BranchNode[] {
  const nodes: BranchNode[] = [];
  const pages = wiki
    .getPagesBySpace(spaceId)
    .filter((p) => p.parentId === parentId && (wiki.canViewPage(p) || p.locked));

  for (const p of pages) {
    const locked = Boolean(p.locked) || !wiki.canViewPage(p);
    const children = locked ? [] : buildPageNodes(spaceId, isPersonal, p.id);
    const hasChildren = children.length > 0;
    nodes.push({
      kind: hasChildren ? 'folder' : 'file',
      id: `page-${p.id}`,
      label: p.title,
      spaceId,
      pageId: p.id,
      editorId: p.editorId,
      isPersonal,
      locked,
      children: hasChildren ? children : undefined,
    });
  }
  return nodes;
}

function buildSpaceNode(space: ReturnType<typeof wiki.getSpace>): BranchNode | null {
  if (!space || !wiki.canViewSpace(space)) return null;

  const childSpaceNodes = wiki
    .getChildSpaces(space.id)
    .map((child) => buildSpaceNode(child))
    .filter((n): n is BranchNode => Boolean(n));

  const pageNodes = buildPageNodes(space.id, Boolean(space.isPersonal), null);
  const children = [...childSpaceNodes, ...pageNodes];

  return {
    kind: 'space',
    id: space.id,
    label: space.name,
    spaceId: space.id,
    isPersonal: space.isPersonal,
    children: children.length ? children : undefined,
  };
}

const personalTreeNodes = computed((): BranchNode[] => {
  const space = wiki.getPersonalSpace();
  const node = space ? buildSpaceNode(space) : null;
  return node ? [node] : [];
});

const sharedTreeNodes = computed((): BranchNode[] => {
  return wiki
    .getRootSharedSpaces()
    .map((space) => buildSpaceNode(space))
    .filter((n): n is BranchNode => Boolean(n));
});

function toggle(id: string) {
  if (expanded.value.has(id)) expanded.value.delete(id);
  else expanded.value.add(id);
}

function onSelect(node: BranchNode) {
  ui.closeSidebarMobile();
  if (node.kind === 'file' && node.spaceId && node.pageId) {
    router.push({ name: 'page', params: { spaceId: node.spaceId, pageId: node.pageId } });
    return;
  }

  if (node.kind === 'space' && node.spaceId) {
    toggle(node.id);
    const pages = wiki.getPagesBySpaceRecursive(node.spaceId).filter((p) => wiki.canViewPage(p));
    if (pages.length) {
      router.push({ name: 'page', params: { spaceId: pages[0].spaceId, pageId: pages[0].id } });
    }
    return;
  }

  if (node.children?.length) {
    toggle(node.id);
  }
}

function nodeToTarget(node: BranchNode): TreeContextTarget {
  if (node.kind === 'space') {
    return {
      kind: 'space',
      spaceId: node.spaceId,
      isPersonal: node.isPersonal,
      label: node.label,
    };
  }
  return {
    kind: 'page',
    spaceId: node.spaceId,
    pageId: node.pageId,
    isPersonal: node.isPersonal,
    label: node.label,
  };
}

function onNodeContextMenu(node: BranchNode, e: MouseEvent) {
  openMenu(e, nodeToTarget(node));
}

function onRootContextMenu(e: MouseEvent) {
  e.preventDefault();
  e.stopPropagation();
  openMenu(e, { kind: 'root' });
}
</script>

<template>
  <aside
    class="wiki-tree"
    :class="{ 'wiki-tree--resizing': resizing, 'wiki-tree--mobile-open': ui.sidebarMobileOpen }"
  >
    <div class="wiki-tree__brand-bar">
      <IWikiBrand />
    </div>

    <nav class="wiki-tree__nav" aria-label="文档目录">
      <button
        type="button"
        class="wiki-tree__home"
        :class="{ 'wiki-tree__home--active': isSpacesHome }"
        @click="router.push({ name: 'spaces' })"
      >
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75">
          <path d="M3 9.5 12 3l9 6.5V20a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1V9.5z"/>
        </svg>
        <span>文档首页</span>
      </button>

      <div class="wiki-tree__section" @contextmenu="onRootContextMenu">
        <span class="wiki-tree__section-label">目录</span>

        <template v-if="personalTreeNodes.length">
          <p class="wiki-tree__group-label">我的空间</p>
          <WikiTreeBranch
            :nodes="personalTreeNodes"
            :expanded="expanded"
            :active-page-id="activePageId"
            :active-space-id="activeSpaceId"
            @toggle="toggle"
            @select="onSelect"
            @contextmenu="onNodeContextMenu"
          />
        </template>

        <template v-if="sharedTreeNodes.length">
          <p v-if="personalTreeNodes.length" class="wiki-tree__group-label">共享空间</p>
          <WikiTreeBranch
            :nodes="sharedTreeNodes"
            :expanded="expanded"
            :active-page-id="activePageId"
            :active-space-id="activeSpaceId"
            @toggle="toggle"
            @select="onSelect"
            @contextmenu="onNodeContextMenu"
          />
        </template>

        <p v-if="!personalTreeNodes.length && !sharedTreeNodes.length" class="wiki-tree__empty">
          暂无空间
        </p>
      </div>
    </nav>

    <WikiTreeContextMenu
      v-if="menuOpen"
      :x="menuX"
      :y="menuY"
      :items="menuItems"
      @select="handleMenuSelect"
      @close="closeMenu"
    />

    <SlModal v-model="showCreateSpace" title="新建子空间" width="400px">
      <p v-if="createSpaceParentLabel" class="wiki-tree__subspace-hint">
        将在「{{ createSpaceParentLabel }}」下创建
      </p>
      <SlInput v-model="newSpaceName" label="子空间名称" placeholder="例如：2024 软工实训" />
      <template #footer>
        <SlButton variant="secondary" @click="showCreateSpace = false">取消</SlButton>
        <SlButton :disabled="!newSpaceName.trim()" @click="submitCreateSpace">创建</SlButton>
      </template>
    </SlModal>

    <SlModal v-model="showPublish" title="发布到空间" width="420px">
      <p class="wiki-tree__publish-hint">将文档从个人空间移动到所选共享空间，并设置可见性。</p>
      <label class="wiki-tree__publish-label">目标空间</label>
      <select v-model="publishTargetSpaceId" class="wiki-tree__publish-select">
        <option v-if="!sharedSpaces.length" value="" disabled>暂无共享空间</option>
        <option v-for="s in sharedSpaces" :key="s.id" :value="s.id">{{ s.name }}</option>
      </select>
      <label class="wiki-tree__publish-label">可见性</label>
      <select v-model="publishVisibility" class="wiki-tree__publish-select">
        <option value="public">公开</option>
        <option value="private">私密</option>
        <option value="restricted">指定人</option>
      </select>
      <template #footer>
        <SlButton variant="secondary" @click="showPublish = false">取消</SlButton>
        <SlButton :disabled="!publishTargetSpaceId" @click="submitPublish">发布</SlButton>
      </template>
    </SlModal>

    <div
      class="wiki-tree__resize"
      role="separator"
      aria-orientation="vertical"
      aria-label="调整侧边栏宽度"
      @pointerdown="startResize"
    />
  </aside>
</template>

<style scoped>
.wiki-tree {
  width: var(--iwiki-sidebar-w);
  flex-shrink: 0;
  background: var(--iwiki-card);
  border-right: 1px solid var(--iwiki-border-subtle);
  display: flex;
  flex-direction: column;
  height: 100vh;
  max-height: 100vh;
  overflow: hidden;
  position: sticky;
  top: 0;
  align-self: flex-start;
  font-family: var(--iwiki-font-sidebar);
}
.wiki-tree--resizing {
  user-select: none;
}
.wiki-tree__resize {
  position: absolute;
  top: 0;
  right: -3px;
  width: 6px;
  height: 100%;
  cursor: col-resize;
  z-index: 2;
  touch-action: none;
}
.wiki-tree__resize:hover {
  background: rgba(59, 130, 246, 0.15);
}
.wiki-tree__brand-bar {
  flex-shrink: 0;
  padding: 1rem 1rem 0.875rem;
  border-bottom: 1px solid var(--iwiki-border-subtle);
}
.wiki-tree__nav {
  flex: 1;
  min-height: 0;
  overflow-y: auto;
  overflow-x: hidden;
  overscroll-behavior: contain;
  padding: 0.75rem 0.625rem 1.5rem;
  -webkit-overflow-scrolling: touch;
}
.wiki-tree__home {
  display: flex;
  align-items: center;
  gap: 0.5rem;
  width: 100%;
  min-height: 2.125rem;
  padding: 0.4375rem 0.625rem;
  margin-bottom: 0.75rem;
  border: none;
  background: transparent;
  font-family: inherit;
  font-size: 0.8125rem;
  font-weight: 500;
  line-height: 1.45;
  color: var(--iwiki-fg-secondary);
  border-radius: var(--iwiki-radius);
  cursor: pointer;
  transition: background var(--iwiki-duration) var(--iwiki-ease),
              color var(--iwiki-duration) var(--iwiki-ease);
}
.wiki-tree__home svg {
  flex-shrink: 0;
  opacity: 0.7;
}
.wiki-tree__home:hover {
  background: var(--iwiki-muted);
  color: var(--iwiki-fg);
}
.wiki-tree__home--active {
  background: var(--iwiki-primary-soft);
  color: var(--iwiki-primary);
}
.wiki-tree__home--active svg {
  opacity: 1;
  color: var(--iwiki-primary);
}
.wiki-tree__section {
  padding-top: 0.125rem;
  border-top: 1px solid var(--iwiki-border-subtle);
}
.wiki-tree__section-label {
  display: block;
  padding: 0.625rem 0.625rem 0.375rem;
  font-size: 0.6875rem;
  font-weight: 500;
  letter-spacing: 0.04em;
  color: var(--iwiki-muted-fg);
}
.wiki-tree__group-label {
  margin: 0.5rem 0.375rem 0.25rem;
  padding: 0 0.25rem;
  font-size: 0.6875rem;
  font-weight: 600;
  color: var(--iwiki-muted-fg);
}
.wiki-tree__empty {
  margin: 0;
  padding: 0.375rem 0.625rem 0.75rem;
  font-size: 0.75rem;
  color: var(--iwiki-muted-fg);
  line-height: 1.5;
}
.wiki-tree__publish-hint {
  margin: 0 0 0.875rem;
  font-size: 0.8125rem;
  color: var(--iwiki-muted-fg);
  line-height: 1.5;
}
.wiki-tree__subspace-hint {
  margin: 0 0 0.75rem;
  font-size: 0.8125rem;
  color: var(--iwiki-muted-fg);
  line-height: 1.5;
}
.wiki-tree__publish-label {
  display: block;
  margin: 0.625rem 0 0.375rem;
  font-size: 0.8125rem;
  font-weight: 500;
}
.wiki-tree__publish-select {
  width: 100%;
  padding: 0.5rem 0.75rem;
  border: 1px solid var(--iwiki-border-subtle);
  border-radius: var(--iwiki-radius);
  font-family: inherit;
  font-size: 0.875rem;
  background: #fff;
}
@media (max-width: 900px) {
  .wiki-tree {
    position: fixed;
    left: 0;
    top: 0;
    z-index: 50;
    width: min(var(--iwiki-sidebar-w), 85vw);
    height: 100vh;
    height: 100dvh;
    max-height: none;
    transform: translateX(-100%);
    transition: transform 0.25s var(--iwiki-ease);
    box-shadow: var(--iwiki-shadow-lg);
  }
  .wiki-tree--mobile-open {
    transform: translateX(0);
  }
  .wiki-tree__resize {
    display: none;
  }
}
</style>
