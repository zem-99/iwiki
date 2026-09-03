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
  createSpaceAsRoot,
  showRenameSpace,
  renameSpaceName,
  submitRenameSpace,
  showRenamePage,
  renamePageTitle,
  submitRenamePage,
  showPublish,
  publishTargetSpaceId,
  publishVisibility,
  sharedSpaces,
  submitPublish,
} = useWikiTreeContextMenu();

const EXPANDED_STORAGE_KEY = 'iwiki.tree.expanded';

function loadExpanded(): Set<string> {
  try {
    const raw = localStorage.getItem(EXPANDED_STORAGE_KEY);
    if (raw) {
      const arr = JSON.parse(raw);
      if (Array.isArray(arr)) {
        return new Set(arr.filter((x): x is string => typeof x === 'string'));
      }
    }
  } catch {
    /* ignore */
  }
  return new Set();
}

const expanded = ref<Set<string>>(loadExpanded());

// 展开状态持久化：刷新后保持之前的展开层级
watch(
  expanded,
  () => {
    try {
      localStorage.setItem(EXPANDED_STORAGE_KEY, JSON.stringify([...expanded.value]));
    } catch {
      /* ignore */
    }
  },
  { deep: true }
);

const activePageId = computed(() => route.params.pageId as string | undefined);
const activeSpaceId = computed(() => {
  const fromParams = route.params.spaceId as string | undefined;
  if (fromParams) return fromParams;
  return route.name === 'team-templates' && typeof route.query.spaceId === 'string'
    ? route.query.spaceId
    : undefined;
});
const isSpacesHome = computed(() => route.name === 'spaces');
const isMyDocuments = computed(() => {
  if (route.name === 'my-documents') return true;
  const id = activeSpaceId.value;
  const space = id ? wiki.getSpace(id) : undefined;
  return Boolean(space?.isPersonal && space.ownerId === wiki.currentUser.id);
});

/** 空间目录页：侧栏只显示当前空间 */
const focusSpaceId = computed(() =>
  route.name === 'space-catalog' ? (route.params.spaceId as string) : null
);

function rootSpaceIds(): string[] {
  return [
    wiki.getPersonalSpace()?.id,
    ...wiki.getRootSharedSpaces().map((s) => s.id),
  ].filter(Boolean) as string[];
}

watch(
  () => wiki.spaces.map((s) => s.id).join(','),
  () => {
    if (focusSpaceId.value) {
      expanded.value = new Set([focusSpaceId.value]);
      void ensureSpaceTree(focusSpaceId.value);
      return;
    }
    const roots = rootSpaceIds();
    for (const id of roots) expanded.value.add(id);

    // 进站一次性预拉根空间整棵目录（子空间 + 文档元数据），避免侧栏出现「加载中…」
    void Promise.all(roots.map((id) => ensureSpaceTree(id)));
  },
  { immediate: true }
);

watch(focusSpaceId, (id) => {
  if (id) {
    expanded.value = new Set([id]);
    void ensureSpaceTree(id);
  } else {
    // 离开空间目录页时恢复根空间展开，避免整棵树被折叠
    for (const r of rootSpaceIds()) expanded.value.add(r);
  }
});

// 进入文档/空间时，预拉当前空间整棵目录供侧栏渲染，并后台预取正文加快打开
watch(
  activeSpaceId,
  (id) => {
    if (!id) return;
    void ensureSpaceTree(id).then(() => {
      const ids = wiki
        .getPagesBySpace(id)
        .filter((p) => wiki.canViewPage(p))
        .map((p) => p.id);
      void wiki.prefetchPageContent(ids);
    });
  },
  { immediate: true }
);

async function ensureSpaceTree(spaceId: string) {
  await wiki.loadSpaceTree(spaceId);
}

function buildOnePageNode(
  spaceId: string,
  isPersonal: boolean,
  p: { id: string; title: string; editorId: string; parentId: string | null },
  byParent: Map<string, { id: string; title: string; editorId: string; parentId: string | null }[]>
): BranchNode {
  const childPages = byParent.get(p.id) ?? [];
  const hasChildren = childPages.length > 0;

  return {
    kind: hasChildren ? 'folder' : 'file',
    id: `page-${p.id}`,
    label: p.title,
    spaceId,
    pageId: p.id,
    editorId: p.editorId,
    isPersonal,
    children: hasChildren ? buildPageNodes(spaceId, isPersonal, p.id, byParent) : undefined,
  };
}

function buildPageNodes(
  spaceId: string,
  isPersonal: boolean,
  parentId: string | null,
  byParent: Map<string, { id: string; title: string; editorId: string; parentId: string | null }[]>
): BranchNode[] {
  const pages = (byParent.get(parentId ?? '') ?? []).sort((a, b) =>
    a.title.localeCompare(b.title, 'zh')
  );

  return pages.map((p) => buildOnePageNode(spaceId, isPersonal, p, byParent));
}

