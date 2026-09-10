<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue';
import SlMarkdownView from './SlMarkdownView.vue';

const props = defineProps<{
  modelValue?: string;
  placeholder?: string;
}>();

const emit = defineEmits<{
  'update:modelValue': [v: string];
}>();

const source = ref(props.modelValue ?? '');
const textareaRef = ref<HTMLTextAreaElement | null>(null);
const fullscreen = ref(false);
let applying = false;

function toggleFullscreen() {
  fullscreen.value = !fullscreen.value;
}

function onWindowKeydown(e: KeyboardEvent) {
  if (fullscreen.value && e.key === 'Escape') {
    e.preventDefault();
    fullscreen.value = false;
  }
}

onMounted(() => window.addEventListener('keydown', onWindowKeydown));
onBeforeUnmount(() => window.removeEventListener('keydown', onWindowKeydown));

watch(
  () => props.modelValue,
  (v) => {
    if (applying) return;
    if ((v ?? '') === source.value) return;
    source.value = v ?? '';
  }
);

function onInput() {
  applying = true;
  emit('update:modelValue', source.value);
  void nextTick(() => {
    applying = false;
  });
}

const preview = computed(() => source.value);

function insertAtCursor(snippet: string, selectInside = false) {
  const el = textareaRef.value;
  if (!el) {
    source.value += snippet;
    onInput();
    return;
  }
  const start = el.selectionStart;
  const end = el.selectionEnd;
  const before = source.value.slice(0, start);
  const after = source.value.slice(end);
  source.value = before + snippet + after;
  onInput();
  void nextTick(() => {
    el.focus();
    if (selectInside) {
      const open = snippet.indexOf('\n') + 1;
      const close = snippet.lastIndexOf('\n');
      el.setSelectionRange(start + open, start + Math.max(open, close));
    } else {
      const pos = start + snippet.length;
      el.setSelectionRange(pos, pos);
    }
  });
}

function wrapSelection(prefix: string, suffix = prefix) {
  const el = textareaRef.value;
  if (!el) return;
  const start = el.selectionStart;
  const end = el.selectionEnd;
  const selected = source.value.slice(start, end) || '文本';
  const snippet = `${prefix}${selected}${suffix}`;
  const before = source.value.slice(0, start);
  const after = source.value.slice(end);
  source.value = before + snippet + after;
  onInput();
  void nextTick(() => {
    el.focus();
    el.setSelectionRange(start + prefix.length, start + prefix.length + selected.length);
  });
}

function onKeydown(e: KeyboardEvent) {
  if ((e.ctrlKey || e.metaKey) && e.key === 'b') {
    e.preventDefault();
    wrapSelection('**');
  } else if ((e.ctrlKey || e.metaKey) && e.key === 'i') {
    e.preventDefault();
    wrapSelection('*');
  } else if ((e.ctrlKey || e.metaKey) && e.key === 'e') {
    e.preventDefault();
    wrapSelection('`');
  }
}
</script>

