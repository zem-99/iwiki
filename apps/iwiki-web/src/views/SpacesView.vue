<script setup lang="ts">
import { computed, ref } from 'vue';
import { useRouter } from 'vue-router';
import { useWikiUiStore } from '@/stores/wiki-ui';
import AiChatPanel from '@/components/AiChatPanel.vue';
import SpacesHomeDiscovery from '@/components/SpacesHomeDiscovery.vue';
import { useSpacesHome } from '@/composables/wiki/useSpacesHome';
import { useCreateSpace } from '@/composables/wiki/useCreateSpace';

const PROMPTS = [
  'OAuth 登录流程是怎么配置的？',
  '部署指南里有哪些环境变量？',
  'Markdown 支持哪些扩展语法？',
  '如何申请无权限文档的访问？',
] as const;

const ui = useWikiUiStore();
const router = useRouter();
const { wiki, recentRead, formatReadTime, openPage } = useSpacesHome();
const {
  showModal: showCreate,
  name: newName,
  openModal,
  closeModal,
  submit: createSpace,
} = useCreateSpace();

const spaces = computed(() =>
  wiki.getRootSharedSpaces().map((s) => ({
    ...s,
    pageCount: wiki.countViewablePagesBySpaceRecursive(s.id),
  }))
);

/** 工作空间分页：默认只展示一页，避免首页被大量空间撑爆 */
const spacePage = ref(1);
const SPACE_PAGE_SIZE = 6;
const pagedSpaces = computed(() =>
  spaces.value.slice((spacePage.value - 1) * SPACE_PAGE_SIZE, spacePage.value * SPACE_PAGE_SIZE)
);

const showPrompts = computed(() => !ui.aiInlineFocused);

function openSpace(spaceId: string) {
  router.push({ name: 'space', params: { spaceId } });
}

function suggestPrompt(text: string) {
  ui.suggestAiPrompt(text);
}
</script>

<template>
  <div class="spaces-page iwiki-animate-in">
    <div class="spaces-page__inner">
      <header class="spaces-page__head">
        <div class="spaces-page__welcome">
          <h1 class="spaces-page__title">你好，{{ wiki.currentUser.name }}</h1>
          <p class="spaces-page__subtitle">检索知识库，或从下方继续阅读</p>
        </div>
        <SlButton v-if="wiki.isPlatformAdmin" variant="secondary" size="sm" @click="openModal">新建空间</SlButton>
      </header>

      <section v-if="!ui.aiFloating" class="spaces-page__ai iwiki-surface">
        <AiChatPanel size="hero" />
        <div v-if="showPrompts" class="spaces-page__prompts">
          <button
            v-for="q in PROMPTS"
            :key="q"
            type="button"
            class="spaces-page__prompt"
            @click="suggestPrompt(q)"
          >
            {{ q }}
          </button>
        </div>
      </section>

      <section class="spaces-page__recent">
        <h2 class="iwiki-section-label">最近阅读</h2>
        <div v-if="recentRead.length" class="spaces-page__doc-list iwiki-surface">
          <div class="spaces-page__doc-head" aria-hidden="true">
            <span class="spaces-page__doc-head-title">文档</span>
            <span class="spaces-page__doc-head-space">空间</span>
            <span class="spaces-page__doc-head-editor">编辑者</span>
            <span class="spaces-page__doc-head-vis">可见性</span>
            <span class="spaces-page__doc-head-stat">阅读</span>
            <span class="spaces-page__doc-head-time">最近打开</span>
          </div>
          <ul class="spaces-page__doc-rows">
            <li
              v-for="{ page, space, record, excerpt } in recentRead"
              :key="record.pageId"
              class="spaces-page__doc-row"
              @click="openPage(page!.spaceId, page!.id)"
            >
              <div class="spaces-page__doc-main">
                <span class="spaces-page__doc-title">{{ page!.title }}</span>
                <span v-if="excerpt" class="spaces-page__doc-excerpt">{{ excerpt }}</span>
                <div class="spaces-page__doc-mobile-meta">
                  <span>{{ space!.name }}</span>
                  <span> · {{ formatReadTime(record.readAt) }}</span>
                </div>
              </div>
              <span class="spaces-page__doc-cell spaces-page__doc-cell--space">{{ space!.name }}</span>
              <span class="spaces-page__doc-cell spaces-page__doc-cell--editor">{{ page!.editor }}</span>
              <span class="spaces-page__doc-cell spaces-page__doc-cell--vis">
                <SlTag>{{ wiki.visibilityLabel(page!.visibility) }}</SlTag>
              </span>
              <span class="spaces-page__doc-cell spaces-page__doc-cell--stat">{{ page!.viewCount }} 次</span>
              <span class="spaces-page__doc-cell spaces-page__doc-cell--time">{{ formatReadTime(record.readAt) }}</span>
            </li>
          </ul>
        </div>
        <p v-else class="spaces-page__empty">从左侧目录打开文档后，记录会显示在这里</p>
      </section>

      <section v-if="spaces.length" class="spaces-page__workspaces">
        <h2 class="iwiki-section-label">工作空间</h2>
        <div class="spaces-page__doc-list iwiki-surface">
          <div class="spaces-page__doc-head spaces-page__doc-head--space" aria-hidden="true">
            <span class="spaces-page__doc-head-title">空间</span>
            <span class="spaces-page__doc-head-stat">文档数</span>
            <span class="spaces-page__doc-head-vis">可见性</span>
            <span class="spaces-page__doc-head-time">更新</span>
          </div>
          <ul class="spaces-page__doc-rows">
            <li
              v-for="s in pagedSpaces"
              :key="s.id"
              class="spaces-page__doc-row spaces-page__doc-row--space"
              @click="openSpace(s.id)"
            >
              <div class="spaces-page__doc-main">
                <span class="spaces-page__doc-title">{{ s.name }}</span>
                <span v-if="s.description" class="spaces-page__doc-excerpt">{{ s.description }}</span>
              </div>
              <span class="spaces-page__doc-cell spaces-page__doc-cell--stat">{{ s.pageCount }} 篇</span>
              <span class="spaces-page__doc-cell spaces-page__doc-cell--vis">
                <SlTag>{{ wiki.visibilityLabel(s.visibility) }}</SlTag>
              </span>
              <span class="spaces-page__doc-cell spaces-page__doc-cell--time">{{ s.updatedAt }}</span>
            </li>
          </ul>
        </div>
        <div v-if="spaces.length > SPACE_PAGE_SIZE" class="spaces-page__pager">
          <SlPagination
            :page="spacePage"
            :page-size="SPACE_PAGE_SIZE"
            :total="spaces.length"
            @update:page="(p: number) => (spacePage = p)"
          />
        </div>
      </section>

      <SpacesHomeDiscovery v-if="!ui.aiFloating" />
    </div>

    <SlModal v-model="showCreate" title="新建 Wiki 空间" width="440px">
      <SlInput v-model="newName" label="空间名称" placeholder="2024 软工实训" />
      <template #footer>
        <SlButton variant="secondary" @click="closeModal">取消</SlButton>
        <SlButton @click="createSpace">创建</SlButton>
      </template>
    </SlModal>
  </div>
