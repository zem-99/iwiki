<script setup lang="ts">

import { ref, watch } from 'vue';

import { useRoute, useRouter } from 'vue-router';

import { useWikiStore, type WikiPage } from '@/stores/wiki';

import DocCard from '@/components/DocCard.vue';



const route = useRoute();

const router = useRouter();

const wiki = useWikiStore();



const query = ref((route.query.q as string) || '');

const results = ref<WikiPage[]>([]);

let timer: ReturnType<typeof setTimeout> | null = null;



watch(() => route.query.q, (q) => {

  query.value = (q as string) || '';

});



watch(query, (q) => {

  if (timer) clearTimeout(timer);

  timer = setTimeout(async () => {

    const text = q.trim();

    results.value = text ? await wiki.searchPages(text) : [];

  }, 300);

}, { immediate: true });



function search() {

  router.replace({ name: 'search', query: { q: query.value } });

}



function go(page: { spaceId: string; id: string }) {

  router.push({ name: 'page', params: { spaceId: page.spaceId, pageId: page.id } });

}

</script>



<template>

  <div class="iwiki-container search-page">

    <h1 class="search-page__title">搜索</h1>



    <div class="docs-search">

      <svg class="docs-search__icon" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">

        <circle cx="11" cy="11" r="8"/><path d="m21 21-4.3-4.3"/>

      </svg>

      <input

        v-model="query"

        class="docs-search__input"

        placeholder="输入关键词，搜索标题与正文..."

        @keydown.enter="search"

      />

      <SlButton size="sm" @click="search">搜索</SlButton>

    </div>



    <p v-if="query && results.length" class="search-page__count">找到 {{ results.length }} 篇文档</p>



    <div v-if="query && results.length" class="docs-grid">

      <DocCard

        v-for="page in results"

        :key="page.id"

        :page="page"

        :space="wiki.getSpace(page.spaceId)"

        @click="go(page)"

      />

    </div>



    <div v-else-if="query" class="search-empty">

      <p>未找到「{{ query }}」相关文档</p>

    </div>



    <div v-else class="search-empty">

      <p>输入关键词开始全文搜索</p>

    </div>

  </div>

</template>



<style scoped>

.search-page { padding-bottom: 3rem; }

.search-page__title { font-size: 1.75rem; font-weight: 700; margin: 0 0 1.5rem; letter-spacing: -0.02em; }

.search-page__count { font-size: 0.875rem; color: var(--iwiki-muted-fg); margin: 0 0 1rem; }

.docs-search {

  display: flex;

  align-items: center;

  gap: 0.75rem;

  padding: 0.5rem 0.5rem 0.5rem 1rem;

  background: #fff;

  border: 1px solid var(--iwiki-border);

  border-radius: var(--iwiki-radius);

  margin-bottom: 1.5rem;

}

.docs-search__icon { color: var(--iwiki-muted-fg); }

.docs-search__input {

  flex: 1;

  border: none;

  outline: none;

  font-family: inherit;

  font-size: 0.9375rem;

  background: transparent;

}

.docs-grid {

  display: grid;

  grid-template-columns: repeat(auto-fill, minmax(220px, 1fr));

  gap: 1.25rem;

}

.search-empty {

  text-align: center;

  padding: 4rem 0;

  color: var(--iwiki-muted-fg);

}

</style>