<template>
  <div class="sl-md-split" :class="{ 'sl-md-split--fullscreen': fullscreen }">
    <div class="sl-md-split__toolbar">
      <button type="button" class="sl-md-split__btn" title="标题" @click="insertAtCursor('#### ')">H4</button>
      <button type="button" class="sl-md-split__btn" title="加粗" @click="wrapSelection('**')">B</button>
      <button type="button" class="sl-md-split__btn" title="斜体" @click="wrapSelection('*')">I</button>
      <button type="button" class="sl-md-split__btn" title="代码" @click="wrapSelection('`')">``</button>
      <button
        type="button"
        class="sl-md-split__btn"
        title="代码块"
        @click="insertAtCursor('```\n\n```\n', true)"
      >
        代码
      </button>
      <button
        type="button"
        class="sl-md-split__btn"
        title="流程图"
        @click="insertAtCursor('```mermaid\nflowchart TD\n  A[开始] --> B[结束]\n```\n', true)"
      >
        流程图
      </button>
      <button
        type="button"
        class="sl-md-split__btn"
        title="表格"
        @click="insertAtCursor('| 列1 | 列2 |\n| --- | --- |\n|  |  |\n')"
      >
        表格
      </button>
      <span class="sl-md-split__hint">左侧写 Markdown，右侧实时预览</span>
      <button
        type="button"
        class="sl-md-split__btn sl-md-split__btn--fullscreen"
        :title="fullscreen ? '退出全屏 · Esc' : '全屏编辑'"
        @click="toggleFullscreen"
      >
        <svg v-if="!fullscreen" width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">
          <path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5"/>
        </svg>
        <svg v-else width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">
          <path d="M9 4v5H4M15 4v5h5M9 20v-5H4M15 20v-5h5"/>
        </svg>
      </button>
    </div>
    <div class="sl-md-split__panes">
      <div class="sl-md-split__pane sl-md-split__pane--src">
        <textarea
          ref="textareaRef"
          v-model="source"
          class="sl-md-split__textarea"
          :placeholder="placeholder || '输入 Markdown…'"
          spellcheck="false"
          @input="onInput"
          @keydown="onKeydown"
        />
      </div>
      <div class="sl-md-split__pane sl-md-split__pane--preview">
        <SlMarkdownView :content="preview" />
      </div>
    </div>
  </div>
</template>

<style scoped>
.sl-md-split {
  display: flex;
  flex-direction: column;
  flex: 1 1 auto;
  width: 100%;
  min-width: 0;
  min-height: 28rem;
  height: 100%;
  border: 1px solid var(--sl-border-subtle, #e8eef5);
  border-radius: 0.75rem;
  overflow: hidden;
  background: #fff;
}
.sl-md-split__toolbar {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.35rem;
  padding: 0.45rem 0.65rem;
  border-bottom: 1px solid var(--sl-border-subtle, #eef2f7);
  background: #f8fafc;
}
.sl-md-split__btn {
  appearance: none;
  border: 1px solid #e2e8f0;
  background: #fff;
  color: #334155;
  font-size: 0.75rem;
  font-weight: 600;
  padding: 0.2rem 0.5rem;
  border-radius: 0.4rem;
  cursor: pointer;
  line-height: 1.4;
}
.sl-md-split__btn:hover {
  border-color: #93c5fd;
  color: #1d4ed8;
}
.sl-md-split__hint {
  margin-left: auto;
  font-size: 0.72rem;
  color: #94a3b8;
}
.sl-md-split__panes {
  display: grid;
  grid-template-columns: minmax(0, 1fr) minmax(0, 1fr);
  flex: 1;
  min-height: 0;
  min-width: 0;
}
.sl-md-split__pane {
  min-height: 24rem;
  min-width: 0;
  overflow: auto;
}
.sl-md-split__pane--src {
  border-right: 1px solid var(--sl-border-subtle, #eef2f7);
  background: #fcfdff;
}
.sl-md-split__pane--preview {
  padding: 1rem 1.15rem;
  background: #fff;
}
.sl-md-split__textarea {
  width: 100%;
  height: 100%;
  min-height: 24rem;
  border: 0;
  resize: none;
  padding: 1rem 1.1rem;
  font-family: var(--sl-font-mono, ui-monospace, SFMono-Regular, Menlo, Consolas, monospace);
  font-size: 0.875rem;
  line-height: 1.65;
  color: #0f172a;
  background: transparent;
  outline: none;
}
.sl-md-split__btn--fullscreen {
  margin-left: auto;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  padding: 0.25rem 0.4rem;
}
.sl-md-split--fullscreen {
  position: fixed;
  inset: 0;
  z-index: 9999;
  border-radius: 0;
  border: 0;
  background: #fff;
}
.sl-md-split--fullscreen .sl-md-split__panes {
  flex: 1;
  min-height: 0;
}
@media (max-width: 860px) {
  .sl-md-split__panes {
    grid-template-columns: minmax(0, 1fr);
  }
  .sl-md-split__pane--src {
    border-right: 0;
    border-bottom: 1px solid var(--sl-border-subtle, #eef2f7);
  }
  .sl-md-split__hint {
    display: none;
  }
}
</style>
