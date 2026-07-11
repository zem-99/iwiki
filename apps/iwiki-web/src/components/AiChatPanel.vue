<script setup lang="ts">
import { computed, nextTick, onMounted, onUnmounted, ref, watch } from 'vue';
import { useRouter } from 'vue-router';
import { useWikiStore } from '@/stores/wiki';
import { useWikiUiStore, type AiContext } from '@/stores/wiki-ui';
import { useAiHomeChatStore } from '@/stores/ai-home-chat';
import { askRagStream, type RagMessage } from '@/services/ai-rag';
import { api, getToken } from '@/services/api';
import { useUserAvatar } from '@/composables/useUserAvatar';

const aiModels = ref<{ id: string; label: string; available: boolean }[]>([]);

const HERO_PROMPTS = [
  'OAuth 登录流程是怎么配置的？',
  '部署指南里有哪些环境变量？',
  'Markdown 支持哪些扩展语法？',
  '如何申请无权限文档的访问？',
] as const;

const props = withDefaults(
  defineProps<{
    placement?: 'inline' | 'float';
    size?: 'default' | 'hero';
    context?: AiContext;
    pageId?: string;
    searchQuery?: string;
  }>(),
  { placement: 'inline', size: 'default', context: 'global' }
);

const isFloat = computed(() => props.placement === 'float');
const isHero = computed(() => props.size === 'hero' && !isFloat.value);

const router = useRouter();
const wiki = useWikiStore();
const ui = useWikiUiStore();
const homeChat = useAiHomeChatStore();

const persistsHomeChat = computed(() => isHero.value);

const input = ref('');
const streaming = ref(false);
const localMessages = ref<RagMessage[]>([]);
const modelOpen = ref(false);
const inputRef = ref<HTMLTextAreaElement | null>(null);
const historyRef = ref<HTMLElement | null>(null);
const panelRef = ref<HTMLElement | null>(null);
const stickToBottom = ref(true);
let scrollRaf = 0;
/** 流式期间节流后的 markdown 文本，避免每个 chunk 都全量重渲染 */
const streamingDisplay = ref('');
let streamRenderTimer: number | null = null;
let pendingStreamContent = '';
const abortRef = ref<AbortController | null>(null);
const aiAvailable = ref<boolean | null>(null);
const thinkingExpanded = ref<Record<string, boolean>>({});

const messages = computed(() =>
  persistsHomeChat.value ? homeChat.messages : localMessages.value
);

function appendMessage(msg: RagMessage) {
  if (persistsHomeChat.value) homeChat.messages.push(msg);
  else localMessages.value.push(msg);
}

function findMessage(id: string) {
  return messages.value.find((m) => m.id === id);
}

function persistHomeChatIfNeeded() {
  if (persistsHomeChat.value) homeChat.save();
}

function clearChatHistory() {
  if (streaming.value) return;
  if (!window.confirm('确定清空当前对话记录？')) return;

  abortRef.value?.abort();
  streaming.value = false;

  if (persistsHomeChat.value) {
    homeChat.clearMessages();
  } else {
    localMessages.value = [];
  }
  input.value = '';
  if (!isFloat.value) ui.aiInlineFocused = false;
}

const availableModels = computed(() => aiModels.value.filter((model) => model.available));

async function refreshAiStatus() {
  if (!getToken()) {
    aiAvailable.value = null;
    aiModels.value = [];
    return;
  }
  try {
    const res = await api.getAiModels();
    aiModels.value = res.models;
    aiAvailable.value = res.configured;
    const current = res.models.find((model) => model.id === ui.aiModel && model.available);
    if (!current && res.default) {
      ui.aiModel = res.default;
    }
  } catch {
    aiAvailable.value = null;
    aiModels.value = [];
  }
}

function syncHomeDraft(value: string) {
  if (!persistsHomeChat.value || !homeChat.userId) return;
  homeChat.draft = value;
  homeChat.save();
}

const effectiveContext = computed(() => props.context ?? ui.aiContext);
const effectivePageId = computed(() => props.pageId ?? ui.currentPageId);

const inlineExpanded = computed(
  () => !isFloat.value && (ui.aiInlineFocused || messages.value.length > 0)
);

const heroChatting = computed(
  () => isHero.value && (messages.value.length > 0 || streaming.value)
);

const showHistory = computed(() => {
  const hasContent = messages.value.length > 0 || streaming.value;
  if (isFloat.value) return floatExpanded.value && hasContent;
  if (isHero.value) return heroChatting.value;
  return inlineExpanded.value && hasContent;
});

const floatExpanded = computed({
  get: () => isFloat.value && ui.aiExpanded,
  set: (v) => {
    if (isFloat.value) ui.aiExpanded = v;
  },
});

const showPanel = computed(() => (isFloat.value ? floatExpanded.value : true));
const showFloatTrigger = computed(() => isFloat.value && !floatExpanded.value);

const contextHint = computed(() => {
  if (effectiveContext.value === 'document') {
    const p = effectivePageId.value ? wiki.getPage(effectivePageId.value) : null;
    return p ? `当前文档 · ${p.title}` : '当前文档';
  }
  if (effectiveContext.value === 'search') return '全库检索';
  return '全部文档';
});

const welcomeText = computed(() => {
  if (effectiveContext.value === 'document') {
    return '我可以基于当前文档回答你的问题，并引用相关段落。';
  }
  if (effectiveContext.value === 'search') {
    return '搜索模式下，我会优先从全库有权限文档中检索并回答。';
  }
  return '我可以检索您有权限的文档并回答问题，回答会标注引用来源。';
});

const placeholder = computed(() => {
  if (effectiveContext.value === 'document') return '针对本文档提问…';
  if (effectiveContext.value === 'search') return '结合全库搜索提问…';
  return '例如：如何部署项目？架构设计要点？';
});

