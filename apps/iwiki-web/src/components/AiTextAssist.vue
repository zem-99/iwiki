<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import { api } from '@/services/api';

type TaskKind = 'summarize' | 'continue' | 'translate';

const props = defineProps<{
  title?: string;
  content?: string;
}>();

const open = ref(false);
const task = ref<TaskKind>('summarize');
const targetLang = ref('英语');
const running = ref(false);
const error = ref('');
const result = ref('');
const copied = ref(false);

const LANGUAGES = ['英语', '日语', '韩语', '法语', '德语', '俄语', '西班牙语', '繁体中文'];

const taskOptions: { value: TaskKind; label: string; hint: string }[] = [
  { value: 'summarize', label: '总结全文', hint: '生成 Markdown 结构化的内容摘要' },
  { value: 'continue', label: '续写扩展', hint: '顺着文末内容自然续写，补充细节与示例' },
  { value: 'translate', label: '翻译全文', hint: '保留 Markdown 结构翻译整篇文档' },
];

const currentHint = computed(() => taskOptions.find((t) => t.value === task.value)?.hint ?? '');

const hasContent = computed(() => Boolean((props.content ?? '').trim()));

watch(open, (v) => {
  if (!v) return;
  error.value = '';
  result.value = '';
  copied.value = false;
  if (!hasContent.value) {
    error.value = '当前文档没有可处理的正文内容';
  }
});

async function run() {
  if (running.value) return;
  if (!hasContent.value) {
    error.value = '当前文档没有可处理的正文内容';
    return;
  }
  running.value = true;
  error.value = '';
  result.value = '';
  copied.value = false;
  try {
    const data = await api.textTask({
      task: task.value,
      text: props.content ?? '',
      title: props.title || undefined,
      targetLang: task.value === 'translate' ? targetLang.value : undefined,
    });
    result.value = data.answer;
  } catch (e) {
    const { ApiError } = await import('@/services/api');
    error.value =
      e instanceof ApiError && e.message
        ? e.message
        : e instanceof Error
          ? e.message
          : 'AI 调用失败，请稍后重试';
  } finally {
    running.value = false;
  }
}

async function copyResult() {
  if (!result.value) return;
  try {
    await navigator.clipboard.writeText(result.value);
    copied.value = true;
    setTimeout(() => (copied.value = false), 1600);
  } catch {
    copied.value = false;
  }
}
</script>

<template>
  <div class="ai-assist">
    <SlButton variant="secondary" size="sm" @click="open = true">AI 助手</SlButton>

    <SlModal v-model="open" title="AI 写作助手" width="760px">
      <div class="ai-assist__panel">
        <div class="ai-assist__tasks">
          <button
            v-for="opt in taskOptions"
            :key="opt.value"
            type="button"
            class="ai-assist__task"
            :class="{ 'ai-assist__task--active': task === opt.value }"
            :disabled="running"
            @click="task = opt.value"
          >
            {{ opt.label }}
          </button>
        </div>

        <p class="ai-assist__hint">{{ currentHint }}</p>

        <div v-if="task === 'translate'" class="ai-assist__lang">
          <span class="ai-assist__lang-label">目标语言</span>
          <select v-model="targetLang" class="ai-assist__select" :disabled="running">
            <option v-for="lang in LANGUAGES" :key="lang" :value="lang">{{ lang }}</option>
          </select>
        </div>

        <div class="ai-assist__actions">
          <SlButton size="sm" :loading="running" @click="run">生成</SlButton>
        </div>

        <p v-if="error" class="ai-assist__error">{{ error }}</p>

        <div v-if="running" class="ai-assist__busy">
          <span class="ai-assist__spinner" />
          正在调用模型生成，请稍候…
        </div>

        <div v-if="result" class="ai-assist__result-head">
          <span class="ai-assist__result-title">生成结果</span>
          <SlButton size="sm" variant="secondary" @click="copyResult">
            {{ copied ? '已复制' : '复制' }}
          </SlButton>
        </div>
        <div v-if="result" class="ai-assist__result">
          <SlMarkdownView :content="result" />
        </div>
      </div>
    </SlModal>
  </div>
</template>

<style scoped>
.ai-assist__panel {
  display: flex;
  flex-direction: column;
  gap: 0.875rem;
  max-height: 70vh;
}

.ai-assist__tasks {
  display: flex;
  flex-wrap: wrap;
  gap: 0.5rem;
}

.ai-assist__task {
  border: 1px solid var(--iwiki-border);
  background: #fff;
  color: var(--iwiki-fg);
  border-radius: calc(var(--iwiki-radius) - 2px);
  padding: 0.375rem 0.875rem;
  font-size: 0.875rem;
  font-family: inherit;
  cursor: pointer;
}

.ai-assist__task:hover:not(:disabled) {
  border-color: var(--iwiki-primary);
  color: var(--iwiki-primary);
}

.ai-assist__task--active {
  background: var(--iwiki-primary-soft);
  border-color: var(--iwiki-primary);
  color: var(--iwiki-primary);
  font-weight: 600;
}

.ai-assist__task:disabled {
  opacity: 0.55;
  cursor: not-allowed;
}

.ai-assist__hint {
  margin: 0;
  font-size: 0.8125rem;
  color: var(--iwiki-muted-fg);
}

.ai-assist__lang {
  display: flex;
  align-items: center;
  gap: 0.5rem;
}

.ai-assist__lang-label {
  font-size: 0.875rem;
  color: var(--iwiki-fg);
}

.ai-assist__select {
  font-family: inherit;
  font-size: 0.875rem;
  color: var(--iwiki-fg);
  background: #fff;
  border: 1px solid var(--iwiki-border);
  border-radius: calc(var(--iwiki-radius) - 2px);
  padding: 0.3rem 0.5rem;
  outline: none;
}

.ai-assist__actions {
  display: flex;
  align-items: center;
  gap: 0.625rem;
}

.ai-assist__error {
  margin: 0;
  font-size: 0.875rem;
  color: var(--iwiki-danger, #d9534f);
}

.ai-assist__busy {
  display: flex;
  align-items: center;
  gap: 0.5rem;
  font-size: 0.875rem;
  color: var(--iwiki-muted-fg);
}

.ai-assist__spinner {
  width: 1rem;
  height: 1rem;
  flex-shrink: 0;
  border: 2px solid var(--iwiki-border-subtle);
  border-top-color: var(--iwiki-primary);
  border-radius: 50%;
  animation: ai-assist-spin 0.8s linear infinite;
}

@keyframes ai-assist-spin {
  to {
    transform: rotate(360deg);
  }
}

.ai-assist__result-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin-top: 0.25rem;
}

.ai-assist__result-title {
  font-size: 0.8125rem;
  font-weight: 600;
  color: var(--iwiki-fg);
}

.ai-assist__result {
  border: 1px solid var(--iwiki-border);
  border-radius: var(--iwiki-radius);
  background: var(--iwiki-bg);
  padding: 0.875rem 1rem;
  overflow: auto;
}
</style>
