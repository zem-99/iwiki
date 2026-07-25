<script setup lang="ts">
import { nextTick, onMounted, ref, watch } from 'vue';
import SlMarkdownView from './SlMarkdownView.vue';

const IMAGE_LINE_RE = /^\s*!\[(.*)\]\(\s*([^)\s]+)\s*(?:"[^"]*")?\s*\)\s*$/;

const props = defineProps<{
  modelValue?: string;
  placeholder?: string;
  uploadImage?: (file: File) => Promise<{ url: string; alt?: string }>;
}>();

const emit = defineEmits<{
  'update:modelValue': [v: string];
}>();

const lines = ref<string[]>(['']);
/** 正在编辑源码的行；其余行渲染 Markdown */
const editingIndex = ref(0);
const uploading = ref(false);
const uploadError = ref('');
const inputRefs = ref<Record<number, HTMLTextAreaElement | null>>({});
const rootRef = ref<HTMLElement | null>(null);

let applyingLocal = false;

function safeAlt(raw: string) {
  return (
    (raw || '')
      .replace(/\.[a-z0-9]{2,5}$/i, '')
      .replace(/[\[\]\(\)\n\r#!*`]/g, ' ')
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, 64) || 'image'
  );
}

function isImageLine(line: string) {
  return IMAGE_LINE_RE.test(line);
}

function parseImage(line: string) {
  const m = line.match(IMAGE_LINE_RE);
  if (!m) return null;
  return { alt: safeAlt(m[1] || ''), url: m[2] };
}

function commit(list: string[]) {
  const next = list.length ? list : [''];
  for (let i = 0; i < next.length; i++) {
    const img = parseImage(next[i]);
    if (img) next[i] = `![${img.alt}](${img.url})`;
  }
  lines.value = next;
  if (editingIndex.value >= next.length) {
    editingIndex.value = Math.max(0, next.length - 1);
  }
  applyingLocal = true;
  emit('update:modelValue', next.join('\n'));
  void nextTick(() => {
    applyingLocal = false;
  });
}

watch(
  () => props.modelValue,
  (v) => {
    if (applyingLocal) return;
    const next = v == null || v === '' ? [''] : v.split('\n');
    if (next.join('\n') === lines.value.join('\n')) return;
    lines.value = next;
    if (editingIndex.value >= next.length) {
      editingIndex.value = Math.max(0, next.length - 1);
    }
  },
  { immediate: true }
);

function setInputRef(idx: number, el: unknown) {
  if (el) inputRefs.value[idx] = el as HTMLTextAreaElement;
  else delete inputRefs.value[idx];
}

function autoSize(el: HTMLTextAreaElement | null) {
  if (!el) return;
  el.style.height = '0px';
  el.style.height = `${Math.max(el.scrollHeight, 28)}px`;
}

function focusEdit(idx: number, cursor: 'start' | 'end' | number = 'end') {
  if (idx < 0 || idx >= lines.value.length) return;
  // 图片行：保持渲染，不进源码框（可点选后用工具处理）；编辑跳到相邻文本行
  if (isImageLine(lines.value[idx])) {
    editingIndex.value = -1;
    return;
  }
  editingIndex.value = idx;
  void nextTick(() => {
    const el = inputRefs.value[idx];
    if (!el) return;
    el.focus();
    autoSize(el);
    const len = el.value.length;
    const pos = cursor === 'start' ? 0 : cursor === 'end' ? len : Math.min(Math.max(0, cursor), len);
    el.setSelectionRange(pos, pos);
  });
}

/** 点击已渲染行 → 停止渲染，进入源码编辑 */
function startEditLine(idx: number) {
  if (isImageLine(lines.value[idx])) return;
  focusEdit(idx, 'end');
}

function updateLine(idx: number, value: string) {
  const list = [...lines.value];
  list[idx] = value;
  // 写完整图片语法时立刻变成图片展示
  if (isImageLine(value.trim())) {
    const img = parseImage(value.trim())!;
    list[idx] = `![${img.alt}](${img.url})`;
    if (idx === list.length - 1) list.push('');
    commit(list);
    editingIndex.value = -1;
    void nextTick(() => focusEdit(idx + 1, 'start'));
    return;
  }
  commit(list);
  void nextTick(() => autoSize(inputRefs.value[idx] ?? null));
}

/**
 * Enter：结束当前行编辑 → 该行开始 Markdown 渲染，并新建下一行编辑
 */
function onKeydown(e: KeyboardEvent, idx: number) {
  const el = e.target as HTMLTextAreaElement;
  const list = [...lines.value];

  if (e.key === 'Enter' && !e.shiftKey) {
    e.preventDefault();
    const pos = el.selectionStart;
    const before = list[idx].slice(0, pos);
    const after = list[idx].slice(el.selectionEnd);
    list[idx] = before;
    list.splice(idx + 1, 0, after);
    commit(list);
    // 当前行（before）退出编辑并渲染；焦点到下一行源码
    focusEdit(idx + 1, 'start');
    return;
  }

  if (e.key === 'Backspace' && el.selectionStart === 0 && el.selectionEnd === 0 && idx > 0) {
    e.preventDefault();
    const prev = list[idx - 1];
    const cur = list[idx];
    if (isImageLine(prev)) {
      if (!cur) {
        list.splice(idx, 1);
        commit(list);
        editingIndex.value = -1;
      }
      return;
    }
    const at = prev.length;
    list[idx - 1] = prev + cur;
    list.splice(idx, 1);
    commit(list);
    focusEdit(idx - 1, at);
    return;
  }

  if (e.key === 'ArrowUp' && el.selectionStart === 0 && idx > 0) {
    e.preventDefault();
    // 离开当前行 → 渲染；上一行进入编辑
    focusEdit(idx - 1, 'end');
    return;
  }

  if (e.key === 'ArrowDown' && el.selectionStart === el.value.length && idx < list.length - 1) {
    e.preventDefault();
    focusEdit(idx + 1, 'start');
  }
}

function wrapSelection(before: string, after = before) {
  let idx = editingIndex.value;
  if (idx < 0) {
    idx = lines.value.findIndex((l) => !isImageLine(l));
    if (idx < 0) return;
    focusEdit(idx);
  }
  void nextTick(() => {
    const el = inputRefs.value[idx];
    if (!el) return;
    const start = el.selectionStart;
    const end = el.selectionEnd;
    const raw = lines.value[idx];
    const selected = raw.slice(start, end) || '文本';
    const next = raw.slice(0, start) + before + selected + after + raw.slice(end);
    updateLine(idx, next);
    void nextTick(() => {
      const ta = inputRefs.value[idx];
      if (!ta) return;
      ta.focus();
      ta.setSelectionRange(start + before.length, start + before.length + selected.length);
      autoSize(ta);
    });
  });
}

function insertImage(url: string, alt: string) {
  const md = `![${safeAlt(alt)}](${url})`;
  const list = [...lines.value];
  let idx = editingIndex.value;
  if (idx < 0) idx = list.length - 1;

  if (idx >= 0 && !list[idx]?.trim()) {
    list[idx] = md;
    list.splice(idx + 1, 0, '');
  } else {
    list.splice(idx + 1, 0, md, '');
    idx = idx + 1;
  }
  commit(list);
  editingIndex.value = -1;
  void nextTick(() => focusEdit(idx + 1, 'start'));
}

async function handleFiles(files: FileList | File[]) {
  if (!props.uploadImage) {
    uploadError.value = '当前未配置图片上传';
    return;
  }
  const imgs = Array.from(files).filter((f) => f.type.startsWith('image/'));
  if (!imgs.length) return;
  uploading.value = true;
  uploadError.value = '';
  try {
    for (const file of imgs) {
      const res = await props.uploadImage(file);
      insertImage(res.url, res.alt || file.name);
    }
  } catch (e) {
    uploadError.value = e instanceof Error ? e.message : '上传失败';
  } finally {
    uploading.value = false;
  }
}

const fileInputRef = ref<HTMLInputElement | null>(null);

function openPicker() {
  fileInputRef.value?.click();
}

function onFilePicked(e: Event) {
  const input = e.target as HTMLInputElement;
  if (input.files?.length) void handleFiles(input.files);
  input.value = '';
}

async function onPaste(e: ClipboardEvent) {
  const items = e.clipboardData?.items;
  if (!items || !props.uploadImage) return;
  const images: File[] = [];
  for (const item of items) {
    if (item.type.startsWith('image/')) {
      const f = item.getAsFile();
      if (f) images.push(f);
    }
  }
  if (!images.length) return;
  e.preventDefault();
  await handleFiles(images);
}

onMounted(() => {
  focusEdit(Math.min(editingIndex.value, Math.max(0, lines.value.length - 1)));
});

function imgMeta(line: string) {
  return parseImage(line);
}
</script>

<template>
  <div ref="rootRef" class="sl-live">
    <div class="sl-live__chrome">
      <div class="sl-live__bar" role="toolbar" aria-label="格式工具">
        <button
          type="button"
          class="sl-live__tool"
          title="选中文字后点击，或在光标处插入粗体标记"
          @click="wrapSelection('**')"
        >
          粗体
        </button>
        <button
          type="button"
          class="sl-live__tool"
          title="选中文字后点击，或在光标处插入斜体标记"
          @click="wrapSelection('*')"
        >
          斜体
        </button>
        <button
          type="button"
          class="sl-live__tool"
          title="选中文字后点击，插入行内代码"
          @click="wrapSelection('`')"
        >
          代码
        </button>
        <button
          v-if="uploadImage"
          type="button"
          class="sl-live__tool sl-live__tool--accent"
          :disabled="uploading"
          title="上传并插入图片"
          @click="openPicker"
        >
          {{ uploading ? '上传中…' : '插入图片' }}
        </button>
        <span class="sl-live__hint">提示：按回车后本行会渲染成预览，再点该行可继续改</span>
      </div>
      <p v-if="uploadError" class="sl-live__error">{{ uploadError }}</p>
    </div>

    <input
      ref="fileInputRef"
      type="file"
      accept="image/png,image/jpeg,image/gif,image/webp,image/svg+xml"
      multiple
      class="sl-live__file"
      @change="onFilePicked"
    />

    <div class="sl-live__canvas" @click.self="focusEdit(Math.max(0, lines.length - 1))">
      <div class="sl-live__body">
        <div
          v-for="(line, idx) in lines"
          :key="idx"
          class="sl-live__row"
          :class="{ 'sl-live__row--editing': editingIndex === idx }"
        >
          <div v-if="isImageLine(line) && imgMeta(line)" class="sl-live__img">
            <img :src="imgMeta(line)!.url" :alt="imgMeta(line)!.alt" loading="lazy" />
          </div>

          <textarea
            v-else-if="editingIndex === idx"
            :ref="(el) => setInputRef(idx, el)"
            class="sl-live__input"
            :value="line"
            :placeholder="idx === 0 && !line ? placeholder || '开始输入…' : ''"
            rows="1"
            spellcheck="false"
            @input="updateLine(idx, ($event.target as HTMLTextAreaElement).value)"
            @keydown="onKeydown($event, idx)"
            @paste="onPaste"
            @focus="autoSize($event.target as HTMLTextAreaElement)"
          />

          <div
            v-else
            class="sl-live__preview"
            role="button"
            tabindex="0"
            title="点击编辑此行"
            @click="startEditLine(idx)"
            @keydown.enter.prevent="startEditLine(idx)"
          >
            <SlMarkdownView v-if="line.trim()" :content="line" />
            <span v-else class="sl-live__empty-line">&nbsp;</span>
          </div>
        </div>
      </div>
    </div>
  </div>
</template>

<style scoped>
.sl-live {
  display: flex;
  flex-direction: column;
  flex: 1;
  min-height: 100%;
  background: transparent;
  border: none;
  border-radius: 0;
  overflow: visible;
  box-shadow: none;
}

.sl-live__chrome {
  position: sticky;
  top: 0;
  z-index: 5;
  flex-shrink: 0;
  border-bottom: 1px solid #eef2f7;
  background: rgba(255, 255, 255, 0.94);
  backdrop-filter: blur(8px);
}

.sl-live__bar {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.3rem;
  padding: 0.45rem 1.5rem;
}

.sl-live__bar-label {
  font-size: 0.72rem;
  font-weight: 700;
  letter-spacing: 0.04em;
  color: #64748b;
  text-transform: uppercase;
}

.sl-live__bar-sep {
  width: 1px;
  height: 0.9rem;
  background: #cbd5e1;
  margin: 0 0.25rem;
}

.sl-live__hint {
  margin-left: auto;
  font-size: 0.68rem;
  color: #94a3b8;
}

.sl-live__tool {
  border: 1px solid #e2e8f0;
  background: #fff;
  font: inherit;
  font-size: 0.75rem;
  font-weight: 600;
  color: #334155;
  padding: 0.28rem 0.55rem;
  border-radius: 6px;
  cursor: pointer;
}

.sl-live__tool:hover {
  background: #f8fafc;
  border-color: #cbd5e1;
}

.sl-live__tool--accent {
  color: #1d4ed8;
  background: #eff6ff;
  border-color: #bfdbfe;
}

.sl-live__tool:disabled {
  opacity: 0.5;
  cursor: not-allowed;
}

.sl-live__error {
  margin: 0;
  padding: 0.35rem 1.5rem 0.55rem;
  font-size: 0.75rem;
  color: #b91c1c;
}

.sl-live__file {
  display: none;
}

.sl-live__canvas {
  flex: 1;
  min-height: min(72vh, 36rem);
  background: transparent;
  cursor: text;
}

.sl-live__body {
  min-height: min(72vh, 36rem);
  padding: 0.75rem 1.5rem 8rem;
  width: 100%;
  max-width: none;
  box-sizing: border-box;
}

.sl-live__row {
  margin: 0;
  padding: 0.12rem 0.35rem;
  border-radius: 0.35rem;
}

.sl-live__input {
  display: block;
  width: 100%;
  border: none;
  border-radius: 0;
  padding: 0.2rem 0;
  margin: 0;
  font-family: inherit;
  font-size: 15px;
  line-height: 1.75;
  color: #0f172a;
  background: transparent;
  resize: none;
  outline: none;
  box-shadow: none;
  min-height: 1.75rem;
  caret-color: #2563eb;
}

.sl-live__input::placeholder {
  color: #94a3b8;
}

.sl-live__row--editing {
  background: #f8fbff;
  box-shadow: inset 3px 0 0 #3b82f6;
  padding-left: 0.65rem;
}

.sl-live__preview {
  display: block;
  width: 100%;
  min-height: 1.75rem;
  padding: 0.2rem 0;
  cursor: text;
  border-radius: 2px;
}

.sl-live__preview:hover {
  background: #f8fafc;
}

.sl-live__empty-line {
  display: block;
  min-height: 1.5rem;
}

.sl-live__img img {
  display: block;
  max-width: min(100%, 52rem);
  height: auto;
  margin: 0.4rem 0 0.75rem;
  border-radius: 0.65rem;
  border: 1px solid #e8eef5;
}

.sl-live__preview :deep(.sl-markdown h1.sl-md-h),
.sl-live__preview :deep(.sl-markdown h2.sl-md-h),
.sl-live__preview :deep(.sl-markdown h3.sl-md-h),
.sl-live__preview :deep(.sl-markdown h4.sl-md-h) {
  margin: 0.35rem 0;
  padding-bottom: 0;
  border-bottom: none;
}

.sl-live__preview :deep(.sl-markdown p) {
  margin: 0;
}

@media (max-width: 640px) {
  .sl-live__hint {
    display: none;
  }
}
</style>