const currentModelLabel = computed(
  () => availableModels.value.find((m) => m.id === ui.aiModel)?.label ?? ui.aiModel
);

function isThinkingExpanded(msg: RagMessage) {
  if (!msg.thinking) return false;
  if (msg.streaming && !msg.content.trim()) return true;
  return thinkingExpanded.value[msg.id] ?? false;
}

function toggleThinking(msg: RagMessage) {
  thinkingExpanded.value[msg.id] = !isThinkingExpanded(msg);
}

function thinkingLabel(msg: RagMessage) {
  if (msg.streaming && !msg.content.trim()) return '思考中…';
  return '思考过程';
}

function appendToMessage(id: string, field: 'content' | 'thinking', chunk: string) {
  const list = persistsHomeChat.value ? homeChat.messages : localMessages.value;
  const index = list.findIndex((m) => m.id === id);
  if (index < 0) return;
  const current = list[index];
  const updated: RagMessage = {
    ...current,
    [field]: `${current[field] ?? ''}${chunk}`,
  };
  if (persistsHomeChat.value) homeChat.messages[index] = updated;
  else localMessages.value[index] = updated;
}

const userAvatarUrl = useUserAvatar();

const chatHistory = computed(() =>
  messages.value
    .filter((m) => m.id !== 'welcome' && !m.streaming)
    .map((m) => ({ role: m.role, content: m.content }))
);

function activateInline() {
  if (isFloat.value) return;
  ui.focusAiInline();
  void refreshAiStatus();
  nextTick(() => inputRef.value?.focus());
}

function onHistoryScroll() {
  const el = historyRef.value;
  if (!el) return;
  const distance = el.scrollHeight - el.scrollTop - el.clientHeight;
  stickToBottom.value = distance < 96;
}

function scrollToBottom(force = false) {
  if (!force && !stickToBottom.value) return;
  cancelAnimationFrame(scrollRaf);
  scrollRaf = requestAnimationFrame(() => {
    const el = historyRef.value;
    if (!el) return;
    el.scrollTop = el.scrollHeight;
  });
}

const STREAM_RENDER_INTERVAL = 120;

function queueStreamRender(content: string) {
  pendingStreamContent = content;
  if (streamRenderTimer !== null) return;
  streamRenderTimer = window.setTimeout(() => {
    streamRenderTimer = null;
    streamingDisplay.value = pendingStreamContent;
  }, STREAM_RENDER_INTERVAL);
}

function flushStreamRender() {
  if (streamRenderTimer !== null) {
    window.clearTimeout(streamRenderTimer);
    streamRenderTimer = null;
  }
  streamingDisplay.value = pendingStreamContent;
}

watch(
  () => wiki.currentUser.id,
  (id) => {
    if (!id) return;
    void refreshAiStatus();
    if (!persistsHomeChat.value) return;
    homeChat.loadForUser(id);
    input.value = homeChat.draft;
  },
  { immediate: true }
);

watch(input, (value) => {
  syncHomeDraft(value);
});

watch([effectiveContext, effectivePageId], () => {
  if (persistsHomeChat.value) return;
  abortRef.value?.abort();
  localMessages.value = [];
  streaming.value = false;
  if (!isFloat.value) ui.aiInlineFocused = false;
});

watch(
  () => ui.aiPromptSeed,
  () => {
    if (!ui.aiPromptText) return;
    input.value = ui.aiPromptText;
    ui.focusAiInline();
    nextTick(() => inputRef.value?.focus());
  }
);

function applyPrompt(text: string) {
  input.value = text;
  ui.focusAiInline();
  nextTick(() => inputRef.value?.focus());
}

watch(() => messages.value.length, () => scrollToBottom(true));

watch(streaming, (active) => {
  if (active) stickToBottom.value = true;
});

watch(
  () => {
    const last = messages.value.at(-1);
    if (!last || last.role !== 'assistant') return 0;
    // 跟随实际渲染出的内容（节流后）滚动，而不是每个 chunk 都滚一次
    return streamingDisplay.value.length + (last.thinking?.length ?? 0);
  },
  () => {
    if (streaming.value) scrollToBottom();
  }
);

async function send() {
  const q = input.value.trim();
  if (!q || streaming.value) return;

  if (aiAvailable.value === false) return;

  if (!inlineExpanded.value && !isFloat.value) {
    ui.focusAiInline();
  }

  const historyForApi = chatHistory.value;

  appendMessage({ id: `u-${Date.now()}`, role: 'user', content: q });
  input.value = '';
  syncHomeDraft('');

  const assistantId = `a-${Date.now()}`;
  appendMessage({
    id: assistantId,
    role: 'assistant',
    content: '',
    thinking: '',
    streaming: true,
  });
  persistHomeChatIfNeeded();

  streaming.value = true;
  streamingDisplay.value = '';
  pendingStreamContent = '';
  abortRef.value?.abort();
  const controller = new AbortController();
  abortRef.value = controller;

  try {
    await askRagStream(
      q,
      {
        scope: effectiveContext.value === 'document' ? 'document' : 'global',
        pageId: effectiveContext.value === 'document' ? effectivePageId.value : undefined,
        searchQuery: effectiveContext.value === 'search' ? ui.searchQuery : undefined,
        model: ui.aiModel,
        history: historyForApi,
      },
      {
        onCitations(citations) {
          const msg = findMessage(assistantId);
          if (msg) msg.citations = citations;
        },
        onDelta(content) {
          const msg = findMessage(assistantId);
          if (msg && content && msg.thinking && !msg.content) {
            thinkingExpanded.value[assistantId] = false;
          }
          appendToMessage(assistantId, 'content', content);
          const updated = findMessage(assistantId);
          if (updated) queueStreamRender(updated.content);
        },
        onThinking(content) {
          appendToMessage(assistantId, 'thinking', content);
        },
      },
      controller.signal
    );
  } catch (e) {
    if (controller.signal.aborted) return;
    const msg = findMessage(assistantId);
    const errText = e instanceof Error ? e.message : '请求失败，请稍后重试';
    if (msg) {
      msg.content = msg.content ? `${msg.content}\n\n（${errText}）` : errText;
    } else {
      appendMessage({ id: `err-${Date.now()}`, role: 'assistant', content: errText });
    }
  } finally {
    flushStreamRender();
    const msg = findMessage(assistantId);
    if (msg) {
      msg.streaming = false;
      if (!msg.content.trim() && !msg.thinking?.trim()) {
        msg.content = '未收到回复，请稍后重试。';
      }
    }
    streaming.value = false;
    abortRef.value = null;
    persistHomeChatIfNeeded();
    nextTick(() => {
      scrollToBottom();
      inputRef.value?.focus();
    });
  }
}

