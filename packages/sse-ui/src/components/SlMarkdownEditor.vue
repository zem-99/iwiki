<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue';
import SlMarkdownView from './SlMarkdownView.vue';

const SPLIT_STORAGE_KEY = 'iwiki-md-editor-split';
const MIN_SPLIT = 28;
const MAX_SPLIT = 72;
const DEFAULT_SPLIT = 54;

const props = withDefaults(
  defineProps<{
    modelValue?: string;
    placeholder?: string;
    /** 预览区内容；默认与 modelValue 相同 */
    previewContent?: string;
    previewLabel?: string;
  }>(),
  {
    previewLabel: '预览',
  }
);

const showPreview = defineModel<boolean>('showPreview', { default: false });

const emit = defineEmits<{
  'update:modelValue': [v: string];
}>();

const renderedPreview = computed(() => props.previewContent ?? props.modelValue ?? '');

const rootRef = ref<HTMLElement | null>(null);
const textareaRef = ref<HTMLTextAreaElement | null>(null);
const previewScrollRef = ref<HTMLElement | null>(null);
const editSplit = ref(DEFAULT_SPLIT);
const resizing = ref(false);

let syncingScroll = false;

onMounted(() => {
  const saved = Number(localStorage.getItem(SPLIT_STORAGE_KEY));
  if (Number.isFinite(saved) && saved >= MIN_SPLIT && saved <= MAX_SPLIT) {
    editSplit.value = saved;
  }
});

watch(editSplit, (value) => {
  if (!resizing.value) {
    localStorage.setItem(SPLIT_STORAGE_KEY, String(Math.round(value)));
  }
});

function clampSplit(value: number) {
  return Math.min(MAX_SPLIT, Math.max(MIN_SPLIT, value));
}

function syncScroll(source: 'edit' | 'preview') {
  if (syncingScroll || !showPreview.value) return;
  const ta = textareaRef.value;
  const preview = previewScrollRef.value;
  if (!ta || !preview) return;

  const taMax = ta.scrollHeight - ta.clientHeight;
  const prevMax = preview.scrollHeight - preview.clientHeight;
  if (taMax <= 0 && prevMax <= 0) return;

  syncingScroll = true;
  const ratio =
    source === 'edit'
      ? taMax > 0
        ? ta.scrollTop / taMax
        : 0
      : prevMax > 0
        ? preview.scrollTop / prevMax
        : 0;

  if (source === 'edit') {
    preview.scrollTop = ratio * prevMax;
  } else {
    ta.scrollTop = ratio * taMax;
  }

  requestAnimationFrame(() => {
    syncingScroll = false;
  });
}

function togglePreview() {
  showPreview.value = !showPreview.value;
}

function startResize(e: PointerEvent) {
  e.preventDefault();
  const root = rootRef.value;
  const workspace = root?.querySelector('.sl-md-editor__workspace') as HTMLElement | null;
  if (!root || !workspace) return;

  resizing.value = true;
  const vertical = window.matchMedia('(max-width: 768px)').matches;

  const onMove = (ev: PointerEvent) => {
    const rect = workspace.getBoundingClientRect();
    if (vertical) {
      editSplit.value = clampSplit(((ev.clientY - rect.top) / rect.height) * 100);
    } else {
      editSplit.value = clampSplit(((ev.clientX - rect.left) / rect.width) * 100);
    }
  };

  const onUp = () => {
    resizing.value = false;
    localStorage.setItem(SPLIT_STORAGE_KEY, String(Math.round(editSplit.value)));
    document.removeEventListener('pointermove', onMove);
    document.removeEventListener('pointerup', onUp);
    document.body.style.cursor = '';
    document.body.style.userSelect = '';
  };

  document.body.style.cursor = vertical ? 'row-resize' : 'col-resize';
  document.body.style.userSelect = 'none';
  document.addEventListener('pointermove', onMove);
  document.addEventListener('pointerup', onUp);
}

const editorStyle = computed(() =>
  showPreview.value ? { flex: `0 0 ${editSplit.value}%` } : undefined
);
</script>

<template>
  <div
    ref="rootRef"
    class="sl-md-editor"
    :class="{
      'sl-md-editor--split': showPreview,
      'sl-md-editor--resizing': resizing,
    }"
  >
    <header class="sl-md-editor__toolbar">
      <div class="sl-md-editor__toolbar-left">
        <span class="sl-md-editor__mode sl-md-editor__mode--active">编辑</span>
        <template v-if="showPreview">
          <span class="sl-md-editor__toolbar-sep" aria-hidden="true" />
          <span class="sl-md-editor__mode sl-md-editor__mode--preview">{{ previewLabel }}</span>
        </template>
      </div>
      <button type="button" class="sl-md-editor__preview-btn" @click="togglePreview">
        {{ showPreview ? '隐藏预览' : '显示预览' }}
      </button>
    </header>

    <div class="sl-md-editor__workspace">
      <section
        class="sl-md-editor__pane sl-md-editor__pane--edit"
        :style="editorStyle"
      >
        <textarea
          ref="textareaRef"
          class="sl-md-editor__textarea"
          :value="modelValue"
          :placeholder="placeholder || '# 标题\n\n在此输入 Markdown...'"
          spellcheck="false"
          @input="$emit('update:modelValue', ($event.target as HTMLTextAreaElement).value)"
          @scroll="syncScroll('edit')"
        />
      </section>

      <div
        v-if="showPreview"
        class="sl-md-editor__resizer"
        role="separator"
        aria-orientation="vertical"
        aria-label="调节编辑与预览宽度"
        @pointerdown="startResize"
      >
        <span class="sl-md-editor__resizer-grip" aria-hidden="true" />
      </div>

      <section v-if="showPreview" class="sl-md-editor__pane sl-md-editor__pane--preview">
        <div ref="previewScrollRef" class="sl-md-editor__preview" @scroll="syncScroll('preview')">
          <div class="sl-md-editor__preview-inner">
            <SlMarkdownView :content="renderedPreview" />
          </div>
        </div>
      </section>
    </div>
  </div>
