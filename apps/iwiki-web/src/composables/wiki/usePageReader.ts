import { computed, ref, watch } from 'vue';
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

  watch(
    pageId,
    async (id) => {
      if (!id) return;
      if (!wiki.getPage(id)) {
        resolving.value = true;
        try {
          // 优先整表刷新，保证同空间侧栏树也齐全；失败再单页拉取
          try {
            await wiki.bootstrap();
          } catch {
            /* ignore */
          }
          if (!wiki.getPage(id)) {
            await wiki.ensurePage(id);
          }
        } finally {
          resolving.value = false;
        }
      }
      const p = wiki.getPage(id);
      if (p && wiki.canViewPage(p)) {
        wiki.recordPageView(id);
      }
    },
    { immediate: true }
  );

  function goSpaces() {
    router.push({ name: 'spaces' });
  }

  function goEdit() {
    router.push({ name: 'page-edit', params: { spaceId: spaceId.value, pageId: pageId.value } });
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
    goSpaces,
    goEdit,
  };
}
