<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { useWikiStore } from '@/stores/wiki';
import ResourceNotFound from '@/components/ResourceNotFound.vue';

const route = useRoute();
const router = useRouter();
const wiki = useWikiStore();

const spaceId = computed(() => route.params.spaceId as string);
const space = computed(() => wiki.getSpace(spaceId.value));
const loading = ref(false);
const notFound = ref(false);

const childSpacesAll = computed(() =>
  wiki.getChildSpaces(spaceId.value).sort((a, b) => a.name.localeCompare(b.name, 'zh'))
);

const rootPagesAll = computed(() =>
  wiki
    .getChildPages(spaceId.value, null)
    .slice()
    .sort((a, b) => a.title.localeCompare(b.title, 'zh'))
);

/** 文档分页：空间文档多时不再一次性罗列 */
const page = ref(1);
const PAGE_SIZE = 12;
const rootPages = computed(() =>
  rootPagesAll.value.slice((page.value - 1) * PAGE_SIZE, page.value * PAGE_SIZE)
);

const childSpaces = computed(() => childSpacesAll.value);

const totalPages = computed(() => wiki.catalogTotalOf(spaceId.value, null));
const hasMore = computed(() => wiki.catalogHasMoreEntries(spaceId.value, null));
const loadingMore = ref(false);

async function loadMore() {
  loadingMore.value = true;
  try {
    await wiki.loadMoreSpaceCatalog(spaceId.value, null);
  } finally {
    loadingMore.value = false;
  }
}

const hasEntries = computed(() => childSpacesAll.value.length > 0 || rootPagesAll.value.length > 0);

async function loadSpace() {
  loading.value = true;
  notFound.value = false;
  try {
    await wiki.ensureCatalog(spaceId.value, null);
    if (!wiki.getSpace(spaceId.value)) {
      notFound.value = true;
    }
  } finally {
    loading.value = false;
  }
}

watch(spaceId, loadSpace, { immediate: true });

function goSpaces() {
  router.push({ name: 'spaces' });
}

function openSpace(id: string) {
  router.push({ name: 'space', params: { spaceId: id } });
}

function openSpaceCatalog(id: string) {
  router.push({ name: 'space-catalog', params: { spaceId: id } });
}

function openPage(pageSpaceId: string, pageId: string) {
  router.push({ name: 'page', params: { spaceId: pageSpaceId, pageId } });
}

function openTemplateLibrary() {
  const current = space.value;
  if (!current?.teamId || current.isPersonal) return;
  router.push({
    name: 'team-templates',
    params: { teamId: current.teamId },
    query: { spaceId: current.id },
  });
}

async function createPage() {
  try {
    const id = await wiki.createPage(
      spaceId.value,
      '未命名页面',
      null,
      undefined,
      [],
      '',
      [],
      'rich'
    );
    router.push({
      name: 'page-edit',
      params: { spaceId: spaceId.value, pageId: id },
      query: { new: '1', mode: 'rich' },
    });
  } catch (e) {
    window.alert(e instanceof Error ? e.message : '创建文档失败');
  }
}
</script>

