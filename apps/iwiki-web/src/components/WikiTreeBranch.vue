<script setup lang="ts">
import { ref } from 'vue';

export interface BranchNode {
  id: string;
  label: string;
  kind: 'team' | 'space' | 'folder' | 'file' | 'more';
  spaceId?: string;
  pageId?: string;
  /** more 节点专用：它要续拉的父层（null=空间根层） */
  parentPageId?: string | null;
  editorId?: string;
  isPersonal?: boolean;
  locked?: boolean;
  hasChildren?: boolean;
  children?: BranchNode[];
}

const props = defineProps<{
  nodes: BranchNode[];
  depth?: number;
  expanded: Set<string>;
  activePageId?: string;
  activeSpaceId?: string;
}>();

const emit = defineEmits<{
  toggle: [id: string];
  select: [node: BranchNode];
  contextmenu: [node: BranchNode, event: MouseEvent];
  /** 拖拽放置：dragged 被放到 target 上（仅空间节点可拖） */
  drop: [dragged: BranchNode, target: BranchNode | null];
}>();

const depth = props.depth ?? 0;

/** 当前拖拽悬停的放置目标 id（'__root__'=根层空白处），用于高亮 */
const dropTargetId = ref<string | null>(null);

/** 拖拽状态：本组件树内共享（HTML5 DnD 的 dataTransfer 在 dragover 时读不到数据） */
let dragPayload: BranchNode | null = null;
let suppressClick = false;

function onDragStart(e: DragEvent, node: BranchNode) {
  if (node.kind !== 'space') return; // 只允许拖空间（含根空间）
  dragPayload = node;
  e.dataTransfer?.setData('text/plain', node.id);
  if (e.dataTransfer) e.dataTransfer.effectAllowed = 'move';
}

function onDragOver(e: DragEvent, node: BranchNode | null) {
  if (!dragPayload || dragPayload.kind !== 'space') return;
  // 放到根层空白处（node=null）或另一个空间节点上；不能放到自己身上
  if (node && node.id === dragPayload.id) return;
  e.preventDefault();
  if (e.dataTransfer) e.dataTransfer.dropEffect = 'move';
  dropTargetId.value = node ? node.id : '__root__';
}

function onDragLeave(node: BranchNode | null) {
  const id = node ? node.id : '__root__';
  if (dropTargetId.value === id) dropTargetId.value = null;
}

function onDrop(e: DragEvent, node: BranchNode | null) {
  const dragged = dragPayload;
  dragPayload = null;
  dropTargetId.value = null;
  if (!dragged || dragged.kind !== 'space') return;
  if (node && node.id === dragged.id) return;
  e.preventDefault();
  suppressClick = true;
  setTimeout(() => (suppressClick = false), 0);
  emit('drop', dragged, node);
}

function isOpen(id: string) {
  return props.expanded.has(id);
}

function isActive(node: BranchNode) {
  if (node.kind === 'more') return false;
  if (node.kind === 'file' || node.kind === 'folder') {
    return props.activePageId === node.pageId;
  }
  if (node.kind === 'space') {
    // 空间概览页，或当前文档属于该空间时高亮
    return props.activeSpaceId === node.spaceId && !props.activePageId;
  }
  return false;
}

function hasChildren(node: BranchNode) {
  return node.kind !== 'more' && (node.children?.length ?? 0) > 0;
}

function showChevron(node: BranchNode) {
  if (node.kind === 'more') return false;
  // 懒加载：children 尚未拉取时也可能有子级，靠 hasChildren 标记显示箭头
  return node.kind === 'space' || hasChildren(node) || Boolean(node.hasChildren);
}

function onRowClick(node: BranchNode) {
  emit('select', node);
}

function onChevronClick(e: Event, id: string) {
  e.stopPropagation();
  emit('toggle', id);
}

function onContextMenu(e: MouseEvent, node: BranchNode) {
  e.preventDefault();
  e.stopPropagation();
  emit('contextmenu', node, e);
}
function onDropEnd() {
  dragPayload = null;
  dropTargetId.value = null;
}
</script>