function buildSpaceNode(space: ReturnType<typeof wiki.getSpace>): BranchNode | null {
  if (!space || !wiki.canViewSpace(space)) return null;

  const childSpaceNodes = wiki
    .getChildSpaces(space.id)
    .sort((a, b) => a.name.localeCompare(b.name, 'zh'))
    .map((child) => buildSpaceNode(child))
    .filter((n): n is BranchNode => Boolean(n));

  // 该空间可见文档按 parentId 分组一次，避免每个节点反复 filter（O(n²) → O(n)）
  const spacePages = wiki.getPagesBySpace(space.id).filter((p) => wiki.canViewPage(p));
  const byParent = new Map<
    string,
    { id: string; title: string; editorId: string; parentId: string | null }[]
  >();
  for (const p of spacePages) {
    const key = p.parentId ?? '';
    const list = byParent.get(key) ?? [];
    list.push(p);
    byParent.set(key, list);
  }
  const rootPageNodes = (byParent.get('') ?? [])
    .sort((a, b) => a.title.localeCompare(b.title, 'zh'))
    .map((p) => buildOnePageNode(space.id, Boolean(space.isPersonal), p, byParent));

  const children = [...childSpaceNodes, ...rootPageNodes];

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
  if (focusSpaceId.value) return [];
  const space = wiki.getPersonalSpace();
  const node = space ? buildSpaceNode(space) : null;
  return node ? [node] : [];
});

const sharedTreeNodes = computed((): BranchNode[] => {
  if (focusSpaceId.value) {
    const space = wiki.getSpace(focusSpaceId.value);
    const node = space ? buildSpaceNode(space) : null;
    return node ? [node] : [];
  }
  return wiki
    .getRootSharedSpaces()
    .map((space) => buildSpaceNode(space))
    .filter((n): n is BranchNode => Boolean(n));
});

async function toggle(id: string) {
  if (expanded.value.has(id)) {
    expanded.value.delete(id);
    expanded.value = new Set(expanded.value);
    return;
  }
  expanded.value.add(id);
  expanded.value = new Set(expanded.value);

  // 展开空间：确保整棵目录已加载（未加载则一次性拉取）
  const space = wiki.getSpace(id);
  if (space) {
    await ensureSpaceTree(space.id);
  }
}

function onSelect(node: BranchNode) {
  ui.closeSidebarMobile();

  // 「…」→ 该空间完整目录页
  if (node.kind === 'more' && node.spaceId) {
    router.push({ name: 'space-catalog', params: { spaceId: node.spaceId } });
    return;
  }

  if (node.id.startsWith('pending-')) return;

  if ((node.kind === 'file' || node.kind === 'folder') && node.spaceId && node.pageId) {
    router.push({ name: 'page', params: { spaceId: node.spaceId, pageId: node.pageId } });
    return;
  }

  if (node.kind === 'space' && node.spaceId) {
    router.push({ name: 'space', params: { spaceId: node.spaceId } });
  }
}

function nodeToTarget(node: BranchNode): TreeContextTarget {
  if (node.kind === 'space' || node.kind === 'more') {
    return {
      kind: 'space',
      spaceId: node.spaceId!,
      isPersonal: node.isPersonal,
      label: node.label,
    };
  }
  return {
    kind: 'page',
    spaceId: node.spaceId!,
    pageId: node.pageId!,
    isPersonal: node.isPersonal,
    label: node.label,
  };
}

