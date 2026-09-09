<script setup lang="ts">
import { computed, ref } from 'vue';
import { useRouter } from 'vue-router';
import { useWikiStore } from '@/stores/wiki';
import { useWikiUiStore } from '@/stores/wiki-ui';
import AiChatPanel from '@/components/AiChatPanel.vue';
import { useSpacesHome } from '@/composables/wiki/useSpacesHome';
import { useCreateSpace } from '@/composables/wiki/useCreateSpace';
import { useStartNewDocument } from '@/composables/wiki/useStartNewDocument';

type TabKey = 'recent' | 'owned' | 'shared';

const ui = useWikiUiStore();
const router = useRouter();
const { wiki, recentRead, formatReadTime, openPage } = useSpacesHome();
const { showModal: showCreate, name: newName, openModal, closeModal, submit: createSpace } =
  useCreateSpace();
const { startNewDocument, starting } = useStartNewDocument();

const tab = ref<TabKey>('recent');
const RECENT_PAGE_SIZE = 8;
const recentPage = ref(1);

const tabs: { key: TabKey; label: string }[] = [
  { key: 'recent', label: '最近访问' },
  { key: 'owned', label: '归我所有' },
  { key: 'shared', label: '与我共享' },
];

/** 归我所有：我是创建者的可见文档 */
const ownedDocs = computed(() =>
  wiki
    .getAccessiblePages()
    .filter((p) => p.editorId === wiki.currentUser.id)
    .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
);

/** 与我共享：非我创建、但当前可见的文档 */
const sharedDocs = computed(() =>
  wiki
    .getAccessiblePages()
    .filter((p) => p.editorId !== wiki.currentUser.id)
    .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
);

interface DocRow {
  key: string;
  pageId: string;
  spaceId: string;
  title: string;
  location: string;
  editor: string;
  updatedAt: string;
  readAt?: string;
  viewCount: number;
}

function locationOf(spaceId: string) {
  const space = wiki.getSpace(spaceId);
  if (!space) return '—';
  if (space.isPersonal) return '我的文档';
  let cur = space;
  let guard = 0;
  while (cur.parentId && guard++ < 50) {
    const parent = wiki.getSpace(cur.parentId);
    if (!parent) break;
    cur = parent;
  }
  return cur.name;
}

const rows = computed<DocRow[]>(() => {
  if (tab.value === 'recent') {
    return recentRead.value
      .filter((r) => r.page && r.space)
      .map((r) => ({
        key: r.record.pageId,
        pageId: r.record.pageId,
        spaceId: r.page!.spaceId,
        title: r.page!.title,
        location: locationOf(r.page!.spaceId),
        editor: r.page!.editor,
        updatedAt: r.page!.updatedAt,
        readAt: r.record.readAt,
        viewCount: r.page!.viewCount,
      }));
  }
  const list = tab.value === 'owned' ? ownedDocs.value : sharedDocs.value;
  return list.map((p) => ({
    key: p.id,
    pageId: p.id,
    spaceId: p.spaceId,
    title: p.title,
    location: locationOf(p.spaceId),
    editor: p.editor,
    updatedAt: p.updatedAt,
    viewCount: p.viewCount,
  }));
});

const pagedRows = computed(() =>
  tab.value === 'recent'
    ? rows.value.slice((recentPage.value - 1) * RECENT_PAGE_SIZE, recentPage.value * RECENT_PAGE_SIZE)
    : rows.value
);

const showPager = computed(() => tab.value === 'recent' && rows.value.length > RECENT_PAGE_SIZE);

function switchTab(key: TabKey) {
  tab.value = key;
  recentPage.value = 1;
}

function openRow(row: DocRow) {
  openPage(row.spaceId, row.pageId);
}

async function newDocument() {
  const personal = wiki.getPersonalSpace();
  await startNewDocument(personal?.id, null, 'rich');
}
</script>

