import { computed, onBeforeUnmount, ref, watch } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { useWikiStore, type PageVisibility } from '@/stores/wiki';
import { MARKDOWN_TEMPLATES } from '@/constants/markdown-templates';
import { formatDraftTime } from '@/utils/format';

const VISIBILITY_OPTIONS: PageVisibility[] = ['public', 'private', 'restricted'];

export function usePageEditor() {
  const route = useRoute();
  const router = useRouter();
  const wiki = useWikiStore();

  const pageId = computed(() => route.params.pageId as string);
  const spaceId = computed(() => route.params.spaceId as string);
  const page = computed(() => wiki.getPage(pageId.value));
  const space = computed(() => wiki.getSpace(spaceId.value));
  const canEdit = computed(() => (page.value ? wiki.canEditPage(page.value) : false));
  const isNew = computed(() => route.query.new === '1');

  const title = ref('');
  const content = ref('');
  const visibility = ref<PageVisibility>('public');
  const allowedUsers = ref('');
  const draftSavedAt = ref<string | null>(null);
  const published = ref(false);
  const hasDraft = ref(false);
  const activeTemplateId = ref<string | null>(null);

  let draftTimer: ReturnType<typeof setTimeout> | null = null;

  function parseAllowedIds() {
    return allowedUsers.value
      .split(/[,，\s]+/)
      .map((s) => s.trim())
      .filter(Boolean);
  }

  async function loadEditor() {
    const p = page.value;
    if (!p) return;
    const draft = await wiki.loadDraft(pageId.value);
    if (draft) {
      title.value = draft.title;
      content.value = draft.content;
      visibility.value = draft.visibility;
      allowedUsers.value = draft.allowedUserIds.join(', ');
      hasDraft.value = true;
      draftSavedAt.value = draft.updatedAt;
    } else {
      title.value = p.title;
      content.value = p.content;
      visibility.value = p.visibility;
      allowedUsers.value = p.allowedUserIds.join(', ');
      hasDraft.value = false;
      draftSavedAt.value = null;
    }
    published.value = false;
    activeTemplateId.value = null;
  }

  function applyTemplate(templateId: string) {
    const tpl = MARKDOWN_TEMPLATES.find((t) => t.id === templateId);
    if (!tpl) return;
    if (content.value.trim() && !window.confirm('将替换当前正文，是否继续？')) return;
    content.value = tpl.content;
    activeTemplateId.value = tpl.id;
  }

  async function saveDraftNow() {
    const { updatedAt } = await wiki.saveDraft(
      pageId.value,
      title.value,
      content.value,
      visibility.value,
      parseAllowedIds()
    );
    draftSavedAt.value = updatedAt;
    hasDraft.value = true;
  }

  function scheduleDraftSave() {
    if (draftTimer) clearTimeout(draftTimer);
    draftTimer = setTimeout(async () => {
      try {
        const { updatedAt } = await wiki.saveDraft(
          pageId.value,
          title.value,
          content.value,
          visibility.value,
          parseAllowedIds()
        );
        draftSavedAt.value = updatedAt;
        hasDraft.value = true;
      } catch {
        /* ignore autosave errors */
      }
    }, 800);
  }

  async function publish() {
    await wiki.publishPage(
      pageId.value,
      title.value,
      content.value,
      visibility.value,
      parseAllowedIds()
    );
    hasDraft.value = false;
    published.value = true;
    if (isNew.value) {
      await router.replace({
        name: 'page-edit',
        params: { spaceId: spaceId.value, pageId: pageId.value },
      });
    }
    setTimeout(() => {
      published.value = false;
    }, 2000);
  }

  async function publishAndBack() {
    await publish();
    router.push({ name: 'page', params: { spaceId: spaceId.value, pageId: pageId.value } });
  }

  function goBack() {
    router.back();
  }

  function goToReader() {
    router.push({ name: 'page', params: { spaceId: spaceId.value, pageId: pageId.value } });
  }

  watch(pageId, loadEditor, { immediate: true });
  watch([title, content, visibility, allowedUsers], scheduleDraftSave);

  onBeforeUnmount(() => {
    if (draftTimer) clearTimeout(draftTimer);
  });

  return {
    wiki,
    page,
    space,
    spaceId,
    pageId,
    canEdit,
    isNew,
    title,
    content,
    visibility,
    allowedUsers,
    draftSavedAt,
    published,
    hasDraft,
    activeTemplateId,
    markdownTemplates: MARKDOWN_TEMPLATES,
    visibilityOptions: VISIBILITY_OPTIONS,
    formatDraftTime,
    applyTemplate,
    saveDraftNow,
    publish,
    publishAndBack,
    goBack,
    goToReader,
  };
}