<template>
  <div v-if="notFound" class="space-view space-view--missing">
    <ResourceNotFound
      title="空间不存在"
      description="该空间不存在、已被删除，或您无权访问。"
    >
      <SlButton @click="goSpaces">返回文档首页</SlButton>
    </ResourceNotFound>
  </div>
  <div v-else-if="space" class="space-view">
    <div class="space-view__inner">
      <header class="space-view__header">
        <p class="space-view__eyebrow">空间</p>
        <div class="space-view__title-row">
          <h1 class="space-view__title">{{ space.name }}</h1>
          <SlButton v-if="hasEntries" size="sm" variant="secondary" @click="createPage">+ 新建</SlButton>
          <SlButton
            v-if="!space.isPersonal && space.visibility === 'team' && space.teamId"
            size="sm"
            variant="secondary"
            @click="openTemplateLibrary"
          >
            模板库
          </SlButton>
        </div>
        <p class="space-view__desc">{{ space.description || '点击下方子空间或文档进入。' }}</p>
      </header>

      <p v-if="loading" class="space-view__more">目录加载中…</p>

      <section v-if="childSpaces.length" class="space-view__section">
        <h2 class="space-view__section-title">子空间</h2>
        <ul class="space-view__list">
          <li v-for="child in childSpaces" :key="child.id" class="space-view__space-card">
            <button
              type="button"
              class="space-view__space-main"
              :aria-label="`进入子空间 ${child.name}`"
              @click="openSpace(child.id)"
            >
              <span class="space-view__item-icon" aria-hidden="true">
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75">
                  <path d="M22 19a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5l2 3h9a2 2 0 0 1 2 2z" />
                </svg>
              </span>
              <span class="space-view__space-copy">
                <span class="space-view__item-label">{{ child.name }}</span>
                <span class="space-view__space-desc">{{ child.description || '浏览该子空间的文档' }}</span>
              </span>
            </button>
            <button
              type="button"
              class="space-view__focus-button"
              :aria-label="`以 ${child.name} 为根独立浏览`"
              @click="openSpaceCatalog(child.id)"
            >
              独立浏览
              <span aria-hidden="true">↗</span>
            </button>
          </li>
        </ul>
      </section>

      <section v-if="rootPages.length" class="space-view__section">
        <div class="space-view__section-head">
          <h2 class="space-view__section-title">文档</h2>
          <span class="space-view__section-count">
            {{ rootPagesAll.length }}<template v-if="totalPages > rootPagesAll.length"> / {{ totalPages }}</template> 篇
          </span>
        </div>
        <ul class="space-view__list">
          <li v-for="p in rootPages" :key="p.id">
            <button
              type="button"
              class="space-view__item space-view__item--page"
              :title="p.title"
              @click="openPage(p.spaceId, p.id)"
            >
              <span class="space-view__item-icon" aria-hidden="true">
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5">
                  <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" />
                  <path d="M14 2v6h6" />
                </svg>
              </span>
              <span class="space-view__item-label">{{ p.title }}</span>
              <span class="space-view__item-arrow" aria-hidden="true">→</span>
            </button>
          </li>
        </ul>
        <div v-if="rootPagesAll.length > PAGE_SIZE" class="space-view__pager">
          <SlPagination
            :page="page"
            :page-size="PAGE_SIZE"
            :total="rootPagesAll.length"
            @update:page="(p: number) => (page = p)"
          />
        </div>
        <button
          v-else-if="hasMore"
          type="button"
          class="space-view__more"
          :disabled="loadingMore"
          @click="loadMore"
        >
          {{ loadingMore ? '加载中…' : '加载更多' }}
        </button>
      </section>

      <div v-if="!loading && !hasEntries" class="space-view__empty">
        <p>此空间下暂无子空间或文档</p>
        <SlButton @click="createPage">创建第一篇文档</SlButton>
      </div>
    </div>
  </div>
  <div v-else-if="loading" class="space-view space-view--missing">
    <p>目录加载中…</p>
  </div>
  <div v-else class="space-view space-view--missing">
    <ResourceNotFound title="空间不存在">
      <SlButton @click="goSpaces">返回文档首页</SlButton>
    </ResourceNotFound>
  </div>
</template>