function onComposerKeydown(e: KeyboardEvent) {
  if (e.key === 'Enter' && !e.shiftKey) {
    e.preventDefault();
    void send();
  }
}

function openCitation(spaceId: string, pageId: string) {
  router.push({ name: 'page', params: { spaceId, pageId } });
}

function toggleFloat() {
  ui.toggleAi();
}

function selectModel(id: string) {
  ui.aiModel = id;
  modelOpen.value = false;
}

function collapseInline() {
  if (streaming.value) return;
  if (messages.value.length > 0) return;
  modelOpen.value = false;
  ui.aiInlineFocused = false;
  inputRef.value?.blur();
}

function canCollapseOnOutsideClick() {
  return (
    !isFloat.value &&
    inlineExpanded.value &&
    !streaming.value &&
    messages.value.length === 0
  );
}

function onDocumentPointerDown(e: MouseEvent) {
  const root = panelRef.value;
  if (!root) return;

  const target = e.target as Node;
  if (root.contains(target)) return;

  if (modelOpen.value) {
    modelOpen.value = false;
  }

  if (canCollapseOnOutsideClick()) {
    collapseInline();
  }
}

onMounted(() => {
  if (persistsHomeChat.value && homeChat.loaded) {
    input.value = homeChat.draft;
  }
  void refreshAiStatus();
  document.addEventListener('mousedown', onDocumentPointerDown, true);
});

onUnmounted(() => {
  document.removeEventListener('mousedown', onDocumentPointerDown, true);
  if (streamRenderTimer !== null) {
    window.clearTimeout(streamRenderTimer);
    streamRenderTimer = null;
  }
  cancelAnimationFrame(scrollRaf);
});
</script>

