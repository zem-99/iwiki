import { defineStore } from 'pinia';
import { computed, ref } from 'vue';

export type AiContext = 'global' | 'search' | 'document';

export const useWikiUiStore = defineStore('wikiUi', () => {
  const searchOpen = ref(false);
  const searchQuery = ref('');
  const aiExpanded = ref(false);
  const aiInlineFocused = ref(false);
  const aiModel = ref('mimo-v2.5-pro');
  const aiPromptSeed = ref(0);
  const aiPromptText = ref('');
  const routeName = ref<string>('spaces');
  const routePageId = ref<string | undefined>();

  const isReadingDoc = computed(
    () => routeName.value === 'page' || routeName.value === 'page-edit'
  );

  const currentPageId = computed(() =>
    isReadingDoc.value ? routePageId.value : undefined
  );

  const aiFloating = computed(() => searchOpen.value || isReadingDoc.value);

  const aiContext = computed((): AiContext => {
    if (searchOpen.value) return 'search';
    if (isReadingDoc.value) return 'document';
    return 'global';
  });

  const aiPlacement = computed(() => (aiFloating.value ? 'float' : 'inline'));

  function syncRoute(name: string | symbol | undefined, pageId?: string) {
    routeName.value = String(name ?? '');
    routePageId.value = pageId;
    searchOpen.value = false;
    searchQuery.value = '';
    if (!isReadingDoc.value) {
      aiExpanded.value = false;
    }
  }

  function openSearch() {
    searchOpen.value = true;
    aiExpanded.value = false;
  }

  function closeSearch() {
    searchOpen.value = false;
    searchQuery.value = '';
  }

  function toggleSearch() {
    if (searchOpen.value) closeSearch();
    else openSearch();
  }

  function toggleAi() {
    aiExpanded.value = !aiExpanded.value;
  }

  function focusAiInline() {
    aiInlineFocused.value = true;
  }

  function blurAiInline() {
    /* 发送后保持展开以显示历史 */
  }

  function suggestAiPrompt(text: string) {
    aiPromptText.value = text;
    aiPromptSeed.value += 1;
    aiInlineFocused.value = true;
  }

  const sidebarMobileOpen = ref(false);

  function openSidebarMobile() {
    sidebarMobileOpen.value = true;
  }

  function closeSidebarMobile() {
    sidebarMobileOpen.value = false;
  }

  function toggleSidebarMobile() {
    sidebarMobileOpen.value = !sidebarMobileOpen.value;
  }

  return {
    searchOpen,
    searchQuery,
    aiExpanded,
    aiInlineFocused,
    aiModel,
    aiPromptSeed,
    aiPromptText,
    aiFloating,
    aiContext,
    aiPlacement,
    currentPageId,
    sidebarMobileOpen,
    syncRoute,
    openSearch,
    closeSearch,
    toggleSearch,
    toggleAi,
    focusAiInline,
    blurAiInline,
    suggestAiPrompt,
    openSidebarMobile,
    closeSidebarMobile,
    toggleSidebarMobile,
  };
});