<style scoped>
.space-view {
  min-height: calc(100vh - var(--iwiki-header-h));
  border-left: 1px solid var(--iwiki-border-subtle);
  background: var(--iwiki-bg);
}
.space-view__inner {
  max-width: 40rem;
  margin: 0 auto;
  padding: 2.5rem 1.5rem 3rem;
}
.space-view__header {
  margin-bottom: 2rem;
}
.space-view__eyebrow {
  margin: 0 0 0.4rem;
  font-size: 0.7rem;
  font-weight: 650;
  letter-spacing: 0.06em;
  text-transform: uppercase;
  color: var(--iwiki-muted-fg);
}
.space-view__title-row {
  display: flex;
  align-items: center;
  gap: 0.5rem;
  margin-bottom: 0.5rem;
}
.space-view__title {
  font-size: 1.5rem;
  font-weight: 700;
  margin: 0;
  letter-spacing: -0.02em;
  color: var(--iwiki-fg);
}
.space-view__desc {
  color: var(--iwiki-muted-fg);
  font-size: 0.875rem;
  margin: 0 0 0.85rem;
  line-height: 1.6;
}
.space-view__actions {
  display: flex;
  gap: 0.5rem;
}
.space-view__section {
  margin-bottom: 1.75rem;
}
.space-view__section-title {
  margin: 0 0 0.65rem;
  font-size: 0.75rem;
  font-weight: 650;
  color: var(--iwiki-muted-fg);
  letter-spacing: 0.02em;
}
.space-view__section-head {
  display: flex;
  align-items: baseline;
  gap: 0.5rem;
}
.space-view__section-head .space-view__section-title { margin-bottom: 0.65rem; }
.space-view__section-count {
  font-size: 0.6875rem;
  color: var(--iwiki-muted-fg);
}
.space-view__pager {
  display: flex;
  justify-content: flex-end;
  margin-top: 0.75rem;
}
.space-view__more {
  margin-top: 0.75rem;
  padding: 0.4375rem 0.75rem;
  border: 1px solid var(--iwiki-border-subtle);
  border-radius: var(--iwiki-radius);
  background: transparent;
  font: inherit;
  font-size: 0.8125rem;
  color: var(--iwiki-fg-secondary);
  cursor: pointer;
}
.space-view__more:hover:not(:disabled) { background: var(--iwiki-muted); }
.space-view__more:disabled { opacity: 0.6; cursor: default; }
.space-view__list {
  list-style: none;
  margin: 0;
  padding: 0;
  display: flex;
  flex-direction: column;
  gap: 0.35rem;
}
.space-view__item {
  width: 100%;
  display: flex;
  align-items: center;
  gap: 0.65rem;
  padding: 0.7rem 0.85rem;
  border: 1px solid var(--iwiki-border-subtle);
  border-radius: 10px;
  background: #fff;
  text-align: left;
  cursor: pointer;
  color: inherit;
}
.space-view__item:hover {
  border-color: var(--iwiki-primary-border);
  background: var(--iwiki-primary-soft);
}
.space-view__space-card {
  display: flex;
  align-items: stretch;
  gap: 0.75rem;
  padding: 0.8rem 0.85rem;
  border: 1px solid var(--iwiki-border-subtle);
  border-radius: 12px;
  background: #fff;
  transition: border-color var(--iwiki-duration) var(--iwiki-ease),
              box-shadow var(--iwiki-duration) var(--iwiki-ease),
              transform var(--iwiki-duration) var(--iwiki-ease);
}
.space-view__space-card:hover {
  border-color: var(--iwiki-primary-border);
  box-shadow: 0 8px 24px rgba(15, 23, 42, 0.06);
  transform: translateY(-1px);
}
.space-view__space-main {
  min-width: 0;
  flex: 1;
  display: flex;
  align-items: center;
  gap: 0.75rem;
  padding: 0;
  border: 0;
  background: transparent;
  color: inherit;
  text-align: left;
  cursor: pointer;
}
.space-view__space-copy {
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 0.2rem;
}
.space-view__space-desc {
  overflow: hidden;
  color: var(--iwiki-muted-fg);
  font-size: 0.75rem;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.space-view__focus-button {
  align-self: center;
  flex-shrink: 0;
  display: inline-flex;
  align-items: center;
  gap: 0.35rem;
  padding: 0.45rem 0.7rem;
  border: 1px solid var(--iwiki-primary-border);
  border-radius: 8px;
  background: var(--iwiki-primary-soft);
  color: var(--iwiki-primary);
  font: inherit;
  font-size: 0.75rem;
  font-weight: 650;
  cursor: pointer;
  transition: background var(--iwiki-duration) var(--iwiki-ease),
              color var(--iwiki-duration) var(--iwiki-ease);
}
.space-view__focus-button:hover {
  background: var(--iwiki-primary);
  color: #fff;
}
.space-view__item-icon {
  flex-shrink: 0;
  color: var(--iwiki-muted-fg);
}
.space-view__item-label {
  flex: 1;
  min-width: 0;
  font-size: 0.9rem;
  font-weight: 560;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.space-view__item-arrow {
  color: var(--iwiki-muted-fg);
}
.space-view__more,
.space-view__more-wrap {
  margin: 0.5rem 0 1rem;
  font-size: 0.75rem;
  color: var(--iwiki-muted-fg);
}
.space-view__more-btn {
  border: 0;
  background: transparent;
  color: var(--iwiki-primary);
  font-size: 0.8125rem;
  font-weight: 650;
  cursor: pointer;
  padding: 0;
}
.space-view__empty {
  padding: 2rem 0;
  text-align: center;
  color: var(--iwiki-muted-fg);
}
.space-view--missing {
  display: grid;
  place-items: center;
  color: var(--iwiki-muted-fg);
}
@media (max-width: 520px) {
  .space-view__space-card {
    align-items: center;
  }
  .space-view__space-desc {
    display: none;
  }
  .space-view__focus-button {
    padding-inline: 0.55rem;
  }
}
</style>