<template>
  <div class="home iwiki-animate-in">
    <div class="home__inner">
      <header class="home__head">
        <div>
          <p class="iwiki-eyebrow">知识库</p>
          <h1 class="iwiki-page-title">你好，{{ wiki.currentUser.name }}</h1>
        </div>
      </header>

      <!-- 快捷入口：新建 / 上传 / 模板库 -->
      <section class="home__quick">
        <button type="button" class="quick-card quick-card--primary" :disabled="starting" @click="newDocument">
          <span class="quick-card__icon" aria-hidden="true">
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round">
              <path d="M12 5v14M5 12h14" />
            </svg>
          </span>
          <span class="quick-card__copy">
            <span class="quick-card__title">新建</span>
            <span class="quick-card__desc">新建文档开始协作</span>
          </span>
        </button>

        <button type="button" class="quick-card" @click="router.push({ name: 'my-documents' })">
          <span class="quick-card__icon" aria-hidden="true">
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">
              <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" /><path d="M17 8l-5-5-5 5" /><path d="M12 3v12" />
            </svg>
          </span>
          <span class="quick-card__copy">
            <span class="quick-card__title">我的文档</span>
            <span class="quick-card__desc">管理个人空间内容</span>
          </span>
        </button>

        <!-- 多根空间：所有用户都可创建自己的私密知识库；管理员额外可建共享知识库 -->
        <button type="button" class="quick-card" @click="openModal">
          <span class="quick-card__icon" aria-hidden="true">
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">
              <path d="M22 19a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5l2 3h9a2 2 0 0 1 2 2z" />
            </svg>
          </span>
          <span class="quick-card__copy">
            <span class="quick-card__title">{{ wiki.isPlatformAdmin ? '新建知识库' : '新建我的知识库' }}</span>
            <span class="quick-card__desc">{{ wiki.isPlatformAdmin ? '为团队创建一个根空间' : '创建私有的个人知识库' }}</span>
          </span>
        </button>
      </section>

      <!-- AI 助手：整页唯一入口（提示词由面板自身提供，这里不再重复一份） -->
      <section v-if="!ui.aiFloating" class="home__ai iwiki-surface">
        <AiChatPanel size="hero" />
      </section>

      <!-- 文档列表：只列元数据，不展示正文 -->
      <section class="home__list iwiki-surface">
        <header class="home__list-head">
          <nav class="home__tabs" aria-label="文档分类">
            <button
              v-for="t in tabs"
              :key="t.key"
              type="button"
              class="home__tab"
              :class="{ 'home__tab--active': tab === t.key }"
              @click="switchTab(t.key)"
            >
              {{ t.label }}
            </button>
          </nav>
          <span class="home__list-count">{{ rows.length }} 篇</span>
        </header>

        <div class="home__table-head" aria-hidden="true">
          <span>标题</span>
          <span>位置</span>
          <span>所有者</span>
          <span>{{ tab === 'recent' ? '最近访问' : '更新时间' }}</span>
        </div>

        <ul v-if="pagedRows.length" class="home__rows">
          <li
            v-for="row in pagedRows"
            :key="row.key"
            class="home__row"
            @click="openRow(row)"
          >
            <span class="home__cell home__cell--title">
              <span class="home__doc-icon" aria-hidden="true">
                <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5">
                  <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" />
                  <path d="M14 2v6h6" />
                </svg>
              </span>
              <span class="home__title-text">{{ row.title }}</span>
            </span>
            <span class="home__cell home__cell--loc">{{ row.location }}</span>
            <span class="home__cell home__cell--editor">{{ row.editor }}</span>
            <span class="home__cell home__cell--time">
              {{ row.readAt ? formatReadTime(row.readAt) : row.updatedAt }}
            </span>
          </li>
        </ul>

        <p v-else class="home__empty">
          {{ tab === 'recent' ? '还没有访问记录，从左侧知识库进入后即可看到' : '暂无文档' }}
        </p>

        <div v-if="showPager" class="home__pager">
          <SlPagination
            :page="recentPage"
            :page-size="RECENT_PAGE_SIZE"
            :total="rows.length"
            @update:page="(p: number) => (recentPage = p)"
          />
        </div>
      </section>
    </div>

    <SlModal v-model="showCreate" :title="wiki.isPlatformAdmin ? '新建知识库' : '新建我的知识库'" width="440px">
      <p v-if="!wiki.isPlatformAdmin" class="home__create-hint">
        个人知识库默认仅自己可见，可在创建后添加协作者。
      </p>
      <SlInput v-model="newName" label="知识库名称" placeholder="例如：研发知识库" />
      <template #footer>
        <SlButton variant="secondary" @click="closeModal">取消</SlButton>
        <SlButton @click="createSpace">创建</SlButton>
      </template>
    </SlModal>
  </div>
</template>

<style scoped>
.home {
  flex: 1;
  min-height: calc(100vh - var(--iwiki-header-h));
  background: var(--iwiki-card);
}
.home__inner {
  max-width: 60rem;
  margin: 0 auto;
  padding: 2rem 2rem 3rem;
  display: flex;
  flex-direction: column;
  gap: 1.75rem;
}
.home__head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 1rem;
}

