import { computed, watch } from 'vue';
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

  watch(
    pageId,
    (id) => {
      if (id && page.value && wiki.canViewPage(page.value)) {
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
    goSpaces,
    goEdit,
  };
}
