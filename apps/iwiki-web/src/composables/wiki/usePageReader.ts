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
  const notFound = ref(false);
  const staleUpdate = ref(false);

  let versionTimer: ReturnType<typeof setInterval> | null = null;

  function markNotFound() {
    notFound.value = true;
  }

  async function refreshContent(force = false) {
    const id = pageId.value;
    const sid = spaceId.value;
    if (!id || !sid) {
      markNotFound();
      return;
    }

    resolving.value = true;
    staleUpdate.value = false;
    notFound.value = false;

    try {
      const loaded = await wiki.loadPageContent(id, { force });
      if (!loaded) {
        markNotFound();
        return;
      }
      if (loaded.spaceId !== sid) {
        // 迁移残留：spaceId 过期但页面真实存在时，校验权限后重定向到真实空间，避免误 404
        const real = wiki.getPage(id);
        if (real && wiki.getSpace(loaded.spaceId) && wiki.canViewPage(real)) {
          router.replace({ name: 'page', params: { spaceId: loaded.spaceId, pageId: id } });
          return;
        }
        markNotFound();
        return;
      }

      const spaceOk = await wiki.loadSpaceTree(sid);
      if (!spaceOk || !wiki.getSpace(sid)) {
        markNotFound();
        return;
      }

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
    if (!id || resolving.value || notFound.value) return;
    const result = await wiki.checkPageVersion(id);
    if (result.stale) staleUpdate.value = true;
  }

  watch(
    [pageId, spaceId],
    async () => {
      staleUpdate.value = false;
      if (!pageId.value || !spaceId.value) {
        markNotFound();
        return;
      }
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
    notFound,
    staleUpdate,
    reloadForUpdate,
    goSpaces,
    goEdit,
  };
}
