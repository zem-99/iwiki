import { defineStore } from 'pinia';
import { ref } from 'vue';
import { api } from '@/services/api';
import type { ReadRecord, WikiPage, WikiSpace } from '../wiki';

/** 最近阅读（独立 store，不依赖其他 wiki 状态） */
export const useRecentReadStore = defineStore('recentRead', () => {
  const recentReadCache = ref<{ record: ReadRecord; page: WikiPage; space: WikiSpace }[]>([]);

  async function refreshRecentRead() {
    try {
      const { records } = await api.getRecentRead();
      recentReadCache.value = records;
    } catch {
      recentReadCache.value = [];
    }
  }

  function getRecentRead(limit = 10) {
    return recentReadCache.value.slice(0, limit);
  }

  function reset() {
    recentReadCache.value = [];
  }

  return { recentReadCache, refreshRecentRead, getRecentRead, reset };
});
