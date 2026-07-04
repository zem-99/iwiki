<script setup lang="ts">
defineProps<{ modelValue?: string; placeholder?: string }>();
defineEmits<{ 'update:modelValue': [v: string] }>();
</script>

<template>
  <div class="sl-md-editor">
    <div class="sl-md-editor__pane">
      <div class="sl-md-editor__label">编辑</div>
      <textarea
        class="sl-md-editor__textarea"
        :value="modelValue"
        :placeholder="placeholder || '# 标题\n\n在此输入 Markdown...'"
        @input="$emit('update:modelValue', ($event.target as HTMLTextAreaElement).value)"
      />
    </div>
    <div class="sl-md-editor__pane">
      <div class="sl-md-editor__label">预览</div>
      <div class="sl-md-editor__preview">
        <SlMarkdownView :content="modelValue" />
      </div>
    </div>
  </div>
</template>

<script lang="ts">
import SlMarkdownView from './SlMarkdownView.vue';
export default { components: { SlMarkdownView } };
</script>

<style scoped>
.sl-md-editor {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 0;
  border: 1px solid var(--sl-border);
  border-radius: var(--sl-radius-lg);
  overflow: hidden;
  min-height: 400px;
}
.sl-md-editor__pane {
  display: flex;
  flex-direction: column;
  min-height: 0;
}
.sl-md-editor__pane + .sl-md-editor__pane {
  border-left: 1px solid var(--sl-border);
}
.sl-md-editor__label {
  padding: 8px 12px;
  font-size: 12px;
  font-weight: 600;
  text-transform: uppercase;
  letter-spacing: 0.04em;
  color: var(--sl-text-secondary);
  background: var(--sl-bg-muted);
  border-bottom: 1px solid var(--sl-border);
}
.sl-md-editor__textarea {
  flex: 1;
  border: none;
  padding: 16px;
  font-family: var(--sl-font-mono);
  font-size: 13px;
  line-height: 1.6;
  resize: none;
  outline: none;
}
.sl-md-editor__preview {
  flex: 1;
  padding: 16px;
  overflow: auto;
  background: #fff;
}
@media (max-width: 768px) {
  .sl-md-editor { grid-template-columns: 1fr; }
  .sl-md-editor__pane + .sl-md-editor__pane { border-left: none; border-top: 1px solid var(--sl-border); }
}
</style>
