<script setup lang="ts">
import { onMounted, onUnmounted } from 'vue';
import type { TreeContextMenuItem } from '@/composables/wiki/tree-context-types';

defineProps<{
  x: number;
  y: number;
  items: TreeContextMenuItem[];
}>();

const emit = defineEmits<{
  select: [id: string];
  close: [];
}>();

function onSelect(id: string) {
  emit('select', id);
  emit('close');
}

function onDocPointerDown(e: Event) {
  const target = e.target as HTMLElement;
  if (target.closest('.tree-ctx')) return;
  emit('close');
}

function onScroll() {
  emit('close');
}

onMounted(() => {
  window.addEventListener('mousedown', onDocPointerDown, true);
  window.addEventListener('scroll', onScroll, true);
  window.addEventListener('keydown', onEscape);
});

onUnmounted(() => {
  window.removeEventListener('mousedown', onDocPointerDown, true);
  window.removeEventListener('scroll', onScroll, true);
  window.removeEventListener('keydown', onEscape);
});

function onEscape(e: KeyboardEvent) {
  if (e.key === 'Escape') emit('close');
}
</script>

<template>
  <Teleport to="body">
    <div
      class="tree-ctx"
      :style="{ left: `${x}px`, top: `${y}px` }"
      role="menu"
      @mousedown.stop
      @contextmenu.prevent
    >
      <button
        v-for="item in items"
        :key="item.id"
        type="button"
        class="tree-ctx__item"
        :class="{ 'tree-ctx__item--danger': item.danger }"
        :disabled="item.disabled"
        role="menuitem"
        @click="onSelect(item.id)"
      >
        {{ item.label }}
      </button>
    </div>
  </Teleport>
</template>

<style scoped>
.tree-ctx {
  position: fixed;
  z-index: 1000;
  min-width: 10rem;
  padding: 0.375rem;
  background: #fff;
  border: 1px solid var(--iwiki-border-subtle);
  border-radius: var(--iwiki-radius);
  box-shadow: 0 8px 24px rgba(15, 23, 42, 0.12);
}
.tree-ctx__item {
  display: block;
  width: 100%;
  padding: 0.4375rem 0.625rem;
  border: none;
  background: transparent;
  font-family: inherit;
  font-size: 0.8125rem;
  text-align: left;
  color: var(--iwiki-fg);
  border-radius: calc(var(--iwiki-radius) - 2px);
  cursor: pointer;
}
.tree-ctx__item:hover:not(:disabled) {
  background: var(--iwiki-muted);
}
.tree-ctx__item--danger {
  color: #dc2626;
}
.tree-ctx__item:disabled {
  opacity: 0.45;
  cursor: not-allowed;
}
</style>