</template>

<style scoped>
.sl-md-editor {
  display: flex;
  flex-direction: column;
  min-height: 520px;
  height: 100%;
  border: 1px solid var(--sl-border, #e2e8f0);
  border-radius: var(--sl-radius-lg, 12px);
  overflow: hidden;
  background: #fff;
  box-shadow:
    0 1px 2px rgba(15, 23, 42, 0.04),
    0 4px 24px rgba(15, 23, 42, 0.04);
}

.sl-md-editor__toolbar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.75rem;
  padding: 0.5rem 0.75rem 0.5rem 1rem;
  background: linear-gradient(180deg, #f8fafc 0%, #f1f5f9 100%);
  border-bottom: 1px solid var(--sl-border, #e2e8f0);
  flex-shrink: 0;
}

.sl-md-editor__toolbar-left {
  display: flex;
  align-items: center;
  gap: 0.5rem;
  min-width: 0;
}

.sl-md-editor__mode {
  font-size: 0.75rem;
  font-weight: 600;
  letter-spacing: 0.02em;
  color: var(--sl-text-secondary, #64748b);
}

.sl-md-editor__mode--active {
  color: var(--sl-text-primary, #0f172a);
}

.sl-md-editor__mode--preview {
  color: #2563eb;
}

.sl-md-editor__toolbar-sep {
  width: 1px;
  height: 0.875rem;
  background: #cbd5e1;
}

.sl-md-editor__preview-btn {
  border: 1px solid #dbeafe;
  background: #fff;
  font-family: inherit;
  font-size: 0.75rem;
  font-weight: 500;
  color: #2563eb;
  cursor: pointer;
  padding: 0.3125rem 0.625rem;
  border-radius: 6px;
  transition:
    background 0.15s ease,
    border-color 0.15s ease;
}

.sl-md-editor__preview-btn:hover {
  background: #eff6ff;
  border-color: #93c5fd;
}

.sl-md-editor__workspace {
  display: flex;
  flex: 1;
  min-height: 0;
  position: relative;
}

.sl-md-editor__pane {
  display: flex;
  flex-direction: column;
  min-width: 0;
  min-height: 0;
}

.sl-md-editor__pane--edit {
  flex: 1 1 auto;
  background: #fbfcfe;
  border-right: 1px solid transparent;
}

.sl-md-editor--split .sl-md-editor__pane--edit {
  border-right: none;
}

.sl-md-editor__pane--preview {
  flex: 1 1 0;
  background: #fff;
}

.sl-md-editor__resizer {
  position: relative;
  flex: 0 0 7px;
  margin: 0 -3px;
  z-index: 2;
  cursor: col-resize;
  touch-action: none;
  display: flex;
  align-items: center;
  justify-content: center;
}

.sl-md-editor__resizer::before {
  content: '';
  position: absolute;
  inset: 0 3px;
  background: #e2e8f0;
  border-radius: 999px;
  transition: background 0.15s ease, box-shadow 0.15s ease;
}

.sl-md-editor__resizer:hover::before,
.sl-md-editor--resizing .sl-md-editor__resizer::before {
  background: #93c5fd;
  box-shadow: 0 0 0 1px #bfdbfe;
}

.sl-md-editor__resizer-grip {
  position: relative;
  width: 3px;
  height: 28px;
  border-radius: 999px;
  background: repeating-linear-gradient(
    to bottom,
    #94a3b8 0,
    #94a3b8 2px,
    transparent 2px,
    transparent 5px
  );
  opacity: 0;
  transition: opacity 0.15s ease;
}

.sl-md-editor__resizer:hover .sl-md-editor__resizer-grip,
.sl-md-editor--resizing .sl-md-editor__resizer-grip {
  opacity: 1;
}

.sl-md-editor__textarea {
  flex: 1;
  width: 100%;
  border: none;
  padding: 1.25rem 1.375rem;
  font-family: var(--sl-font-mono, ui-monospace, SFMono-Regular, Menlo, monospace);
  font-size: 0.875rem;
  line-height: 1.75;
  color: #0f172a;
  background: transparent;
  resize: none;
  outline: none;
  min-height: 0;
  tab-size: 2;
}

.sl-md-editor__textarea::placeholder {
  color: #94a3b8;
}

.sl-md-editor__preview {
  flex: 1;
  overflow: auto;
  min-height: 0;
}

.sl-md-editor__preview-inner {
  padding: 1.375rem 1.5rem 2rem;
  max-width: 48rem;
}

.sl-md-editor--resizing {
  user-select: none;
}

.sl-md-editor--resizing .sl-md-editor__workspace {
  cursor: col-resize;
}

@media (max-width: 768px) {
  .sl-md-editor__workspace {
    flex-direction: column;
  }

  .sl-md-editor--split .sl-md-editor__pane--edit {
    border-right: none;
    border-bottom: 1px solid #e2e8f0;
  }

  .sl-md-editor__resizer {
    flex: 0 0 7px;
    width: 100%;
    margin: -3px 0;
    cursor: row-resize;
  }

  .sl-md-editor__resizer::before {
    inset: 3px 0;
  }

  .sl-md-editor__resizer-grip {
    width: 28px;
    height: 3px;
    background: repeating-linear-gradient(
      to right,
      #94a3b8 0,
      #94a3b8 2px,
      transparent 2px,
      transparent 5px
    );
  }

  .sl-md-editor__pane--preview {
    flex: 1 1 0;
  }
}
</style>