/* 快捷入口 */
.home__quick {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 0.75rem;
}
.quick-card {
  display: flex;
  align-items: center;
  gap: 0.75rem;
  padding: 0.875rem 1rem;
  border: 1px solid var(--iwiki-border-subtle);
  border-radius: var(--iwiki-radius-lg);
  background: var(--iwiki-card);
  font-family: inherit;
  text-align: left;
  cursor: pointer;
  transition: border-color var(--iwiki-duration) var(--iwiki-ease),
              background var(--iwiki-duration) var(--iwiki-ease);
}
.quick-card:hover:not(:disabled) {
  border-color: var(--iwiki-primary-border);
  background: var(--iwiki-primary-soft);
}
.quick-card:disabled { opacity: 0.6; cursor: default; }
.quick-card__icon {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 2.25rem;
  height: 2.25rem;
  flex-shrink: 0;
  border-radius: var(--iwiki-radius);
  background: var(--iwiki-primary-soft);
  color: var(--iwiki-primary);
}
.quick-card__copy { min-width: 0; display: flex; flex-direction: column; gap: 0.1rem; }
.quick-card__title {
  font-size: 0.875rem;
  font-weight: 600;
  color: var(--iwiki-fg);
}
.quick-card__desc {
  font-size: 0.75rem;
  color: var(--iwiki-muted-fg);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

/* AI 助手 */
.home__ai {
  padding: 1.25rem 1.25rem 1rem;
  border-radius: var(--iwiki-radius-xl);
}
.home__create-hint {
  margin: 0 0 0.875rem;
  font-size: 0.8125rem;
  line-height: 1.6;
  color: var(--iwiki-muted-fg);
}
.home__ai :deep(.ai-panel--inline-compact) {
  background: transparent;
  border: none;
  box-shadow: none;
}
.home__ai :deep(.ai-panel__compact) {
  border-color: var(--iwiki-border-subtle);
  background: var(--iwiki-muted);
}

/* 文档列表 */
.home__list { overflow: hidden; }
.home__list-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 1rem;
  padding: 0.625rem 1rem;
  border-bottom: 1px solid var(--iwiki-border-subtle);
}
.home__tabs { display: flex; align-items: center; gap: 0.25rem; }
.home__tab {
  padding: 0.3125rem 0.625rem;
  border: none;
  border-radius: var(--iwiki-radius);
  background: transparent;
  font-family: inherit;
  font-size: 0.8125rem;
  color: var(--iwiki-fg-secondary);
  cursor: pointer;
  transition: background var(--iwiki-duration) var(--iwiki-ease),
              color var(--iwiki-duration) var(--iwiki-ease);
}
.home__tab:hover { background: var(--iwiki-muted); color: var(--iwiki-fg); }
.home__tab--active { background: var(--iwiki-primary-soft); color: var(--iwiki-primary); font-weight: 600; }
.home__list-count { font-size: 0.75rem; color: var(--iwiki-muted-fg); }

.home__table-head {
  display: grid;
  grid-template-columns: minmax(0, 2.2fr) minmax(0, 1fr) 6rem 7rem;
  gap: 0.75rem;
  padding: 0.5rem 1rem;
  background: var(--iwiki-muted);
  border-bottom: 1px solid var(--iwiki-border-subtle);
  font-size: 0.75rem;
  color: var(--iwiki-muted-fg);
}
.home__rows { list-style: none; margin: 0; padding: 0; }
.home__row {
  display: grid;
  grid-template-columns: minmax(0, 2.2fr) minmax(0, 1fr) 6rem 7rem;
  gap: 0.75rem;
  align-items: center;
  padding: 0.6875rem 1rem;
  border-bottom: 1px solid var(--iwiki-border-subtle);
  cursor: pointer;
  transition: background var(--iwiki-duration) var(--iwiki-ease);
}
.home__row:last-child { border-bottom: none; }
.home__row:hover { background: var(--iwiki-muted-hover); }
.home__cell {
  min-width: 0;
  font-size: 0.8125rem;
  color: var(--iwiki-fg-secondary);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.home__cell--title { display: flex; align-items: center; gap: 0.5rem; }
.home__doc-icon { display: flex; flex-shrink: 0; color: var(--iwiki-primary); }
.home__title-text {
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font-weight: 500;
  color: var(--iwiki-fg);
}
.home__cell--time { color: var(--iwiki-muted-fg); font-size: 0.75rem; }
.home__empty {
  margin: 0;
  padding: 2rem 1rem;
  text-align: center;
  font-size: 0.8125rem;
  color: var(--iwiki-muted-fg);
}
.home__pager {
  display: flex;
  justify-content: flex-end;
  padding: 0.75rem 1rem;
  border-top: 1px solid var(--iwiki-border-subtle);
}

@media (max-width: 900px) {
  .home__quick { grid-template-columns: 1fr; }
  .home__table-head { display: none; }
  .home__row { grid-template-columns: 1fr; gap: 0.25rem; }
  .home__cell--loc,
  .home__cell--editor { display: none; }
}
@media (max-width: 560px) {
  .home__inner { padding: 1.25rem 1rem 2rem; gap: 1.25rem; }
}
</style>
