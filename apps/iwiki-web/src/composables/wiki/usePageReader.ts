import { computed, onMounted, onUnmounted, ref, watch } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { useWikiStore } from '@/stores/wiki';

export function usePageReader() {
  const route = useRoute();
  const router = useRouter();
  const wiki = useWikiStore();

  const spaceId = computed(() => route.params.spaceId as string);
  const pageId = computed(() => route.params.pageId as string);
  const space = computed(() => wiki.getSpace(spaceId.value));
  const page = computed(() => wiki.getPage(pageId.value));
  const canView = computed(() => (page.value ? wiki.canViewPage(page.value) : false));
  const canEdit = computed(() => (page.value ? wiki.canEditPage(page.value) : false));
  const resolving = ref(false);
  const staleUpdate = ref(false);

  let versionTimer: ReturnType<typeof setInterval> | null = null;

  async function refreshContent(force = false) {
    const id = pageId.value;
    if (!id) return;
    resolving.value = true;
    staleUpdate.value = false;
    try {
      await wiki.loadPageContent(id, { force });
      const p = wiki.getPage(id);
      if (p && wiki.canViewPage(p)) {
        wiki.recordPageView(id);
      }
    } finally {
      resolving.value = false;
    }
  }

  async function checkVersion() {
    const id = pageId.value;
    if (!id || resolving.value) return;
    const result = await wiki.checkPageVersion(id);
    if (result.stale) staleUpdate.value = true;
  }

  watch(
    pageId,
    async (id) => {
      staleUpdate.value = false;
      if (!id) return;
      await refreshContent(false);
    },
    { immediate: true }
  );

  function onVisibility() {
    if (document.visibilityState === 'visible') void checkVersion();
  }

  onMounted(() => {
    versionTimer = setInterval(() => void checkVersion(), 45_000);
    document.addEventListener('visibilitychange', onVisibility);
  });

  onUnmounted(() => {
    if (versionTimer) clearInterval(versionTimer);
    document.removeEventListener('visibilitychange', onVisibility);
  });

  function goSpaces() {
    router.push({ name: 'spaces' });
  }

  function goEdit() {
    router.push({ name: 'page-edit', params: { spaceId: spaceId.value, pageId: pageId.value } });
  }

  async function reloadForUpdate() {
    await refreshContent(true);
    window.location.reload();
  }

  return {
    wiki,
    spaceId,
    pageId,
    space,
    page,
    canView,
    canEdit,
    resolving,
    staleUpdate,
    reloadForUpdate,
    goSpaces,
    goEdit,
  };
}
