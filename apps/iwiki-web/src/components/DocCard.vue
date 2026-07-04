<script setup lang="ts">
import type { WikiPage, WikiSpace } from '@/stores/wiki';

defineProps<{
  page: WikiPage;
  space?: WikiSpace;
}>();

defineEmits<{ click: [] }>();
</script>

<template>
  <article class="doc-card" @click="$emit('click')">
    <div class="doc-card__cover">
      <div class="doc-card__cover-placeholder">
        <svg width="32" height="32" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" opacity="0.4">
          <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><path d="M14 2v6h6M16 13H8M16 17H8M10 9H8"/>
        </svg>
      </div>
    </div>
    <div class="doc-card__body">
      <h3 class="doc-card__title">{{ page.title }}</h3>
      <p v-if="space" class="doc-card__space">{{ space.name }}</p>
      <div class="doc-card__meta">
        <span>{{ page.editor }}</span>
        <span class="doc-card__dot">·</span>
        <span>{{ page.updatedAt }}</span>
      </div>
    </div>
  </article>
</template>

<style scoped>
.doc-card {
  background: var(--iwiki-card);
  border: 1px solid var(--iwiki-border);
  border-radius: var(--iwiki-radius);
  overflow: hidden;
  cursor: pointer;
  transition: box-shadow 0.2s, transform 0.2s, border-color 0.2s;
}
.doc-card:hover {
  box-shadow: 0 8px 24px rgba(99, 102, 241, 0.08);
  transform: translateY(-2px);
  border-color: #c7d2fe;
}
.doc-card__cover {
  height: 120px;
  background: linear-gradient(135deg, #eef2ff 0%, #f5f3ff 50%, #faf5ff 100%);
  display: flex;
  align-items: center;
  justify-content: center;
}
.doc-card__cover-placeholder { color: var(--iwiki-primary); }
.doc-card__body { padding: 1rem 1.125rem 1.125rem; }
.doc-card__title {
  font-size: 0.9375rem;
  font-weight: 600;
  margin: 0 0 0.375rem;
  line-height: 1.4;
  display: -webkit-box;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
  overflow: hidden;
}
.doc-card__space {
  font-size: 0.75rem;
  color: var(--iwiki-primary);
  margin: 0 0 0.5rem;
}
.doc-card__meta {
  font-size: 0.75rem;
  color: var(--iwiki-muted-fg);
  display: flex;
  align-items: center;
  gap: 0.25rem;
}
.doc-card__dot { opacity: 0.5; }
</style>