<template>
  <div :class="{ 'tree-branch__root-drop': depth === 0 }">
    <!-- 根层放置区：把空间拖到这里 = 迁移成独立根空间 -->
    <div
      v-if="depth === 0"
      class="tree-branch__dropzone"
      :class="{ 'tree-branch__dropzone--hot': dropTargetId === '__root__' }"
      @dragover="onDragOver($event, null)"
      @dragleave="onDragLeave(null)"
      @drop="onDrop($event, null)"
    >
      {{ dropTargetId === '__root__' ? '松手成为独立知识库' : '拖到这里设为独立知识库' }}
    </div>
    <ul class="tree-branch" :class="{ 'tree-branch--root': depth === 0 }">
    <li v-for="node in nodes" :key="node.id" class="tree-branch__item">
      <div
        class="tree-branch__row"
        :class="{
          'tree-branch__row--active': isActive(node),
          'tree-branch__row--folder': node.kind !== 'file',
          'tree-branch__row--space': node.kind === 'space',
          'tree-branch__row--droppable': dropTargetId === node.id,
        }"
        :draggable="node.kind === 'space'"
        @dragstart="onDragStart($event, node)"
        @dragover="onDragOver($event, node)"
        @dragleave="onDragLeave(node)"
        @drop="onDrop($event, node)"
        @dragend="onDropEnd"
        @contextmenu="onContextMenu($event, node)"
      >
        <button
          type="button"
          class="tree-branch__main"
          :class="{ 'tree-branch__main--more': node.kind === 'more' }"
          :title="node.kind === 'more' ? '加载更多' : node.label"
          @click="onRowClick(node)"
        >
          <span v-if="node.kind === 'space'" class="tree-branch__icon" aria-hidden="true">
            <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75">
              <path d="M22 19a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5l2 3h9a2 2 0 0 1 2 2z"/>
            </svg>
          </span>

          <span v-else-if="node.kind === 'more'" class="tree-branch__icon tree-branch__icon--more" aria-hidden="true"></span>

          <span v-else-if="node.kind === 'file'" class="tree-branch__icon tree-branch__icon--file" aria-hidden="true">
            <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5">
              <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/>
              <path d="M14 2v6h6"/>
            </svg>
          </span>

          <span v-else class="tree-branch__icon" aria-hidden="true">
            <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75">
              <path d="M22 19a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5l2 3h9a2 2 0 0 1 2 2z"/>
            </svg>
          </span>

          <span
            class="tree-branch__label"
            :class="{ 'tree-branch__label--more': node.kind === 'more' }"
          >{{ node.label }}</span>
          <svg
            v-if="node.locked"
            class="tree-branch__lock"
            width="12"
            height="12"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            stroke-width="2"
            aria-label="需申请权限"
          >
            <rect x="3" y="11" width="18" height="11" rx="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/>
          </svg>
        </button>

        <button
          v-if="showChevron(node)"
          type="button"
          class="tree-branch__chevron"
          :class="{ 'tree-branch__chevron--open': isOpen(node.id) }"
          :aria-label="isOpen(node.id) ? '收起' : '展开'"
          :aria-expanded="isOpen(node.id)"
          @click="onChevronClick($event, node.id)"
        >
          <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
            <path d="M9 18l6-6-6-6"/>
          </svg>
        </button>
        <span v-else class="tree-branch__chevron-spacer" aria-hidden="true" />
      </div>

      <WikiTreeBranch
        v-if="hasChildren(node) && isOpen(node.id)"
        :nodes="node.children!"
        :depth="depth + 1"
        :expanded="expanded"
        :active-page-id="activePageId"
        :active-space-id="activeSpaceId"
        @toggle="emit('toggle', $event)"
        @select="emit('select', $event)"
        @contextmenu="(n, ev) => emit('contextmenu', n, ev)"
      />
    </li>
  </ul>
  </div>
</template>

