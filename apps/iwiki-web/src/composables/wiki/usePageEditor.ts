import { computed, onBeforeUnmount, ref, watch } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { useWikiStore, type PageVisibility } from '@/stores/wiki';
import { MARKDOWN_TEMPLATES } from '@/constants/markdown-templates';
import { formatDraftTime } from '@/utils/format';
import { saveConflictSession } from '@/utils/conflict-session';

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
  const editorMembers = ref<{ id: string; name: string }[]>([]);
  const viewerMembers = ref<{ id: string; name: string }[]>([]);
  const creatorId = computed(() => page.value?.editorId ?? '');
  const draftSavedAt = ref<string | null>(null);
  const published = ref(false);
  const hasDraft = ref(false);
  const activeTemplateId = ref<string | null>(null);
  const baseRevNo = ref(0);

  let draftTimer: ReturnType<typeof setTimeout> | null = null;

  function nameForUser(id: string): string {
    const fromEditors = page.value?.editors?.find((u) => u.id === id)?.name;
    return fromEditors ?? id;
  }

  function toMembers(ids: string[]): { id: string; name: string }[] {
    return [...new Set(ids.filter(Boolean))].map((id) => ({ id, name: nameForUser(id) }));
  }

  function parseAllowedIds() {
    return viewerMembers.value.map((u) => u.id);
  }

  function editorMemberIds() {
    return editorMembers.value.map((u) => u.id).filter((id) => id !== creatorId.value);
  }

  async function loadEditor() {
    const p = page.value;
    if (!p) return;

    try {
      const info = await wiki.loadWikiEditInfo(pageId.value);
      baseRevNo.value = info.baseRevNo;
      title.value = info.title || p.title;
      content.value = info.content;
      visibility.value = p.visibility;
    } catch {
      title.value = p.title;
      content.value = p.content;
      visibility.value = p.visibility;
      baseRevNo.value = 0;
    }
    viewerMembers.value = toMembers(p.allowedUserIds.filter((id) => id !== p.editorId));
    editorMembers.value = toMembers([p.editorId, ...(p.editorUserIds ?? [])]);

    const draft = await wiki.loadDraft(pageId.value);
    if (draft) {
      title.value = draft.title;
      content.value = draft.content;
      visibility.value = draft.visibility;
      viewerMembers.value = toMembers(draft.allowedUserIds.filter((id) => id !== p.editorId));
      hasDraft.value = true;
      draftSavedAt.value = draft.updatedAt;
    } else {
      hasDraft.value = false;
      draftSavedAt.value = null;
    }

    const pending = await wiki.getWikiConflictDraft(pageId.value);
    if (pending) {
      saveConflictSession({
        pageId: pageId.value,
        spaceId: spaceId.value,
        baseRevNo: pending.baseRevNo,
        mergedDraft: pending.mergedDraft,
        title: title.value,
        visibility: visibility.value,
        allowedUserIds: parseAllowedIds(),
      });
      await router.push({
        name: 'page-conflict',
        params: { spaceId: spaceId.value, pageId: pageId.value },
      });
      return;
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

  async function collabSave(): Promise<'ok' | 'conflict'> {
    const result = await wiki.saveWikiPageCollab(
      pageId.value,
      baseRevNo.value,
      content.value,
      {
        title: title.value,
        visibility: visibility.value,
        allowedUserIds: parseAllowedIds(),
        editorUserIds: editorMemberIds(),
      }
    );

    if (result.conflict) {
      saveConflictSession({
        pageId: pageId.value,
        spaceId: spaceId.value,
        baseRevNo: baseRevNo.value,
        mergedDraft: result.mergedDraft,
        title: title.value,
        visibility: visibility.value,
        allowedUserIds: parseAllowedIds(),
      });
      await router.push({
        name: 'page-conflict',
        params: { spaceId: spaceId.value, pageId: pageId.value },
      });
      return 'conflict';
    }

    baseRevNo.value = result.newRevNo;
    hasDraft.value = false;
    draftSavedAt.value = new Date().toISOString();
    return 'ok';
  }

  async function saveDraftNow() {
    const status = await collabSave();
    if (status === 'ok') {
      await wiki.saveDraft(
        pageId.value,
        title.value,
        content.value,
        visibility.value,
        parseAllowedIds()
      );
    }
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
    const status = await collabSave();
    if (status === 'conflict') return;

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
    if (!route.name?.toString().includes('conflict')) {
      router.push({ name: 'page', params: { spaceId: spaceId.value, pageId: pageId.value } });
    }
  }

  function goBack() {
    router.back();
  }

  function goToReader() {
    router.push({ name: 'page', params: { spaceId: spaceId.value, pageId: pageId.value } });
  }

  watch(pageId, loadEditor, { immediate: true });
  watch([title, content, visibility, viewerMembers, editorMembers], scheduleDraftSave, {
    deep: true,
  });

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
    editorMembers,
    viewerMembers,
    creatorId,
    draftSavedAt,
    published,
    hasDraft,
    baseRevNo,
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
