<script setup lang="ts">
import UserMultiSelect from '@/components/UserMultiSelect.vue';
import { usePageEditor } from '@/composables/wiki/usePageEditor';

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
</script>

<template>
  <div v-if="page && canEdit" class="edit-page iwiki-animate-in">
    <div class="edit-page__inner">
      <input
        v-model="title"
        class="edit-page__title"
        placeholder="文档标题"
        autofocus
      />

      <div class="edit-page__toolbar">
        <button type="button" class="edit-page__back" @click="goBack">← 返回</button>
        <span v-if="space" class="edit-page__space">{{ space.name }}</span>
        <div class="edit-page__status">
          <span v-if="published" class="edit-page__tag edit-page__tag--ok">已发布</span>
          <span v-else-if="hasDraft" class="edit-page__tag">暂存 {{ formatDraftTime(draftSavedAt) }}</span>
          <span v-else-if="isNew" class="edit-page__tag edit-page__tag--new">新建</span>
          <span v-else class="edit-page__tag edit-page__tag--muted">编辑中</span>
        </div>
        <div class="edit-page__actions">
          <SlButton variant="secondary" size="sm" @click="saveDraftNow">暂存</SlButton>
          <SlButton size="sm" @click="publish">发布</SlButton>
          <SlButton size="sm" @click="publishAndBack">发布并预览</SlButton>
        </div>
      </div>

      <section v-if="isNew" class="edit-page__templates iwiki-surface">
        <h2 class="edit-page__templates-label">Markdown 模板</h2>
        <p class="edit-page__templates-hint">选择预设结构，或直接在下方粘贴 Markdown 正文</p>
        <div class="edit-page__templates-list">
          <button
            v-for="tpl in markdownTemplates"
            :key="tpl.id"
            type="button"
            class="edit-page__template"
            :class="{ 'edit-page__template--active': activeTemplateId === tpl.id }"
            @click="applyTemplate(tpl.id)"
          >
            <span class="edit-page__template-name">{{ tpl.label }}</span>
            <span class="edit-page__template-desc">{{ tpl.description }}</span>
          </button>
        </div>
      </section>

      <div class="edit-page__editor">
        <SlMarkdownEditor
          v-model="content"
          placeholder="在此直接粘贴或编写 Markdown…&#10;&#10;支持标题、列表、表格、代码块、Mermaid 等语法。"
        />
      </div>

      <details class="edit-page__perm iwiki-surface" :open="isNew">
        <summary class="edit-page__perm-summary">
          权限设置 · {{ wiki.visibilityLabel(visibility) }} · {{ editorMembers.length }} 名可编辑成员
        </summary>
        <div class="edit-page__perm-body">
          <div class="edit-page__perm-group">
            <h3 class="edit-page__perm-label">可见性</h3>
            <div class="edit-page__perm-row">
              <label v-for="opt in visibilityOptions" :key="opt" class="edit-page__radio">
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
            <p v-if="visibility === 'restricted'" class="edit-page__hint">
              未授权用户访问时将看到申请权限入口
            </p>
          </div>
          <div class="edit-page__perm-group">
            <h3 class="edit-page__perm-label">可编辑成员</h3>
            <UserMultiSelect
              v-model="editorMembers"
              :locked-ids="[creatorId]"
              placeholder="搜索用户名，添加可编辑的成员…"
            />
            <p class="edit-page__hint">
              可编辑成员可直接修改本文档；其他用户可在文档页发起编辑申请，由创建者或管理员审批。
            </p>
          </div>
        </div>
      </details>
    </div>
  </div>
  <div v-else-if="page" class="edit-page__denied">
    <SlEmpty title="无权编辑此文档">
      <SlButton @click="goToReader">返回阅读</SlButton>
    </SlEmpty>
  </div>
</template>

