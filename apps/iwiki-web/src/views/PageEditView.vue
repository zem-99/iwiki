<script setup lang="ts">
import { ref } from 'vue';
import UserMultiSelect from '@/components/UserMultiSelect.vue';
import { usePageEditor } from '@/composables/wiki/usePageEditor';
import { api } from '@/services/api';

const {
  wiki,
  page,
  space,
  canEdit,
  isNew,
  title,
  content,
  visibility,
  editorMembers,
  viewerMembers,
  creatorId,
  draftSavedAt,
  published,
  hasDraft,
  activeTemplateId,
  markdownTemplates,
  visibilityOptions,
  formatDraftTime,
  applyTemplate,
  saveDraftNow,
  publish,
  publishAndBack,
  goBack,
  goToReader,
} = usePageEditor();

const showPermModal = ref(false);

async function uploadImage(file: File) {
  return api.uploadImage(file);
}
</script>

<template>
  <div v-if="page && canEdit" class="doc-edit iwiki-animate-in">
    <header class="doc-edit__top">
      <div class="doc-edit__top-left">
        <button type="button" class="doc-edit__back" @click="goBack">← 返回</button>
        <span v-if="space" class="doc-edit__space">{{ space.name }}</span>
        <span v-if="published" class="doc-edit__tag doc-edit__tag--ok">已发布</span>
        <span v-else-if="hasDraft" class="doc-edit__tag">暂存 {{ formatDraftTime(draftSavedAt) }}</span>
        <span v-else-if="isNew" class="doc-edit__tag doc-edit__tag--new">新建</span>
      </div>
      <div class="doc-edit__actions">
        <SlButton variant="secondary" size="sm" @click="showPermModal = true">
          权限 · {{ wiki.visibilityLabel(visibility) }}
        </SlButton>
        <SlButton variant="secondary" size="sm" @click="saveDraftNow">暂存</SlButton>
        <SlButton size="sm" @click="publish">发布</SlButton>
        <SlButton size="sm" @click="publishAndBack">发布并查看</SlButton>
      </div>
    </header>

    <div class="doc-edit__paper">
      <div class="doc-edit__paper-head">
        <input
          v-model="title"
          class="doc-edit__title"
          placeholder="无标题文档"
          autofocus
        />

        <section v-if="isNew" class="doc-edit__templates">
          <p class="doc-edit__templates-label">从模板开始（可选）</p>
          <div class="doc-edit__templates-list">
            <button
              v-for="tpl in markdownTemplates"
              :key="tpl.id"
              type="button"
              class="doc-edit__template"
              :class="{ 'doc-edit__template--active': activeTemplateId === tpl.id }"
              @click="applyTemplate(tpl.id)"
            >
              {{ tpl.label }}
            </button>
          </div>
        </section>
      </div>

      <div class="doc-edit__editor">
        <SlMarkdownEditor
          v-model="content"
          :upload-image="uploadImage"
          placeholder="从这里开始写… 回车后本行自动渲染，再点该行可继续改"
        />
      </div>
    </div>

    <SlModal v-model="showPermModal" title="文档权限" width="480px">
      <div class="doc-edit__perm-body">
        <div class="doc-edit__perm-group">
          <h3 class="doc-edit__perm-label">可见性</h3>
          <div class="doc-edit__perm-row">
            <label v-for="opt in visibilityOptions" :key="opt" class="doc-edit__radio">
              <input v-model="visibility" type="radio" :value="opt" />
              {{ wiki.visibilityLabel(opt) }}
            </label>
          </div>
          <UserMultiSelect
            v-if="visibility !== 'public'"
            v-model="viewerMembers"
            label="可查看成员"
            placeholder="搜索用户名，添加可查看的成员…"
          />
        </div>
        <div class="doc-edit__perm-group">
          <h3 class="doc-edit__perm-label">可编辑成员</h3>
          <p class="doc-edit__perm-hint">当前 {{ editorMembers.length }} 人可编辑</p>
          <UserMultiSelect
            v-model="editorMembers"
            :locked-ids="[creatorId]"
            placeholder="搜索用户名，添加可编辑的成员…"
          />
        </div>
      </div>
      <template #footer>
        <SlButton size="sm" @click="showPermModal = false">完成</SlButton>
      </template>
    </SlModal>
  </div>
  <div v-else-if="page" class="doc-edit__denied">
    <SlEmpty title="无权编辑此文档">
      <SlButton @click="goToReader">返回阅读</SlButton>
    </SlEmpty>
  </div>
