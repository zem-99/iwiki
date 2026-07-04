import { defineStore } from 'pinia';
import { ref } from 'vue';
import type { RagMessage } from '@/services/ai-rag';

const STORAGE_PREFIX = 'iwiki-ai-home';

type PersistedPayload = {
  messages: RagMessage[];
  draft: string;
};

function storageKey(userId: string) {
  return `${STORAGE_PREFIX}:${userId}`;
}

function toPersistedMessages(messages: RagMessage[]): RagMessage[] {
  return messages
    .filter((m) => !m.streaming)
    .map(({ streaming: _s, ...rest }) => rest);
}

export const useAiHomeChatStore = defineStore('aiHomeChat', () => {
  const userId = ref<string | null>(null);
  const messages = ref<RagMessage[]>([]);
  const draft = ref('');
  const loaded = ref(false);

  function loadForUser(id: string) {
    if (userId.value === id && loaded.value) return;
    userId.value = id;
    try {
      const raw = localStorage.getItem(storageKey(id));
      if (!raw) {
        messages.value = [];
        draft.value = '';
      } else {
        const data = JSON.parse(raw) as PersistedPayload;
        messages.value = (data.messages ?? []).map((m) => ({ ...m, streaming: false }));
        draft.value = data.draft ?? '';
      }
    } catch {
      messages.value = [];
      draft.value = '';
    }
    loaded.value = true;
  }

  function save() {
    if (!userId.value) return;
    const payload: PersistedPayload = {
      messages: toPersistedMessages(messages.value),
      draft: draft.value,
    };
    localStorage.setItem(storageKey(userId.value), JSON.stringify(payload));
  }

  function resetSession() {
    userId.value = null;
    messages.value = [];
    draft.value = '';
    loaded.value = false;
  }

  function clearMessages() {
    messages.value = [];
    draft.value = '';
    if (userId.value) {
      localStorage.removeItem(storageKey(userId.value));
    }
  }

  return {
    userId,
    messages,
    draft,
    loaded,
    loadForUser,
    save,
    resetSession,
    clearMessages,
  };
});