<template>
  <button
    v-if="showFloatTrigger"
    type="button"
    class="ai-float-trigger"
    aria-label="打开 AI 问答"
    @click="toggleFloat"
  >
    <span class="ai-float-trigger__icon" aria-hidden="true">
      <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75">
        <path d="M12 3a7 7 0 0 1 7 7c0 2.5-1.2 4.7-3 6.1V19l-3.5-2.1A7 7 0 1 1 12 3z"/>
      </svg>
    </span>
    <span class="ai-float-trigger__label">AI 助手</span>
  </button>

  <section
    v-else-if="showPanel"
    ref="panelRef"
    class="ai-panel"
    :class="{
      'iwiki-surface': isFloat,
      'ai-panel--inline': !isFloat,
      'ai-panel--inline-compact': !isFloat && !inlineExpanded,
      'ai-panel--inline-expanded': !isFloat && inlineExpanded,
      'ai-panel--hero': isHero,
      'ai-panel--hero-chatting': heroChatting,
      'ai-panel--float': isFloat,
      'ai-panel--chatting': showHistory,
    }"
  >
    <button
      v-if="!isFloat && !inlineExpanded"
      type="button"
      class="ai-panel__compact"
      :class="{ 'ai-panel__compact--hero': isHero }"
      @click="activateInline"
    >
      <span class="ai-panel__compact-icon" aria-hidden="true">
        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75">
          <path d="M12 3a7 7 0 0 1 7 7c0 2.5-1.2 4.7-3 6.1V19l-3.5-2.1A7 7 0 1 1 12 3z"/>
        </svg>
      </span>
      <span class="ai-panel__compact-text">{{ placeholder }}</span>
      <span class="ai-panel__compact-hint">点击开始对话</span>
    </button>

    <template v-else>
      <div class="ai-panel__head">
        <div class="ai-panel__head-left">
          <div class="ai-panel__brand">
            <span class="ai-panel__brand-icon" aria-hidden="true">
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                <path d="M12 3a7 7 0 0 1 7 7c0 2.5-1.2 4.7-3 6.1V19l-3.5-2.1A7 7 0 1 1 12 3z"/>
              </svg>
            </span>
            <span class="ai-panel__title">AI 问答</span>
            <span class="ai-panel__hint">{{ contextHint }}</span>
          </div>
          <div v-if="availableModels.length > 0" class="ai-panel__model-wrap">
            <button
              type="button"
              class="ai-panel__model-btn"
              :aria-expanded="modelOpen"
              :disabled="availableModels.length <= 1"
              @click="availableModels.length > 1 && (modelOpen = !modelOpen)"
            >
              {{ currentModelLabel }}
              <svg
                v-if="availableModels.length > 1"
                class="ai-panel__model-chevron"
                width="12"
                height="12"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                stroke-width="2"
                aria-hidden="true"
              >
                <path d="M6 9l6 6 6-6"/>
              </svg>
            </button>
            <div v-if="modelOpen && availableModels.length > 1" class="ai-panel__model-menu">
              <button
                v-for="m in availableModels"
                :key="m.id"
                type="button"
                class="ai-panel__model-item"
                :class="{ 'ai-panel__model-item--active': ui.aiModel === m.id }"
                @click="selectModel(m.id)"
              >
                {{ m.label }}
              </button>
            </div>
          </div>
        </div>
        <button
          v-if="messages.length > 0"
          type="button"
          class="ai-panel__clear"
          :disabled="streaming"
          aria-label="清空对话"
          title="清空对话"
          @click="clearChatHistory"
        >
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
            <path d="M3 6h18M8 6V4h8v2M19 6l-1 14H6L5 6"/>
          </svg>
        </button>
        <button
          v-if="isFloat"
          type="button"
          class="ai-panel__minimize"
          aria-label="收起"
          @click="toggleFloat"
        >
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
            <path d="M6 6l12 12M18 6L6 18"/>
          </svg>
        </button>
        <button
          v-else-if="!isFloat && messages.length === 0"
          type="button"
          class="ai-panel__minimize"
          aria-label="收起"
          @click="collapseInline"
        >
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
            <path d="M6 6l12 12M18 6L6 18"/>
          </svg>
        </button>
      </div>

      <p v-if="aiAvailable === false" class="ai-panel__warn">
        AI 未配置：请管理员在「平台管理 → AI 问答」填写 DeepSeek 或 MiMo API Key，或在服务器 <code>.env</code> 设置 <code>DEEPSEEK_API_KEY</code> / <code>MIMO_API_KEY</code> 后重启 API。
      </p>

      <div class="ai-panel__body">
        <Transition name="ai-history">
          <div v-if="showHistory" ref="historyRef" class="ai-panel__history" @scroll="onHistoryScroll">
            <article
              v-for="msg in messages"
              :key="msg.id"
              class="ai-msg"
              :class="`ai-msg--${msg.role}`"
            >
              <div
                class="ai-msg__avatar"
                :class="{ 'ai-msg__avatar--ai': msg.role === 'assistant' }"
                aria-hidden="true"
              >
                <template v-if="msg.role === 'assistant'">
                  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                    <path d="M12 3a7 7 0 0 1 7 7c0 2.5-1.2 4.7-3 6.1V19l-3.5-2.1A7 7 0 1 1 12 3z"/>
                  </svg>
                </template>
                <template v-else-if="userAvatarUrl">
                  <img :src="userAvatarUrl" :alt="wiki.currentUser.name" class="ai-msg__avatar-img" />
                </template>
                <template v-else>
                  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75">
                    <circle cx="12" cy="8" r="4" />
                    <path d="M5 20c0-3.314 3.134-6 7-6s7 2.686 7 6" />
                  </svg>
                </template>
              </div>

              <div class="ai-msg__body">
                <div class="ai-msg__meta">
                  <span class="ai-msg__name">{{ msg.role === 'assistant' ? 'AI 助手' : wiki.currentUser.name }}</span>
                </div>

                <div
                  v-if="msg.thinking"
                  class="ai-msg__thinking"
                  :class="{ 'ai-msg__thinking--live': msg.streaming && !msg.content.trim() }"
                >
                  <button
                    type="button"
                    class="ai-msg__thinking-toggle"
                    @click="toggleThinking(msg)"
                  >
                    <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true">
                      <path d="M9.5 2A2.5 2.5 0 0 1 12 4.5v1.2a8 8 0 0 1 5.8 3.4l.9-.9a1 1 0 1 1 1.4 1.4l-.9.9A8 8 0 0 1 18.3 17v1.2a2.5 2.5 0 1 1-5 0V17a8 8 0 0 1-3.4-1.5l-.9.9a1 1 0 1 1-1.4-1.4l.9-.9A8 8 0 0 1 9.5 7.7V4.5A2.5 2.5 0 0 1 12 2Z"/>
                    </svg>
                    <span>{{ thinkingLabel(msg) }}</span>
                    <svg
                      class="ai-msg__thinking-chevron"
                      :class="{ 'ai-msg__thinking-chevron--open': isThinkingExpanded(msg) }"
                      width="12"
                      height="12"
                      viewBox="0 0 24 24"
                      fill="none"
                      stroke="currentColor"
                      stroke-width="2"
                      aria-hidden="true"
                    >
                      <path d="M6 9l6 6 6-6"/>
                    </svg>
                  </button>
                  <div v-if="isThinkingExpanded(msg)" class="ai-msg__thinking-body">
                    <span class="ai-msg__thinking-text">{{ msg.thinking }}</span>
                    <span v-if="msg.streaming && !msg.content.trim()" class="ai-msg__cursor" aria-hidden="true" />
                  </div>
                </div>

                <div v-if="msg.content" class="ai-msg__bubble">
                  <SlMarkdownView
                    v-if="msg.role === 'assistant'"
                    :content="msg.streaming && streaming ? streamingDisplay : msg.content"
                    class="ai-msg__markdown"
                  />
                  <span v-else class="ai-msg__text">{{ msg.content }}</span>
                  <span v-if="msg.streaming" class="ai-msg__cursor" aria-hidden="true" />
                </div>

                <div v-if="msg.citations?.length && !msg.streaming" class="ai-msg__citations">
                  <span class="ai-msg__cite-label">引用来源</span>
                  <div class="ai-msg__cite-list">
                    <button
                      v-for="c in msg.citations"
                      :key="c.pageId"
                      type="button"
                      class="ai-msg__cite"
                      @click="openCitation(c.spaceId, c.pageId)"
                    >
                      <span class="ai-msg__cite-title">{{ c.title }}</span>
                      <span class="ai-msg__cite-excerpt">{{ c.excerpt }}</span>
                    </button>
                  </div>
                </div>
              </div>
            </article>
          </div>
        </Transition>

        <form
          class="ai-panel__composer"
          :class="{ 'ai-panel__composer--solo': isHero && !heroChatting }"
          @submit.prevent="send"
        >
          <div v-if="isHero && !heroChatting" class="ai-panel__hero-intro">
            <p class="ai-panel__hero-title">有什么可以帮你？</p>
            <p class="ai-panel__hero-desc">{{ welcomeText }}</p>
          </div>

          <div class="ai-panel__input-shell">
            <textarea
              ref="inputRef"
              v-model="input"
              class="ai-panel__textarea"
              :placeholder="placeholder"
              :disabled="streaming"
              :rows="isHero && !heroChatting ? 3 : 2"
              @focus="ui.focusAiInline()"
              @keydown="onComposerKeydown"
            />
            <button
              type="submit"
              class="ai-panel__send"
              :disabled="streaming || !input.trim() || aiAvailable === false"
              aria-label="发送"
            >
              <svg v-if="!streaming" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                <path d="M22 2 11 13"/><path d="M22 2 15 22l-4-9-9-4 20-7z"/>
              </svg>
              <span v-else class="ai-panel__send-spinner" aria-hidden="true" />
            </button>
          </div>

          <p v-if="!isHero || heroChatting" class="ai-panel__composer-tip">
            Enter 发送 · Shift+Enter 换行
          </p>

          <div v-if="isHero && !heroChatting" class="ai-panel__prompts">
            <span class="ai-panel__prompts-label">试试问</span>
            <div class="ai-panel__prompts-list">
              <button
                v-for="q in HERO_PROMPTS"
                :key="q"
                type="button"
                class="ai-panel__prompt-chip"
                @click="applyPrompt(q)"
              >
                {{ q }}
              </button>
            </div>
          </div>
        </form>
      </div>
    </template>
  </section>
