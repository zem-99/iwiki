<script setup lang="ts">
defineProps<{
  title?: string;
  description?: string;
}>();
</script>

<template>
  <div class="resource-not-found">
    <p class="resource-not-found__code" aria-hidden="true">404</p>
    <h1 class="resource-not-found__title">{{ title ?? '页面不存在' }}</h1>
    <p v-if="description" class="resource-not-found__desc">{{ description }}</p>
    <div v-if="$slots.default" class="resource-not-found__action">
      <slot />
    </div>
  </div>
</template>

<style scoped>
.resource-not-found {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  padding: 4rem 1.5rem;
  text-align: center;
  min-height: min(60vh, 32rem);
}
.resource-not-found__code {
  margin: 0 0 0.75rem;
  font-size: clamp(3rem, 12vw, 5rem);
  font-weight: 700;
  line-height: 1;
  letter-spacing: -0.04em;
  color: var(--iwiki-border, #cbd5e1);
}
.resource-not-found__title {
  margin: 0 0 0.5rem;
  font-size: 1.125rem;
  font-weight: 650;
  color: var(--iwiki-fg, #0f172a);
}
.resource-not-found__desc {
  margin: 0 0 1.25rem;
  max-width: 28rem;
  font-size: 0.875rem;
  line-height: 1.6;
  color: var(--iwiki-muted-fg, #64748b);
}
.resource-not-found__action {
  display: flex;
  gap: 0.75rem;
  flex-wrap: wrap;
  justify-content: center;
}
</style>