</template>

<style scoped>
.spaces-page {
  flex: 1;
  min-height: calc(100vh - var(--iwiki-header-h));
  background: var(--iwiki-card);
}
.spaces-page__inner {
  max-width: 64rem;
  margin: 0 auto;
  padding: 2rem 2rem 3rem;
  display: flex;
  flex-direction: column;
  gap: 2rem;
}
.spaces-page__head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 1rem;
}
.spaces-page__title {
  margin: 0 0 0.25rem;
  font-size: 1.5rem;
  font-weight: 600;
  letter-spacing: -0.015em;
  color: var(--iwiki-fg);
}
.spaces-page__subtitle {
  margin: 0;
  font-size: 0.875rem;
  color: var(--iwiki-muted-fg);
}
.spaces-page__ai {
  padding: 1.25rem 1.25rem 1rem;
  border: 1px solid var(--iwiki-border-subtle);
  border-radius: var(--iwiki-radius-xl);
}
.spaces-page__ai :deep(.ai-panel--inline-compact) {
  background: transparent;
  border: none;
  box-shadow: none;
}
.spaces-page__ai :deep(.ai-panel__compact) {
  border-color: var(--iwiki-border-subtle);
  background: var(--iwiki-muted);
}
.spaces-page__prompts {
  display: flex;
  flex-wrap: wrap;
  gap: 0.5rem;
  margin-top: 0.875rem;
  padding-top: 0.875rem;
  border-top: 1px solid var(--iwiki-border-subtle);
}
.spaces-page__prompt {
  padding: 0.3125rem 0.6875rem;
  border: 1px solid var(--iwiki-border-subtle);
  border-radius: 999px;
  background: transparent;
  font-family: inherit;
  font-size: 0.75rem;
  color: var(--iwiki-fg-secondary);
  cursor: pointer;
  transition: background var(--iwiki-duration) var(--iwiki-ease),
              border-color var(--iwiki-duration) var(--iwiki-ease),
              color var(--iwiki-duration) var(--iwiki-ease);
}
.spaces-page__prompt:hover {
  background: var(--iwiki-primary-soft);
  border-color: var(--iwiki-primary-border);
  color: var(--iwiki-primary);
}
.spaces-page__recent .iwiki-section-label,
.spaces-page__workspaces .iwiki-section-label {
  margin: 0 0 0.75rem;
}