</template>

<style scoped>
.ai-panel--inline {
  overflow: visible;
  width: 100%;
}
.ai-panel--inline-compact {
  padding: 0;
  background: transparent;
  box-shadow: none;
  border: none;
}
.ai-panel--inline-expanded {
  overflow: hidden;
  border: 1px solid var(--iwiki-border-subtle);
  border-radius: var(--iwiki-radius-lg);
  background: var(--iwiki-card);
  display: flex;
  flex-direction: column;
}
.ai-panel--hero.ai-panel--inline-expanded {
  border: none;
  background: linear-gradient(180deg, #fff 0%, #fafbff 100%);
  box-shadow: var(--iwiki-shadow-sm);
}
.ai-panel--hero.ai-panel--hero-chatting {
  min-height: auto;
}
.ai-panel__body {
  display: flex;
  flex-direction: column;
  min-height: 0;
  flex: 1;
}
.ai-panel--float {
  position: fixed;
  right: 1.25rem;
  bottom: 1.25rem;
  width: 26rem;
  max-width: calc(100vw - 2.5rem);
  max-height: min(36rem, calc(100vh - 5rem));
  z-index: 90;
  box-shadow: var(--iwiki-shadow-lg);
  overflow: hidden;
  display: flex;
  flex-direction: column;
  animation: ai-float-in 0.25s var(--iwiki-ease);
}
.ai-panel--float.ai-panel--chatting {
  /* 有对话时固定面板高度，避免流式输出把面板一点点撑高 */
  height: min(36rem, calc(100vh - 5rem));
}
.ai-panel--float .ai-panel__body {
  flex: 1;
  min-height: 0;
}
.ai-panel--float .ai-panel__history {
  height: auto;
  max-height: none;
  flex: 1;
}
@keyframes ai-float-in {
  from { opacity: 0; transform: translateY(12px) scale(0.96); }
  to { opacity: 1; transform: none; }
}

.ai-panel__compact {
  display: flex;
  align-items: center;
  gap: 0.625rem;
  width: 100%;
  padding: 0.75rem 0.875rem;
  border: 1px solid var(--iwiki-border-subtle);
  border-radius: var(--iwiki-radius-lg);
  background: var(--iwiki-card);
  cursor: text;
  font-family: inherit;
  text-align: left;
  transition: border-color var(--iwiki-duration) var(--iwiki-ease),
              box-shadow var(--iwiki-duration) var(--iwiki-ease);
}
.ai-panel__compact:hover,
.ai-panel__compact:focus-visible {
  border-color: rgba(59, 130, 246, 0.35);
  box-shadow: 0 0 0 3px var(--iwiki-ring);
  outline: none;
}
.ai-panel__compact-icon {
  display: flex;
  color: var(--iwiki-primary);
  flex-shrink: 0;
}
.ai-panel__compact-text {
  flex: 1;
  font-size: 0.9375rem;
  color: var(--iwiki-muted-fg);
}
.ai-panel__compact-hint {
  font-size: 0.75rem;
  color: var(--iwiki-muted-fg);
  opacity: 0.8;
  flex-shrink: 0;
}
.ai-panel__compact--hero {
  min-height: 3.75rem;
  padding: 1rem 1.125rem;
  box-shadow: var(--iwiki-shadow-sm);
}
.ai-panel__compact--hero .ai-panel__compact-text {
  font-size: 1rem;
}

.ai-float-trigger {
  position: fixed;
  right: 1.25rem;
  bottom: 1.25rem;
  z-index: 85;
  display: flex;
  align-items: center;
  gap: 0.5rem;
  padding: 0.6875rem 1.125rem 0.6875rem 0.9375rem;
  border: 1px solid rgba(59, 130, 246, 0.18);
  border-radius: 999px;
  background: linear-gradient(135deg, #fff 0%, #f5f6ff 100%);
  backdrop-filter: blur(12px);
  box-shadow: 0 8px 28px rgba(59, 130, 246, 0.16);
  color: var(--iwiki-primary);
  font-family: inherit;
  font-size: 0.8125rem;
  font-weight: 600;
  cursor: pointer;
  transition: transform var(--iwiki-duration) var(--iwiki-ease),
              box-shadow var(--iwiki-duration) var(--iwiki-ease);
}
.ai-float-trigger:hover {
  transform: translateY(-1px);
  box-shadow: 0 10px 32px rgba(59, 130, 246, 0.22);
}
.ai-float-trigger__icon {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 1.75rem;
  height: 1.75rem;
  border-radius: 50%;
  background: var(--iwiki-primary-soft);
}

.ai-panel__head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.5rem;
  padding: 0.75rem 1rem;
  border-bottom: 1px solid var(--iwiki-border-subtle);
  background: rgba(255, 255, 255, 0.85);
  flex-shrink: 0;
}
.ai-panel__head-left {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 0.5rem 0.75rem;
  min-width: 0;
}
.ai-panel__brand {
  display: flex;
  align-items: center;
  gap: 0.4375rem;
  flex-shrink: 0;
}
.ai-panel__brand-icon {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 1.5rem;
  height: 1.5rem;
  border-radius: 0.375rem;
  background: var(--iwiki-primary-soft);
  color: var(--iwiki-primary);
}
.ai-panel__title {
  font-size: 0.8125rem;
  font-weight: 600;
  color: var(--iwiki-fg);
}
.ai-panel__hint {
  font-size: 0.6875rem;
  color: var(--iwiki-muted-fg);
  padding-left: 0.4375rem;
  border-left: 1px solid var(--iwiki-border-subtle);
}
.ai-panel__model-wrap {
  position: relative;
  flex-shrink: 0;
}
.ai-panel__model-btn {
  display: inline-flex;
  align-items: center;
  gap: 0.25rem;
  padding: 0.25rem 0.5625rem;
  border: 1px solid var(--iwiki-border-subtle);
  border-radius: 999px;
  background: var(--iwiki-muted);
  font-family: inherit;
  font-size: 0.6875rem;
  font-weight: 500;
  color: var(--iwiki-fg-secondary);
  cursor: pointer;
}
.ai-panel__model-btn:disabled {
  cursor: default;
  opacity: 0.92;
}
.ai-panel__model-chevron {
  flex-shrink: 0;
  opacity: 0.7;
}
.ai-panel__model-btn:hover {
  border-color: rgba(59, 130, 246, 0.3);
  color: var(--iwiki-primary);
}
.ai-panel__model-menu {
  position: absolute;
  top: calc(100% + 0.375rem);
  right: 0;
  min-width: 11rem;
  padding: 0.375rem;
  background: #fff;
  border: 1px solid var(--iwiki-border-subtle);
  border-radius: var(--iwiki-radius);
  box-shadow: var(--iwiki-shadow-md);
  z-index: 10;
}
.ai-panel__model-item {
  display: block;
  width: 100%;
  padding: 0.5rem 0.625rem;
  border: none;
  background: transparent;
  text-align: left;
  font-family: inherit;
  font-size: 0.8125rem;
  border-radius: var(--iwiki-radius);
  cursor: pointer;
}
.ai-panel__model-item:hover { background: var(--iwiki-muted); }
.ai-panel__model-item--active {
  color: var(--iwiki-primary);
  font-weight: 600;
  background: var(--iwiki-primary-soft);
}
.ai-panel__minimize {
  display: flex;
  padding: 0.25rem;
  border: none;
  background: transparent;
  color: var(--iwiki-muted-fg);
  cursor: pointer;
  border-radius: var(--iwiki-radius);
  flex-shrink: 0;
}
.ai-panel__minimize:hover { background: var(--iwiki-muted); color: var(--iwiki-fg); }
.ai-panel__clear {
  display: flex;
  padding: 0.25rem;
  border: none;
  background: transparent;
  color: var(--iwiki-muted-fg);
  cursor: pointer;
  border-radius: var(--iwiki-radius);
  flex-shrink: 0;
}
.ai-panel__clear:hover:not(:disabled) { background: var(--iwiki-muted); color: #dc2626; }
.ai-panel__clear:disabled { opacity: 0.45; cursor: not-allowed; }
.ai-panel__warn {
  margin: 0;
  padding: 0.625rem 1rem;
  font-size: 0.75rem;
  line-height: 1.5;
  color: #92400e;
  background: #fffbeb;
  border-bottom: 1px solid #fde68a;
}
.ai-panel__warn code {
  font-size: 0.6875rem;
  padding: 0.0625rem 0.25rem;
  border-radius: 0.25rem;
  background: rgba(0, 0, 0, 0.06);
}

.ai-panel__history {
  flex: 1;
  min-height: 0;
  /* 固定高度：流式期间内容增长只在容器内滚动，不再把页面撑开导致抖动 */
  height: 22rem;
  overflow-y: auto;
  overflow-x: hidden;
  overscroll-behavior: contain;
  scroll-behavior: auto;
  scrollbar-gutter: stable;
  padding: 1rem;
  display: flex;
  flex-direction: column;
  gap: 1.125rem;
  background: linear-gradient(180deg, rgba(248, 249, 251, 0.6) 0%, rgba(255, 255, 255, 0) 100%);
}
.ai-msg__markdown :deep(.sl-markdown) {
  font-size: 0.875rem;
}
.ai-msg__markdown :deep(.sl-markdown p:last-child) {
  margin-bottom: 0;
}
.ai-msg__markdown :deep(.sl-markdown pre) {
  margin-bottom: 0.5rem;
  font-size: 0.75rem;
}
.ai-panel--hero .ai-panel__history {
  height: 24rem;
}
/* 仅淡入淡出，去掉 max-height 动画避免流式期间高度跳变 */
.ai-history-enter-active,
.ai-history-leave-active {
  transition: opacity 0.22s var(--iwiki-ease);
  overflow: hidden;
}
.ai-history-enter-from,
.ai-history-leave-to {
  opacity: 0;
}
.ai-history-enter-to,
.ai-history-leave-from {
  opacity: 1;
}

.ai-msg {
  display: flex;
  gap: 0.625rem;
  align-items: flex-start;
  width: 100%;
}
.ai-msg--user {
  flex-direction: row-reverse;
}
.ai-msg__avatar {
  flex-shrink: 0;
  width: 1.75rem;
  height: 1.75rem;
  border-radius: 0.5rem;
  display: flex;
  align-items: center;
  justify-content: center;
  color: var(--iwiki-muted-fg);
  background: var(--iwiki-muted);
  overflow: hidden;
}
.ai-msg__avatar-img {
  width: 100%;
  height: 100%;
  object-fit: cover;
  display: block;
}
.ai-msg__avatar--ai {
  color: #fff;
  background: linear-gradient(135deg, #60a5fa 0%, var(--iwiki-primary) 100%);
  box-shadow: 0 2px 8px rgba(59, 130, 246, 0.28);
}
.ai-msg__body {
  min-width: 0;
  max-width: min(100%, 36rem);
}
.ai-msg--user .ai-msg__body {
  display: flex;
  flex-direction: column;
  align-items: flex-end;
}
.ai-msg__meta {
  margin-bottom: 0.25rem;
}
.ai-msg__name {
  font-size: 0.6875rem;
  font-weight: 600;
  color: var(--iwiki-muted-fg);
  letter-spacing: 0.01em;
}
.ai-msg--user .ai-msg__name {
  text-align: right;
}
.ai-msg__bubble {
  position: relative;
  padding: 0.6875rem 0.875rem;
  border-radius: 0.875rem;
  font-size: 0.875rem;
  line-height: 1.65;
  word-break: break-word;
}
.ai-msg--assistant .ai-msg__bubble {
  background: #fff;
  color: var(--iwiki-fg);
  border: 1px solid var(--iwiki-border-subtle);
  border-top-left-radius: 0.3125rem;
  box-shadow: var(--iwiki-shadow-xs);
}
.ai-msg--user .ai-msg__bubble {
  background: linear-gradient(135deg, #60a5fa 0%, var(--iwiki-primary) 100%);
  color: #fff;
  border-bottom-right-radius: 0.3125rem;
  box-shadow: 0 4px 14px rgba(59, 130, 246, 0.22);
}
.ai-msg__text {
  white-space: pre-wrap;
}
.ai-msg__thinking {
  margin-bottom: 0.5rem;
  border: 1px dashed rgba(59, 130, 246, 0.22);
  border-radius: 0.75rem;
  background: linear-gradient(180deg, rgba(239, 246, 255, 0.95) 0%, rgba(248, 250, 252, 0.95) 100%);
  overflow: hidden;
}
.ai-msg__thinking--live {
  border-style: solid;
  box-shadow: 0 0 0 1px rgba(59, 130, 246, 0.08);
}
.ai-msg__thinking-toggle {
  display: flex;
  align-items: center;
  gap: 0.375rem;
  width: 100%;
  padding: 0.5rem 0.75rem;
  border: none;
  background: transparent;
  font-family: inherit;
  font-size: 0.75rem;
  font-weight: 600;
  color: #2563eb;
  cursor: pointer;
  text-align: left;
}
.ai-msg__thinking-toggle:hover {
  background: rgba(59, 130, 246, 0.06);
}
.ai-msg__thinking-chevron {
  margin-left: auto;
  transition: transform 0.2s ease;
}
.ai-msg__thinking-chevron--open {
  transform: rotate(180deg);
}
.ai-msg__thinking-body {
  padding: 0 0.75rem 0.75rem;
  max-height: 12rem;
  overflow-y: auto;
}
.ai-msg__thinking-text {
  display: block;
  font-size: 0.75rem;
  line-height: 1.6;
  color: #64748b;
  white-space: pre-wrap;
  font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
}
.ai-msg__cursor {
  display: inline-block;
  width: 2px;
  height: 1em;
  margin-left: 1px;
  vertical-align: text-bottom;
  background: var(--iwiki-primary);
  animation: ai-cursor-blink 0.9s step-end infinite;
}
@keyframes ai-cursor-blink {
  0%, 100% { opacity: 1; }
  50% { opacity: 0; }
}
.ai-msg__citations {
  margin-top: 0.625rem;
}
.ai-msg__cite-label {
  display: block;
  margin-bottom: 0.375rem;
  font-size: 0.625rem;
  font-weight: 700;
  letter-spacing: 0.06em;
  text-transform: uppercase;
  color: var(--iwiki-muted-fg);
}
.ai-msg__cite-list {
  display: flex;
  flex-direction: column;
  gap: 0.375rem;
}
.ai-msg__cite {
  text-align: left;
  padding: 0.5625rem 0.75rem;
  border: 1px solid var(--iwiki-border-subtle);
  border-radius: 0.625rem;
  background: var(--iwiki-muted);
  cursor: pointer;
  font-family: inherit;
  transition: border-color var(--iwiki-duration) var(--iwiki-ease),
              background var(--iwiki-duration) var(--iwiki-ease);
}
.ai-msg__cite:hover {
  border-color: rgba(59, 130, 246, 0.35);
  background: var(--iwiki-primary-soft);
}
.ai-msg__cite-title {
  display: block;
  font-size: 0.8125rem;
  font-weight: 600;
  color: var(--iwiki-primary);
  margin-bottom: 0.125rem;
}
.ai-msg__cite-excerpt {
  display: -webkit-box;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
  overflow: hidden;
  font-size: 0.75rem;
  color: var(--iwiki-muted-fg);
  line-height: 1.45;
}

.ai-panel__composer {
  flex-shrink: 0;
  padding: 0.875rem 1rem 1rem;
  border-top: 1px solid var(--iwiki-border-subtle);
  background: #fff;
}
.ai-panel__composer--solo {
  border-top: none;
  padding: 1.125rem 1.25rem 1.25rem;
}
.ai-panel__hero-intro {
  margin-bottom: 1rem;
}
.ai-panel__hero-title {
  margin: 0 0 0.375rem;
  font-size: 1.125rem;
  font-weight: 700;
  letter-spacing: -0.02em;
  color: var(--iwiki-fg);
}
.ai-panel__hero-desc {
  margin: 0;
  font-size: 0.8125rem;
  line-height: 1.55;
  color: var(--iwiki-muted-fg);
}
.ai-panel__input-shell {
  display: flex;
  align-items: flex-end;
  gap: 0.5rem;
  padding: 0.4375rem;
  border: 1px solid var(--iwiki-border-subtle);
  border-radius: 0.875rem;
  background: var(--iwiki-muted);
  transition: border-color var(--iwiki-duration) var(--iwiki-ease),
              box-shadow var(--iwiki-duration) var(--iwiki-ease),
              background var(--iwiki-duration) var(--iwiki-ease);
}
.ai-panel__input-shell:focus-within {
  border-color: rgba(59, 130, 246, 0.45);
  background: #fff;
  box-shadow: 0 0 0 3px var(--iwiki-ring);
}
.ai-panel__textarea {
  flex: 1;
  min-width: 0;
  min-height: 2.75rem;
  max-height: 9rem;
  padding: 0.5rem 0.625rem;
  border: none;
  border-radius: 0.625rem;
  font-family: inherit;
  font-size: 0.875rem;
  line-height: 1.55;
  resize: none;
  outline: none;
  background: transparent;
  box-sizing: border-box;
  color: var(--iwiki-fg);
}
.ai-panel__send {
  flex-shrink: 0;
  display: flex;
  align-items: center;
  justify-content: center;
  width: 2.25rem;
  height: 2.25rem;
  border: none;
  border-radius: 0.625rem;
  background: linear-gradient(135deg, #60a5fa 0%, var(--iwiki-primary) 100%);
  color: #fff;
  cursor: pointer;
  transition: opacity var(--iwiki-duration) var(--iwiki-ease),
              transform var(--iwiki-duration) var(--iwiki-ease);
}
.ai-panel__send:hover:not(:disabled) {
  transform: translateY(-1px);
}
.ai-panel__send:disabled {
  opacity: 0.45;
  cursor: not-allowed;
}
.ai-panel__send-spinner {
  width: 1rem;
  height: 1rem;
  border: 2px solid rgba(255, 255, 255, 0.35);
  border-top-color: #fff;
  border-radius: 50%;
  animation: ai-spin 0.7s linear infinite;
}
@keyframes ai-spin {
  to { transform: rotate(360deg); }
}
.ai-panel__composer-tip {
  margin: 0.4375rem 0 0;
  font-size: 0.6875rem;
  color: var(--iwiki-muted-fg);
  line-height: 1.45;
}
.ai-panel__prompts {
  margin-top: 0.875rem;
}
.ai-panel__prompts-label {
  display: block;
  font-size: 0.6875rem;
  font-weight: 600;
  letter-spacing: 0.05em;
  text-transform: uppercase;
  color: var(--iwiki-muted-fg);
  margin-bottom: 0.5rem;
}
.ai-panel__prompts-list {
  display: flex;
  flex-wrap: wrap;
  gap: 0.5rem;
}
.ai-panel__prompt-chip {
  padding: 0.4375rem 0.8125rem;
  border: 1px solid var(--iwiki-border-subtle);
  border-radius: 999px;
  background: #fff;
  font-family: inherit;
  font-size: 0.8125rem;
  color: var(--iwiki-fg-secondary);
  cursor: pointer;
  transition: background var(--iwiki-duration) var(--iwiki-ease),
              border-color var(--iwiki-duration) var(--iwiki-ease),
              color var(--iwiki-duration) var(--iwiki-ease),
              transform var(--iwiki-duration) var(--iwiki-ease);
}
.ai-panel__prompt-chip:hover {
  background: var(--iwiki-primary-soft);
  border-color: rgba(59, 130, 246, 0.25);
  color: var(--iwiki-fg);
  transform: translateY(-1px);
}

@media (max-width: 640px) {
  .ai-panel__compact-hint { display: none; }
  .ai-panel__hint { display: none; }
  /* 手机上浮动面板改为底部全宽抽屉，接近全屏，避免窄小难用 */
  .ai-panel--float {
    left: 0;
    right: 0;
    bottom: 0;
    width: 100%;
    max-width: none;
    max-height: calc(100vh - 3rem);
    max-height: calc(100dvh - 3rem);
    border-radius: var(--iwiki-radius-lg) var(--iwiki-radius-lg) 0 0;
  }
  .ai-panel--float.ai-panel--chatting {
    height: calc(100vh - 3rem);
    height: calc(100dvh - 3rem);
  }
  .ai-panel__history {
    height: 18rem;
    padding: 0.875rem 0.75rem;
  }
  .ai-panel--hero .ai-panel__history {
    height: 20rem;
  }
  .ai-panel--float .ai-panel__history {
    height: auto;
  }
  .ai-panel__composer {
    padding: 0.75rem 0.75rem 0.875rem;
  }
  .ai-panel__composer-tip { display: none; }
  .ai-msg__body {
    max-width: 100%;
  }
  .ai-float-trigger {
    right: 1rem;
    bottom: 1rem;
    padding: 0.75rem 1rem 0.75rem 0.875rem;
  }
}
</style>
