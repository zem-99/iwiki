<script setup lang="ts">
export interface BranchNode {
  id: string;
  label: string;
  kind: 'team' | 'space' | 'folder' | 'file';
  spaceId?: string;
  pageId?: string;
  editorId?: string;
  isPersonal?: boolean;
  locked?: boolean;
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
}>();

const depth = props.depth ?? 0;

function isOpen(id: string) {
  return props.expanded.has(id);
}

function isActive(node: BranchNode) {
  if (node.kind === 'file' || node.kind === 'folder') {
    return props.activePageId === node.pageId;
  }
  if (node.kind === 'space') {
    return props.activeSpaceId === node.spaceId && !props.activePageId;
  }
  return false;
}

function hasChildren(node: BranchNode) {
  return (node.children?.length ?? 0) > 0;
}

function showChevron(node: BranchNode) {
  return node.kind === 'space' || hasChildren(node);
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
</script>

<template>
  <ul class="tree-branch" :class="{ 'tree-branch--root': depth === 0 }">
    <li v-for="node in nodes" :key="node.id" class="tree-branch__item">
      <button
        type="button"
        class="tree-branch__row"
        :class="{
          'tree-branch__row--active': isActive(node),
          'tree-branch__row--folder': node.kind !== 'file',
          'tree-branch__row--space': node.kind === 'space',
        }"
        @click="onRowClick(node)"
        @contextmenu="onContextMenu($event, node)"
      >
        <span
          v-if="showChevron(node)"
          class="tree-branch__chevron"
          :class="{ 'tree-branch__chevron--open': isOpen(node.id) }"
          role="presentation"
          @click="onChevronClick($event, node.id)"
        >
          <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
            <path d="M9 18l6-6-6-6"/>
          </svg>
        </span>

        <span v-if="node.kind === 'space'" class="tree-branch__icon tree-branch__icon--space" aria-hidden="true">
          <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75">
            <path d="M22 19a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5l2 3h9a2 2 0 0 1 2 2z"/>
          </svg>
        </span>

        <span v-else-if="node.kind === 'file'" class="tree-branch__icon tree-branch__icon--file" aria-hidden="true">
          <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5">
            <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/>
            <path d="M14 2v6h6"/>
          </svg>
        </span>

        <span v-else-if="!showChevron(node)" class="tree-branch__icon" aria-hidden="true">
          <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75">
            <path d="M22 19a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5l2 3h9a2 2 0 0 1 2 2z"/>
          </svg>
        </span>

        <span class="tree-branch__label" :title="node.label">{{ node.label }}</span>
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
</template>

<style scoped>
.tree-branch {
  list-style: none;
  margin: 0;
  padding: 0;
}
.tree-branch:not(.tree-branch--root) {
  padding-left: 0.75rem;
  margin-left: 0.625rem;
  border-left: 1px solid var(--iwiki-border-subtle);
}
.tree-branch__item {
  margin: 0;
}
.tree-branch__row {
  display: flex;
  align-items: center;
  gap: 0.375rem;
  width: 100%;
  min-height: 2rem;
  padding: 0.3125rem 0.5rem;
  margin-bottom: 1px;
  border: none;
  background: transparent;
  font-family: var(--iwiki-font-sidebar);
  font-size: 0.8125rem;
  font-weight: 400;
  line-height: 1.45;
  letter-spacing: 0.01em;
  color: var(--iwiki-fg-secondary);
  border-radius: calc(var(--iwiki-radius) - 1px);
  cursor: pointer;
  text-align: left;
  transition: background var(--iwiki-duration) var(--iwiki-ease),
              color var(--iwiki-duration) var(--iwiki-ease);
}
.tree-branch__row--folder,
.tree-branch__row--space {
  font-weight: 500;
  color: var(--iwiki-fg);
}
.tree-branch__row:hover {
  background: var(--iwiki-muted);
  color: var(--iwiki-fg);
}
.tree-branch__row--active {
  background: var(--iwiki-primary-soft);
  color: var(--iwiki-primary);
  font-weight: 500;
  box-shadow: inset 2px 0 0 var(--iwiki-primary);
}
.tree-branch__chevron {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 1.125rem;
  height: 1.125rem;
  flex-shrink: 0;
  color: var(--iwiki-muted-fg);
  border-radius: 3px;
  transition: transform var(--iwiki-duration) var(--iwiki-ease),
              color var(--iwiki-duration) var(--iwiki-ease);
}
.tree-branch__chevron:hover {
  color: var(--iwiki-fg-secondary);
  background: rgba(0, 0, 0, 0.04);
}
.tree-branch__chevron--open {
  transform: rotate(90deg);
}
.tree-branch__icon {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 1.125rem;
  height: 1.125rem;
  flex-shrink: 0;
  opacity: 0.65;
  color: var(--iwiki-muted-fg);
}
.tree-branch__icon--space {
  opacity: 0.85;
  color: var(--iwiki-primary);
}
.tree-branch__row--active .tree-branch__icon--space {
  color: var(--iwiki-primary);
  opacity: 1;
}
.tree-branch__label {
  flex: 1;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.tree-branch__lock {
  flex-shrink: 0;
  opacity: 0.55;
  color: var(--iwiki-muted-fg);
}
.tree-branch__row--active .tree-branch__lock {
  color: var(--iwiki-primary);
  opacity: 0.85;
}
</style>