/* 文档列表 */
.spaces-page__doc-list {
  overflow: hidden;
  border: 1px solid var(--iwiki-border-subtle);
  border-radius: var(--iwiki-radius-lg);
}
.spaces-page__doc-head {
  display: grid;
  grid-template-columns: minmax(0, 1.6fr) 7rem 5.5rem 4.5rem 3.5rem 5.5rem;
  gap: 0.5rem;
  padding: 0.5rem 1rem;
  font-size: 0.75rem;
  font-weight: 500;
  letter-spacing: 0;
  color: var(--iwiki-muted-fg);
  background: var(--iwiki-muted);
  border-bottom: 1px solid var(--iwiki-border-subtle);
}
.spaces-page__doc-head--space {
  grid-template-columns: minmax(0, 1fr) 4rem 4.5rem 5rem;
}
.spaces-page__doc-rows {
  list-style: none;
  margin: 0;
  padding: 0;
}
.spaces-page__doc-row {
  display: grid;
  grid-template-columns: minmax(0, 1.6fr) 7rem 5.5rem 4.5rem 3.5rem 5.5rem;
  gap: 0.5rem;
  align-items: center;
  padding: 0.6875rem 1rem;
  border-bottom: 1px solid var(--iwiki-border-subtle);
  cursor: pointer;
  transition: background var(--iwiki-duration) var(--iwiki-ease);
}
.spaces-page__doc-row:last-child {
  border-bottom: none;
}
.spaces-page__doc-row:hover {
  background: var(--iwiki-muted-hover);
}
.spaces-page__doc-row--space {
  grid-template-columns: minmax(0, 1fr) 4rem 4.5rem 5rem;
}
.spaces-page__doc-main {
  min-width: 0;
}
.spaces-page__doc-title {
  display: block;
  font-size: 0.875rem;
  font-weight: 500;
  color: var(--iwiki-fg);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.spaces-page__doc-excerpt {
  display: block;
  margin-top: 0.2rem;
  font-size: 0.75rem;
  color: var(--iwiki-muted-fg);
  line-height: 1.45;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.spaces-page__doc-mobile-meta {
  display: none;
  margin-top: 0.25rem;
  font-size: 0.6875rem;
  color: var(--iwiki-muted-fg);
}
.spaces-page__doc-cell {
  font-size: 0.75rem;
  color: var(--iwiki-fg-secondary);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.spaces-page__doc-cell--time {
  color: var(--iwiki-muted-fg);
  font-size: 0.6875rem;
}
.spaces-page__doc-cell--stat {
  font-variant-numeric: tabular-nums;
}

@media (max-width: 900px) {
  .spaces-page__doc-head {
    display: none;
  }
  .spaces-page__doc-row,
  .spaces-page__doc-row--space {
    grid-template-columns: 1fr;
    gap: 0;
  }
  .spaces-page__doc-cell {
    display: none;
  }
  .spaces-page__doc-mobile-meta {
    display: block;
  }
}

.spaces-page__empty {
  margin: 0;
  padding: 1.5rem;
  text-align: center;
  font-size: 0.8125rem;
  color: var(--iwiki-muted-fg);
  background: var(--iwiki-muted);
  border-radius: var(--iwiki-radius-lg);
  border: 1px dashed var(--iwiki-border);
}
.spaces-page__pager {
  display: flex;
  justify-content: flex-end;
  margin-top: 0.75rem;
}
.spaces-page__modal-label {
  display: block;
  font-size: 0.8125rem;
  font-weight: 500;
  margin-bottom: 0.375rem;
  color: var(--iwiki-fg);
}
.spaces-page__modal-select {
  width: 100%;
  padding: 0.5rem 0.75rem;
  border: 1px solid var(--iwiki-border);
  border-radius: var(--iwiki-radius);
  font-family: inherit;
  font-size: 0.875rem;
  background: #fff;
  color: var(--iwiki-fg);
}

.spaces-page__modal-field { margin-top: 0.75rem; }

@media (max-width: 560px) {
  .spaces-page__inner {
    padding: 1.25rem 1rem 2rem;
    gap: 1.5rem;
  }
  .spaces-page__head {
    flex-wrap: wrap;
  }
  .spaces-page__ai {
    padding: 1rem;
  }
  /* 提示词与列表行加大触控区域 */
  .spaces-page__prompt {
    padding: 0.5rem 0.75rem;
  }
  .spaces-page__doc-row {
    padding: 0.875rem 1rem;
  }
}
</style>
