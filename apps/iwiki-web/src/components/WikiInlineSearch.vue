<script setup lang="ts">
import { ref, watch, nextTick } from 'vue';
import { useRouter } from 'vue-router';
import { useWikiStore, type WikiPage } from '@/stores/wiki';
import { useWikiUiStore } from '@/stores/wiki-ui';

const router = useRouter();
const wiki = useWikiStore();
const ui = useWikiUiStore();
const inputRef = ref<HTMLInputElement | null>(null);
const results = ref<WikiPage[]>([]);
let timer: ReturnType<typeof setTimeout> | null = null;

watch(
  () => ui.searchOpen,
  async (open) => {
    if (open) {
      await nextTick();
      inputRef.value?.focus();
    } else {
      results.value = [];
    }
  },
  { immediate: true }
);

watch(
  () => ui.searchQuery,
  (q) => {
    if (timer) clearTimeout(timer);
    timer = setTimeout(async () => {
      const text = q.trim();
      results.value = text ? await wiki.searchPages(text) : [];
    }, 280);
  }
);

function openPage(spaceId: string, pageId: string) {
  ui.closeSearch();
  router.push({ name: 'page', params: { spaceId, pageId } });
}
</script>

<template>
  <section class="wiki-inline-search" aria-label="文档搜索">
    <div class="wiki-inline-search__panel">
      <div class="wiki-inline-search__bar iwiki-search">
        <svg class="iwiki-search__icon" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
          <circle cx="11" cy="11" r="8"/><path d="m21 21-4.3-4.3"/>
        </svg>
        <input
          ref="inputRef"
          v-model="ui.searchQuery"
          class="iwiki-search__input wiki-inline-search__input"
          placeholder="搜索文档标题与内容…"
          type="search"
          @keydown.esc="ui.closeSearch()"
        />
        <button type="button" class="wiki-inline-search__close" aria-label="关闭搜索" @click="ui.closeSearch()">
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
            <path d="M6 6l12 12M18 6L6 18"/>
          </svg>
        </button>
      </div>

      <div v-if="ui.searchQuery.trim() && results.length" class="wiki-inline-search__results iwiki-surface">
        <button
          v-for="page in results"
          :key="page.id"
          type="button"
          class="wiki-inline-search__hit"
          @click="openPage(page.spaceId, page.id)"
        >
          <span class="wiki-inline-search__hit-title">{{ page.title }}</span>
          <span class="wiki-inline-search__hit-meta">{{ wiki.getSpace(page.spaceId)?.name }}</span>
        </button>
      </div>
      <p v-else-if="ui.searchQuery.trim()" class="wiki-inline-search__hint">未找到匹配文档</p>
      <p v-else class="wiki-inline-search__hint">输入关键词搜索 · AI 将侧重全库检索</p>
    </div>
  </section>
</template>

<style scoped>
.wiki-inline-search {
  flex: 1;
  display: flex;
  align-items: flex-start;
  justify-content: center;
  min-height: calc(100vh - var(--iwiki-header-h));
  padding: min(14vh, 6rem) 1.5rem 2rem;
  background: inherit;
  animation: wiki-search-in 0.32s var(--iwiki-ease);
}
@keyframes wiki-search-in {
  from {
    opacity: 0;
    transform: translateY(-1rem);
  }
  to {
    opacity: 1;
    transform: none;
  }
}
.wiki-inline-search__panel {
  width: 100%;
  max-width: 36rem;
}
.wiki-inline-search__bar {
  padding: 0.75rem 0.75rem 0.75rem 1.125rem;
  box-shadow: var(--iwiki-shadow-md);
}
.wiki-inline-search__input {
  font-size: 1.0625rem;
}
.wiki-inline-search__close {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 2rem;
  height: 2rem;
  border: none;
  background: transparent;
  border-radius: var(--iwiki-radius);
  color: var(--iwiki-muted-fg);
  cursor: pointer;
  flex-shrink: 0;
  transition: background var(--iwiki-duration) var(--iwiki-ease),
              color var(--iwiki-duration) var(--iwiki-ease);
}
.wiki-inline-search__close:hover {
  background: var(--iwiki-muted);
  color: var(--iwiki-fg);
}
.wiki-inline-search__results {
  margin-top: 0.875rem;
  overflow: hidden;
  max-height: min(50vh, 24rem);
  overflow-y: auto;
}
.wiki-inline-search__hit {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 1rem;
  width: 100%;
  padding: 0.875rem 1rem;
  border: none;
  border-bottom: 1px solid var(--iwiki-border-subtle);
  background: transparent;
  font-family: inherit;
  text-align: left;
  cursor: pointer;
  transition: background var(--iwiki-duration) var(--iwiki-ease);
}
.wiki-inline-search__hit:last-child { border-bottom: none; }
.wiki-inline-search__hit:hover { background: var(--iwiki-muted); }
.wiki-inline-search__hit-title {
  font-size: 0.9375rem;
  font-weight: 500;
  color: var(--iwiki-fg);
}
.wiki-inline-search__hit-meta {
  font-size: 0.75rem;
  color: var(--iwiki-muted-fg);
  flex-shrink: 0;
}
.wiki-inline-search__hint {
  margin: 0.875rem 0 0;
  text-align: center;
  font-size: 0.8125rem;
  color: var(--iwiki-muted-fg);
}
</style>