<style scoped>
.tree-branch {
  list-style: none;
  margin: 0;
  padding: 0;
}
.tree-branch:not(.tree-branch--root) {
  padding-left: 0.5rem;
  margin-left: 0.625rem;
  border-left: 1px solid var(--iwiki-border-subtle);
}
/* 根层放置区：默认收起为一条细线，拖拽经过时展开提示 */
.tree-branch__root-drop {
  position: relative;
}
.tree-branch__dropzone {
  margin: 0.25rem 0.25rem 0.375rem;
  padding: 0.25rem 0.5rem;
  border: 1.5px dashed transparent;
  border-radius: var(--iwiki-radius);
  font-size: 0.6875rem;
  color: var(--iwiki-muted-fg);
  text-align: center;
  transition: all var(--iwiki-duration) var(--iwiki-ease);
}
.tree-branch__dropzone--hot {
  border-color: var(--iwiki-primary);
  color: var(--iwiki-primary);
  background: var(--iwiki-primary-soft);
}
.tree-branch__row--droppable {
  outline: 1.5px dashed var(--iwiki-primary);
  outline-offset: -1.5px;
  background: var(--iwiki-primary-soft);
}
.tree-branch__row[draggable='true'] {
  cursor: grab;
}
.tree-branch__row[draggable='true']:active {
  cursor: grabbing;
}
.tree-branch__item {
  margin: 0;
  /* 长列表滚动性能：让浏览器跳过视口外条目的布局/绘制 */
  content-visibility: auto;
  contain-intrinsic-size: auto 2rem;
}
.tree-branch__row {
  display: flex;
  align-items: center;
  gap: 0;
  width: 100%;
  min-height: 2rem;
  margin-bottom: 1px;
  border-radius: var(--iwiki-radius);
  color: var(--iwiki-fg-secondary);
  transition: background var(--iwiki-duration) var(--iwiki-ease),
              color var(--iwiki-duration) var(--iwiki-ease);
}
.tree-branch__row--folder,
.tree-branch__row--space {
  color: var(--iwiki-fg);
}
.tree-branch__row:hover {
  background: var(--iwiki-muted);
  color: var(--iwiki-fg);
}
.tree-branch__row--active {
  background: var(--iwiki-primary-soft);
  color: var(--iwiki-primary);
}
.tree-branch__main {
  display: flex;
  align-items: center;
  gap: 0.375rem;
  flex: 1;
  min-width: 0;
  min-height: 2rem;
  padding: 0.3125rem 0.25rem 0.3125rem 0.375rem;
  border: none;
  background: transparent;
  font-family: var(--iwiki-font-sidebar);
  font-size: 0.8125rem;
  font-weight: 400;
  line-height: 1.45;
  letter-spacing: 0;
  color: inherit;
  cursor: pointer;
  text-align: left;
  border-radius: var(--iwiki-radius);
}
.tree-branch__row--folder .tree-branch__main,
.tree-branch__row--space .tree-branch__main {
  font-weight: 500;
}
.tree-branch__row--active .tree-branch__main {
  font-weight: 500;
}
.tree-branch__chevron {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 1.25rem;
  height: 1.25rem;
  margin-right: 0.2rem;
  flex-shrink: 0;
  border: none;
  background: transparent;
  padding: 0;
  color: var(--iwiki-muted-fg);
  border-radius: var(--iwiki-radius-sm);
  cursor: pointer;
  opacity: 0.7;
  transition: transform var(--iwiki-duration) var(--iwiki-ease),
              color var(--iwiki-duration) var(--iwiki-ease),
              background var(--iwiki-duration) var(--iwiki-ease),
              opacity var(--iwiki-duration) var(--iwiki-ease);
}
.tree-branch__row:hover .tree-branch__chevron { opacity: 1; }
.tree-branch__chevron:hover {
  color: var(--iwiki-fg-secondary);
  background: rgba(31, 35, 41, 0.06);
}
.tree-branch__chevron--open {
  transform: rotate(90deg);
}
.tree-branch__chevron-spacer {
  width: 1.25rem;
  height: 1.25rem;
  margin-right: 0.2rem;
  flex-shrink: 0;
}
.tree-branch__icon {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 1.125rem;
  height: 1.125rem;
  flex-shrink: 0;
  opacity: 0.9;
  color: var(--iwiki-fg-secondary);
}
.tree-branch__icon--file {
  opacity: 0.55;
  color: var(--iwiki-muted-fg);
}
.tree-branch__row--active .tree-branch__icon {
  opacity: 1;
  color: var(--iwiki-primary);
}
.tree-branch__label {
  flex: 1;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.tree-branch__label--more {
  font-weight: 500;
  letter-spacing: 0;
  color: var(--iwiki-muted-fg);
}
.tree-branch__main--more:hover .tree-branch__label--more {
  color: var(--iwiki-primary);
}
.tree-branch__icon--more {
  width: 12px;
  height: 12px;
  flex-shrink: 0;
  border-radius: 3px;
  background: currentColor;
  opacity: 0.18;
}
.tree-branch__lock {
  flex-shrink: 0;
  opacity: 0.5;
  color: var(--iwiki-muted-fg);
}
.tree-branch__row--active .tree-branch__lock {
  color: var(--iwiki-primary);
  opacity: 0.8;
}
</style>