<style scoped>
.edit-page__denied {
  padding: 4rem 1.5rem;
}
.edit-page {
  min-height: calc(100vh - var(--iwiki-header-h));
  border-left: 1px solid var(--iwiki-border-subtle);
}
.edit-page__inner {
  max-width: 56rem;
  margin: 0 auto;
  padding: 1.5rem 1.5rem 2.5rem;
}
.edit-page__title {
  width: 100%;
  border: none;
  outline: none;
  font-family: inherit;
  font-size: 2rem;
  font-weight: 700;
  letter-spacing: -0.03em;
  margin: 0 0 1rem;
  padding: 0;
  background: transparent;
  color: var(--iwiki-fg);
}
.edit-page__title::placeholder {
  color: var(--iwiki-muted-fg);
  opacity: 0.7;
}
.edit-page__toolbar {
  display: flex;
  align-items: center;
  gap: 0.75rem;
  margin-bottom: 1.25rem;
  flex-wrap: wrap;
  padding-bottom: 1rem;
  border-bottom: 1px solid var(--iwiki-border-subtle);
}
.edit-page__back {
  border: none;
  background: none;
  font-family: inherit;
  font-size: 0.875rem;
  color: var(--iwiki-muted-fg);
  cursor: pointer;
  transition: color var(--iwiki-duration) var(--iwiki-ease);
}
.edit-page__back:hover { color: var(--iwiki-primary); }
.edit-page__space {
  font-size: 0.75rem;
  color: var(--iwiki-muted-fg);
  padding: 0.2rem 0.5rem;
  background: var(--iwiki-muted);
  border-radius: var(--iwiki-radius);
}
.edit-page__status { flex: 1; min-width: 5rem; }
.edit-page__tag {
  font-size: 0.75rem;
  color: #2563eb;
  background: #eff6ff;
  padding: 0.25rem 0.5rem;
  border-radius: 999px;
}
.edit-page__tag--ok { color: #059669; background: #ecfdf5; }
.edit-page__tag--new { color: var(--iwiki-primary); background: var(--iwiki-primary-soft); }
.edit-page__tag--muted { color: var(--iwiki-muted-fg); background: var(--iwiki-muted); }
.edit-page__actions { display: flex; align-items: center; gap: 0.5rem; flex-wrap: wrap; }
.edit-page__templates {
  margin-bottom: 1rem;
  padding: 1rem 1.125rem;
}
.edit-page__templates-label {
  margin: 0 0 0.25rem;
  font-size: 0.8125rem;
  font-weight: 600;
  color: var(--iwiki-fg);
}
.edit-page__templates-hint {
  margin: 0 0 0.75rem;
  font-size: 0.75rem;
  color: var(--iwiki-muted-fg);
}
.edit-page__templates-list {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(7.5rem, 1fr));
  gap: 0.5rem;
}
.edit-page__template {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 0.125rem;
  padding: 0.625rem 0.75rem;
  border: 1px solid var(--iwiki-border-subtle);
  border-radius: var(--iwiki-radius);
  background: var(--iwiki-muted);
  font-family: inherit;
  text-align: left;
  cursor: pointer;
  transition: border-color var(--iwiki-duration) var(--iwiki-ease),
              background var(--iwiki-duration) var(--iwiki-ease);
}
.edit-page__template:hover {
  border-color: var(--iwiki-primary-border);
  background: var(--iwiki-primary-soft);
}
.edit-page__template--active {
  border-color: rgba(59, 130, 246, 0.45);
  background: var(--iwiki-primary-soft);
}
.edit-page__template-name {
  font-size: 0.8125rem;
  font-weight: 600;
  color: var(--iwiki-fg);
}
.edit-page__template-desc {
  font-size: 0.6875rem;
  color: var(--iwiki-muted-fg);
}
.edit-page__editor {
  margin-bottom: 1.25rem;
}
.edit-page__editor :deep(.sl-md-editor) {
  min-height: calc(100vh - var(--iwiki-header-h) - 14rem);
  border-radius: var(--iwiki-radius-lg);
  box-shadow: var(--iwiki-shadow-sm);
  border: 1px solid var(--iwiki-border-subtle);
}
.edit-page__editor :deep(.sl-md-editor__textarea) {
  font-size: 0.875rem;
  line-height: 1.65;
  min-height: 24rem;
}
.edit-page__perm {
  padding: 0;
  overflow: hidden;
}
.edit-page__perm-summary {
  padding: 0.875rem 1.125rem;
  font-size: 0.8125rem;
  font-weight: 600;
  color: var(--iwiki-fg-secondary);
  cursor: pointer;
  list-style: none;
  user-select: none;
}
.edit-page__perm-summary::-webkit-details-marker {
  display: none;
}
.edit-page__perm-body {
  padding: 0 1.125rem 1.125rem;
  border-top: 1px solid var(--iwiki-border-subtle);
  display: flex;
  flex-direction: column;
  gap: 1rem;
}
.edit-page__perm-group {
  padding-top: 0.875rem;
}
.edit-page__perm-group + .edit-page__perm-group {
  border-top: 1px dashed var(--iwiki-border-subtle);
}
.edit-page__perm-label {
  margin: 0 0 0.5rem;
  font-size: 0.75rem;
  font-weight: 600;
  color: var(--iwiki-muted-fg);
  text-transform: none;
}
.edit-page__perm-row {
  display: flex;
  flex-wrap: wrap;
  gap: 1rem 1.25rem;
  margin: 0.875rem 0;
}
.edit-page__radio {
  display: flex;
  align-items: center;
  gap: 0.375rem;
  font-size: 0.875rem;
  cursor: pointer;
  color: var(--iwiki-fg-secondary);
}
.edit-page__hint {
  font-size: 0.75rem;
  color: var(--iwiki-muted-fg);
  margin: 0.625rem 0 0;
  line-height: 1.5;
}
@media (max-width: 640px) {
  .edit-page__inner {
    padding: 1rem 1rem 2rem;
  }
  .edit-page__title {
    font-size: 1.5rem;
  }
  .edit-page__editor :deep(.sl-md-editor) {
    min-height: 20rem;
  }
  .edit-page__editor :deep(.sl-md-editor__textarea) {
    min-height: 16rem;
  }
}
</style>