function onNodeContextMenu(node: BranchNode, e: MouseEvent) {
  if (node.kind === 'more' || node.id.startsWith('pending-')) return;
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
        :class="{ 'wiki-tree__home--active': isSpacesHome && !focusSpaceId }"
        @click="router.push({ name: 'spaces' })"
      >
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75">
          <path d="M3 9.5 12 3l9 6.5V20a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1V9.5z"/>
        </svg>
        <span>文档首页</span>
      </button>

      <button
        type="button"
        class="wiki-tree__home wiki-tree__home--secondary"
        :class="{ 'wiki-tree__home--active': isMyDocuments }"
        @click="router.push({ name: 'my-documents' })"
      >
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75">
          <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/>
          <path d="M14 2v6h6"/>
        </svg>
        <span>我的文档</span>
      </button>

      <div class="wiki-tree__section" @contextmenu="onRootContextMenu">
        <span class="wiki-tree__section-label">{{ focusSpaceId ? '空间目录' : '目录' }}</span>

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
          <p v-else-if="focusSpaceId" class="wiki-tree__group-label">{{ wiki.getSpace(focusSpaceId)?.name || '空间' }}</p>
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

    <SlModal
      v-model="showCreateSpace"
      :title="createSpaceAsRoot ? '新建共享空间' : '新建子空间'"
      width="400px"
    >
      <p v-if="createSpaceParentLabel" class="wiki-tree__subspace-hint">
        将在「{{ createSpaceParentLabel }}」下创建
      </p>
      <SlInput
        v-model="newSpaceName"
        :label="createSpaceAsRoot ? '空间名称' : '子空间名称'"
        placeholder="例如：2024 软工实训"
      />
      <template #footer>
        <SlButton variant="secondary" @click="showCreateSpace = false">取消</SlButton>
        <SlButton :disabled="!newSpaceName.trim()" @click="submitCreateSpace">创建</SlButton>
      </template>
    </SlModal>

    <SlModal v-model="showRenameSpace" title="重命名空间" width="400px">
      <SlInput v-model="renameSpaceName" label="空间名称" placeholder="新的空间名称" />
      <template #footer>
        <SlButton variant="secondary" @click="showRenameSpace = false">取消</SlButton>
        <SlButton :disabled="!renameSpaceName.trim()" @click="submitRenameSpace">保存</SlButton>
      </template>
    </SlModal>

    <SlModal v-model="showRenamePage" title="重命名文档" width="400px">
      <SlInput v-model="renamePageTitle" label="文档标题" placeholder="新的文档标题" />
      <template #footer>
        <SlButton variant="secondary" @click="showRenamePage = false">取消</SlButton>
        <SlButton :disabled="!renamePageTitle.trim()" @click="submitRenamePage">保存</SlButton>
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
.wiki-tree--resizing { user-select: none; }
.wiki-tree__resize {
  position: absolute; top: 0; right: -3px; width: 6px; height: 100%;
  cursor: col-resize; z-index: 2; touch-action: none;
}
.wiki-tree__resize:hover { background: rgba(59, 130, 246, 0.15); }
.wiki-tree__brand-bar {
  flex-shrink: 0; padding: 1rem 1rem 0.875rem;
  border-bottom: 1px solid var(--iwiki-border-subtle);
}
.wiki-tree__nav {
  flex: 1; min-height: 0; overflow-y: auto; overflow-x: hidden;
  overscroll-behavior: contain; padding: 0.75rem 0.625rem 1.5rem;
  -webkit-overflow-scrolling: touch;
}
.wiki-tree__home {
  display: flex; align-items: center; gap: 0.5rem; width: 100%;
  min-height: 2.125rem; padding: 0.4375rem 0.625rem; margin-bottom: 0.25rem;
  border: none; background: transparent; font-family: inherit; font-size: 0.8125rem;
  font-weight: 500; line-height: 1.45; color: var(--iwiki-fg-secondary);
  border-radius: var(--iwiki-radius); cursor: pointer;
  transition: background var(--iwiki-duration) var(--iwiki-ease), color var(--iwiki-duration) var(--iwiki-ease);
}
.wiki-tree__home svg { flex-shrink: 0; opacity: 0.7; }
.wiki-tree__home:hover { background: var(--iwiki-muted); color: var(--iwiki-fg); }
.wiki-tree__home--active { background: var(--iwiki-primary-soft); color: var(--iwiki-primary); }
.wiki-tree__home--active svg { opacity: 1; color: var(--iwiki-primary); }
.wiki-tree__home--secondary { margin-bottom: 0.75rem; }
.wiki-tree__section { padding-top: 0.125rem; border-top: 1px solid var(--iwiki-border-subtle); }
.wiki-tree__section-label {
  display: block; padding: 0.625rem 0.625rem 0.375rem; font-size: 0.6875rem;
  font-weight: 500; letter-spacing: 0.04em; color: var(--iwiki-muted-fg);
}
.wiki-tree__group-label {
  margin: 0.5rem 0.375rem 0.25rem; padding: 0 0.25rem;
  font-size: 0.6875rem; font-weight: 600; color: var(--iwiki-muted-fg);
}
.wiki-tree__empty {
  margin: 0; padding: 0.375rem 0.625rem 0.75rem; font-size: 0.75rem;
  color: var(--iwiki-muted-fg); line-height: 1.5;
}
.wiki-tree__publish-hint, .wiki-tree__subspace-hint {
  margin: 0 0 0.875rem; font-size: 0.8125rem; color: var(--iwiki-muted-fg); line-height: 1.5;
}
.wiki-tree__publish-label {
  display: block; margin: 0.625rem 0 0.375rem; font-size: 0.8125rem; font-weight: 500;
}
.wiki-tree__publish-select {
  width: 100%; padding: 0.5rem 0.75rem; border: 1px solid var(--iwiki-border-subtle);
  border-radius: var(--iwiki-radius); font-family: inherit; font-size: 0.875rem; background: #fff;
}
@media (max-width: 900px) {
  .wiki-tree {
    position: fixed; left: 0; top: 0; z-index: 50;
    width: min(var(--iwiki-sidebar-w), 85vw); height: 100vh; height: 100dvh;
    max-height: none; transform: translateX(-100%);
    transition: transform 0.25s var(--iwiki-ease); box-shadow: var(--iwiki-shadow-lg);
  }
  .wiki-tree--mobile-open { transform: translateX(0); }
  .wiki-tree__resize { display: none; }
}
</style>
