import { computed, onBeforeUnmount, ref, watch } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { useWikiStore, type PageVisibility, type EditorMode } from '@/stores/wiki';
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
  const editorMode = ref<EditorMode>('rich');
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
  let editorReady = false;
  /** 草稿写入代际：发布成功或重新加载时递增，使在途的自动暂存写草稿作废，防止过期草稿复活 */
  let draftEpoch = 0;
  /** 正文/元数据加载完成后才为 true —— 编辑区据此延迟挂载，避免先以默认模式渲染再切换造成正文丢失 */
  const ready = ref(false);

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

  /**
   * 编辑模式在创建时二选一，此后锁定不可再切换。
   * 富文本（doc）与 Markdown 的渲染并不兼容，二者不能混用；这里只认创建时写入的 editorMode。
   */
  function resolveEditorMode(p: { editorMode?: EditorMode }): EditorMode {
    if (p.editorMode === 'markdown' || p.editorMode === 'rich') return p.editorMode;
    return 'rich';
  }

  async function loadEditor() {
    editorReady = false;
    ready.value = false;
    // 重新加载即进入新的草稿代际：让上一页在途的自动暂存写草稿作废
    draftEpoch++;
    if (!pageId.value) return;
    if (!wiki.getPage(pageId.value)) {
      await wiki.ensurePage(pageId.value);
    }
    const p = wiki.getPage(pageId.value);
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
    editorMode.value = resolveEditorMode({ editorMode: p.editorMode });
    viewerMembers.value = toMembers(p.allowedUserIds.filter((id) => id !== p.editorId));
    editorMembers.value = toMembers([p.editorId, ...(p.editorUserIds ?? [])]);

    const draft = await wiki.loadDraft(pageId.value);
    // 草稿可能来自历史脏数据（例如组件误挂载时写入的空草稿）：正文为空时直接忽略，
    // 否则会把已经加载好的正式正文清空，表现为「重新进编辑页内容消失」。
    if (draft && (draft.content ?? '').trim()) {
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

    try {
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
    } catch {
      // 冲突草稿加载失败不阻塞编辑器
    }

    published.value = false;
    activeTemplateId.value = null;
    editorReady = true;
    ready.value = true;
  }

  function applyTemplate(templateId: string) {
    const tpl = MARKDOWN_TEMPLATES.find((t) => t.id === templateId);
    if (!tpl) return;
    if (content.value.trim() && !window.confirm('将替换当前正文，是否继续？')) return;
    content.value = tpl.content;
    activeTemplateId.value = tpl.id;
  }

  async function collabSave(): Promise<'ok' | 'conflict'> {
    // 双重保险：正文为空且页面本来有正文时拒绝提交，避免误清空
    if (!content.value.trim() && (page.value?.content ?? '').trim()) return 'ok';
    const result = await wiki.saveWikiPageCollab(
      pageId.value,
      baseRevNo.value,
      content.value,
      {
        title: title.value,
        visibility: visibility.value,
        allowedUserIds: parseAllowedIds(),
        editorUserIds: editorMemberIds(),
        editorMode: editorMode.value,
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
    // 发布成功：进入新代际并清除待触发的自动暂存，防止发布后旧快照草稿复活
    draftEpoch++;
    if (draftTimer) {
      clearTimeout(draftTimer);
      draftTimer = null;
    }
    return 'ok';
  }

  async function persistDraft() {
    // 正文为空时不落草稿：空草稿没有任何恢复价值，却会在下次打开时覆盖正式正文。
    if (!content.value.trim()) return { updatedAt: draftSavedAt.value ?? new Date().toISOString() };
    const myEpoch = draftEpoch;
    const { updatedAt } = await wiki.saveDraft(
      pageId.value,
      title.value,
      content.value,
      visibility.value,
      parseAllowedIds()
    );
    // 发布/重新加载已发生：本次在途写入作废。请求可能已落库，主动清理后端过期草稿，
    // 避免下次打开时 loadDraft 用旧草稿覆盖新正文。清理失败不阻塞（幂等、可容忍）。
    if (myEpoch !== draftEpoch) {
      void wiki.deleteDraft(pageId.value).catch(() => {});
      return { updatedAt: draftSavedAt.value ?? new Date().toISOString() };
    }
    draftSavedAt.value = updatedAt;
    hasDraft.value = true;
    return { updatedAt };
  }

  /** 暂存：仅保存本地草稿，不提交正文/不改版本号（发布才提交正文） */
  async function saveDraftNow() {
    try {
      await persistDraft();
    } catch {
      /* ignore */
    }
  }

  function scheduleDraftSave() {
    if (!editorReady) return;
    if (draftTimer) clearTimeout(draftTimer);
    draftTimer = setTimeout(async () => {
      try {
        await persistDraft();
      } catch {
        /* ignore autosave errors */
      }
    }, 800);
  }

  /** 发布：保存正式版并跳转到阅读页（发布并查看） */
  async function publish() {
    // 正文尚未加载完成时不允许发布，否则会把空正文写入正式版
    if (!ready.value) return;
    if (!content.value.trim() && (page.value?.content ?? '').trim()) return;
    const status = await collabSave();
    if (status === 'conflict') return;

    published.value = true;
    if (!route.name?.toString().includes('conflict')) {
      await router.push({ name: 'page', params: { spaceId: spaceId.value, pageId: pageId.value } });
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
    ready,
    title,
    content,
    editorMode,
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
    goBack,
    goToReader,
  };
}
