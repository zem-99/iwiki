<script setup lang="ts">
import { computed } from 'vue';
import { useRoute } from 'vue-router';
import { useAppBootstrap } from '@/composables/auth/useAppBootstrap';
import { isPublicPath, isOAuthCallbackLocation } from '@/composables/auth/oauth-guard';

const route = useRoute();
const { wiki } = useAppBootstrap();

const showPublicShell = computed(
  () => isPublicPath(route.path) || isOAuthCallbackLocation()
);
</script>

<template>
  <div v-if="showPublicShell" class="sse-ui-root">
    <RouterView />
  </div>
  <div v-else-if="!wiki.initialized && wiki.loading" class="app-loading">
    <SlSpinner size="lg" />
    <p>加载 iWiki…</p>
  </div>
  <div v-else-if="wiki.error" class="app-loading">
    <p>{{ wiki.error }}</p>
    <SlButton @click="wiki.bootstrap()">重试</SlButton>
  </div>
  <div v-else class="sse-ui-root">
    <RouterView />
  </div>
</template>

<style>
html, body, #app {
  margin: 0;
  padding: 0;
  min-height: 100vh;
  min-height: 100dvh;
}
.app-loading {
  min-height: 100vh;
  min-height: 100dvh;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 1rem;
  color: var(--iwiki-muted-fg);
}
</style>