</template>

<style scoped>
.doc-edit {
  display: flex;
  flex-direction: column;
  min-height: calc(100vh - var(--iwiki-header-h));
  height: calc(100vh - var(--iwiki-header-h));
  border-left: 1px solid var(--iwiki-border-subtle);
  background: #fff;
}
.doc-edit__top {
  position: sticky;
  top: 0;
  z-index: 20;
  flex-shrink: 0;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.75rem;
  flex-wrap: wrap;
  padding: 0.55rem 1.25rem;
  background: #fff;
  border-bottom: 1px solid var(--iwiki-border-subtle);
}
.doc-edit__top-left {
  display: flex;
  align-items: center;
  gap: 0.5rem;
  min-width: 0;
  flex-wrap: wrap;
}
.doc-edit__back {
  border: none;
  background: none;
  font: inherit;
  font-size: 0.875rem;
  color: var(--iwiki-muted-fg);
  cursor: pointer;
}
.doc-edit__back:hover {
  color: var(--iwiki-primary);
}
.doc-edit__space {
  font-size: 0.75rem;
  color: var(--iwiki-muted-fg);
  padding: 0.15rem 0.45rem;
  background: var(--iwiki-muted);
  border-radius: 999px;
}
.doc-edit__tag {
  font-size: 0.7rem;
  color: #2563eb;
  background: #eff6ff;
  padding: 0.15rem 0.45rem;
  border-radius: 999px;
}
.doc-edit__tag--ok {
  color: #059669;
  background: #ecfdf5;
}
.doc-edit__tag--new {
  color: var(--iwiki-primary);
  background: var(--iwiki-primary-soft);
}
.doc-edit__actions {
  display: flex;
  gap: 0.4rem;
  flex-wrap: wrap;
  align-items: center;
}
.doc-edit__perm-body {
  display: flex;
  flex-direction: column;
  gap: 1.25rem;
}
.doc-edit__perm-label {
  margin: 0 0 0.5rem;
  font-size: 0.8125rem;
  font-weight: 600;
}
.doc-edit__perm-hint {
  margin: -0.25rem 0 0.55rem;
  font-size: 0.75rem;
  color: #64748b;
}
.doc-edit__perm-row {
  display: flex;
  flex-wrap: wrap;
  gap: 0.75rem;
  margin-bottom: 0.75rem;
}
.doc-edit__radio {
  display: flex;
  align-items: center;
  gap: 0.35rem;
  font-size: 0.8125rem;
  color: #475569;
}
.doc-edit__paper {
  flex: 1;
  min-height: 0;
  display: flex;
  flex-direction: column;
  width: 100%;
  overflow: auto;
  background: #fff;
}
.doc-edit__paper-head {
  flex-shrink: 0;
  padding: 1.5rem 1.5rem 0.35rem;
}
.doc-edit__title {
  width: 100%;
  border: none;
  outline: none;
  font-family: inherit;
  font-size: 1.85rem;
  font-weight: 700;
  letter-spacing: -0.03em;
  line-height: 1.25;
  margin: 0 0 0.65rem;
  padding: 0;
  background: transparent;
  color: var(--iwiki-fg);
}
.doc-edit__title::placeholder {
  color: #94a3b8;
}
.doc-edit__templates {
  margin-bottom: 0.5rem;
}
.doc-edit__templates-label {
  margin: 0 0 0.45rem;
  font-size: 0.75rem;
  color: var(--iwiki-muted-fg);
}
.doc-edit__templates-list {
  display: flex;
  flex-wrap: wrap;
  gap: 0.4rem;
}
.doc-edit__template {
  border: 1px solid var(--iwiki-border-subtle);
  background: #fff;
  border-radius: 999px;
  padding: 0.3rem 0.7rem;
  font: inherit;
  font-size: 0.75rem;
  cursor: pointer;
  color: #475569;
}
.doc-edit__template--active,
.doc-edit__template:hover {
  border-color: #93c5fd;
  background: #eff6ff;
  color: #1d4ed8;
}
.doc-edit__editor {
  flex: 1;
  min-height: min(70vh, 40rem);
  display: flex;
  flex-direction: column;
  padding: 0 0 4rem;
}
.doc-edit__denied {
  padding: 4rem 1.5rem;
}
</style>
