import { computed, ref } from 'vue';
import { useRouter } from 'vue-router';
import { useWikiStore } from '@/stores/wiki';
import type { PageVisibility } from '@/stores/wiki';
import type { TreeContextMenuItem, TreeContextTarget } from '@/composables/wiki/tree-context-types';

export function useWikiTreeContextMenu() {
  const router = useRouter();
  const wiki = useWikiStore();

  const menuOpen = ref(false);
  const menuX = ref(0);
  const menuY = ref(0);
  const menuItems = ref<TreeContextMenuItem[]>([]);
  const target = ref<TreeContextTarget | null>(null);

  const showCreateSpace = ref(false);
  const newSpaceName = ref('');
  const createSpaceParentId = ref<string | null>(null);
  /** 无 parent = 管理员新建顶级共享空间 */
  const createSpaceAsRoot = ref(false);

  const showRenameSpace = ref(false);
  const renameSpaceId = ref('');
  const renameSpaceName = ref('');

  const showRenamePage = ref(false);
  const renamePageId = ref('');
  const renamePageTitle = ref('');

  const showPublish = ref(false);
  const publishPageId = ref('');
  const publishFromSpaceId = ref('');
  const publishTargetSpaceId = ref('');
  const publishVisibility = ref<PageVisibility>('public');

  const sharedSpaces = computed(() => wiki.getSharedSpaces());

  const createSpaceParentLabel = computed(() => {
    if (createSpaceAsRoot.value) return '';
    if (!createSpaceParentId.value) return '';
    return wiki.getSpace(createSpaceParentId.value)?.name ?? '';
  });

  function buildMenuItems(t: TreeContextTarget): TreeContextMenuItem[] {
    const items: TreeContextMenuItem[] = [];

    if (t.kind === 'root') {
      if (wiki.isPlatformAdmin) {
        items.push({ id: 'create-root-space', label: '新建共享空间' });
      }
      return items;
    }

    if (t.kind === 'space' && t.spaceId) {
      const space = wiki.getSpace(t.spaceId);
      if (!space) return items;

      if (wiki.canViewSpace(space)) {
        items.push({ id: 'create-page-rich', label: '新建富文本文档' });
        items.push({ id: 'create-page-md', label: '新建 Markdown 文档' });
      }

      if (wiki.canCreateSubSpace(space)) {
        items.push({ id: 'create-sub-space', label: '新建子空间' });
      }

      if (wiki.canManageSpace(space)) {
        items.push({ id: 'rename-space', label: '重命名' });
      }

      if (wiki.canDeleteSpace(space)) {
        items.push({ id: 'delete-space', label: '删除空间', danger: true });
      }
      return items;
    }

    if (t.kind === 'page' && t.spaceId && t.pageId) {
      const page = wiki.getPage(t.pageId);
      if (!page) return items;

      items.push({ id: 'open-page', label: '打开' });

      if (wiki.canEditPage(page)) {
        items.push({ id: 'rename-page', label: '重命名' });
      }

      if (t.isPersonal && page.editorId === wiki.currentUser.id) {
        items.push({ id: 'publish-page', label: '发布到空间…' });
      }

      if (wiki.canDeletePage(page)) {
        items.push({ id: 'delete-page', label: '删除', danger: true });
      }
    }

    return items;
  }

  function openMenu(e: MouseEvent, t: TreeContextTarget) {
    e.preventDefault();
    e.stopPropagation();
    const items = buildMenuItems(t);
    if (!items.length) return;
    target.value = t;
    menuItems.value = items;
    menuX.value = e.clientX;
    menuY.value = e.clientY;
    menuOpen.value = true;
  }

  function closeMenu() {
    menuOpen.value = false;
    target.value = null;
  }

  async function createPageInSpace(
    spaceId: string,
    parentId: string | null = null,
    editorMode: 'rich' | 'markdown' = 'rich'
  ) {
    try {
      const pageId = await wiki.createPage(
        spaceId,
        '未命名文档',
        parentId,
        undefined,
        [],
        '',
        [],
        editorMode
      );
      await router.push({
        name: 'page-edit',
        params: { spaceId, pageId },
        query: { new: '1', mode: editorMode },
      });
    } catch (e) {
      window.alert(e instanceof Error ? e.message : '创建文档失败');
    }
  }

  async function handleMenuSelect(id: string) {
    const t = target.value;

    if (id === 'publish-page' && t?.pageId) {
      publishPageId.value = t.pageId;
      publishFromSpaceId.value = t.spaceId ?? '';
      publishTargetSpaceId.value = sharedSpaces.value[0]?.id ?? '';
      publishVisibility.value = 'public';
      closeMenu();
      showPublish.value = true;
      return;
    }

    if (id === 'rename-space' && t?.spaceId) {
      const space = wiki.getSpace(t.spaceId);
      if (!space || !wiki.canManageSpace(space)) return;
      renameSpaceId.value = space.id;
      renameSpaceName.value = space.name;
      closeMenu();
      showRenameSpace.value = true;
      return;
    }

    if (id === 'rename-page' && t?.pageId) {
      const page = wiki.getPage(t.pageId);
      if (!page || !wiki.canEditPage(page)) return;
      renamePageId.value = page.id;
      renamePageTitle.value = page.title;
      closeMenu();
      showRenamePage.value = true;
      return;
    }

    closeMenu();
    if (!t) return;

    if (id === 'create-root-space') {
      createSpaceAsRoot.value = true;
      createSpaceParentId.value = null;
      newSpaceName.value = '';
      showCreateSpace.value = true;
      return;
    }

    if (id === 'create-sub-space' && t.spaceId) {
      createSpaceAsRoot.value = false;
      createSpaceParentId.value = t.spaceId;
      newSpaceName.value = '';
      showCreateSpace.value = true;
      return;
    }

    if (id === 'create-page-rich' && t.spaceId) {
      await createPageInSpace(t.spaceId, null, 'rich');
      return;
    }

    if (id === 'create-page-md' && t.spaceId) {
      await createPageInSpace(t.spaceId, null, 'markdown');
      return;
    }

    if (id === 'create-page' && t.spaceId) {
      await createPageInSpace(t.spaceId, null, 'rich');
      return;
    }

    if (id === 'open-page' && t.spaceId && t.pageId) {
      await router.push({ name: 'page', params: { spaceId: t.spaceId, pageId: t.pageId } });
      return;
    }

    if (id === 'delete-space' && t.spaceId) {
      const space = wiki.getSpace(t.spaceId);
      if (!space || !wiki.canDeleteSpace(space)) return;
      if (!confirm(`确定删除空间「${space.name}」？需先清空其下子空间与文档。`)) return;
      try {
        await wiki.deleteSpace(t.spaceId);
      } catch (e) {
        window.alert(e instanceof Error ? e.message : '删除失败');
        return;
      }
      const route = router.currentRoute.value;
      if (route.params.spaceId === t.spaceId) {
        await router.push({ name: 'spaces' });
      }
      return;
    }

    if (id === 'delete-page' && t.pageId) {
      const page = wiki.getPage(t.pageId);
      if (!page || !wiki.canDeletePage(page)) return;
      const hasChildren = wiki.getPagesBySpace(page.spaceId).some((p) => p.parentId === page.id);
      const suffix = hasChildren ? '（含子文档）' : '';
      if (!confirm(`确定删除「${page.title}」${suffix}？`)) return;
      try {
        await wiki.deletePage(t.pageId);
      } catch (e) {
        window.alert(e instanceof Error ? e.message : '删除失败');
        return;
      }
      if (routeIsCurrentPage(t.spaceId, t.pageId)) {
        await router.push({ name: 'spaces' });
      }
    }
  }

  function routeIsCurrentPage(spaceId?: string, pageId?: string) {
    const route = router.currentRoute.value;
    return route.params.spaceId === spaceId && route.params.pageId === pageId;
  }

  async function submitCreateSpace() {
    const name = newSpaceName.value.trim();
    if (!name) return;

    if (createSpaceAsRoot.value) {
      if (!wiki.isPlatformAdmin) return;
      await wiki.createSpace(name, '');
    } else {
      if (!createSpaceParentId.value) return;
      const parent = wiki.getSpace(createSpaceParentId.value);
      if (!parent || !wiki.canCreateSubSpace(parent)) return;
      await wiki.createSpace(name, '', createSpaceParentId.value);
    }

    showCreateSpace.value = false;
    newSpaceName.value = '';
    createSpaceParentId.value = null;
    createSpaceAsRoot.value = false;
  }

  async function submitRenameSpace() {
    const name = renameSpaceName.value.trim();
    if (!name || !renameSpaceId.value) return;
    try {
      await wiki.updateSpace(renameSpaceId.value, { name });
      showRenameSpace.value = false;
      renameSpaceId.value = '';
      renameSpaceName.value = '';
    } catch (e) {
      window.alert(e instanceof Error ? e.message : '重命名失败');
    }
  }

  async function submitRenamePage() {
    const title = renamePageTitle.value.trim();
    if (!title || !renamePageId.value) return;
    try {
      await wiki.renamePage(renamePageId.value, title);
      showRenamePage.value = false;
      renamePageId.value = '';
      renamePageTitle.value = '';
    } catch (e) {
      window.alert(e instanceof Error ? e.message : '重命名失败');
    }
  }

  async function submitPublish() {
    if (!publishPageId.value || !publishTargetSpaceId.value) return;
    await wiki.publishPageToSpace(
      publishPageId.value,
      publishTargetSpaceId.value,
      publishVisibility.value
    );
    showPublish.value = false;
    if (routeIsCurrentPage(publishFromSpaceId.value, publishPageId.value)) {
      await router.push({
        name: 'page',
        params: { spaceId: publishTargetSpaceId.value, pageId: publishPageId.value },
      });
    }
    publishPageId.value = '';
    publishFromSpaceId.value = '';
  }

  return {
    menuOpen,
    menuX,
    menuY,
    menuItems,
    openMenu,
    closeMenu,
    handleMenuSelect,
    showCreateSpace,
    newSpaceName,
    createSpaceParentLabel,
    createSpaceAsRoot,
    submitCreateSpace,
    showRenameSpace,
    renameSpaceName,
    submitRenameSpace,
    showRenamePage,
    renamePageTitle,
    submitRenamePage,
    showPublish,
    publishTargetSpaceId,
    publishVisibility,
    sharedSpaces,
    submitPublish,
  };
}
