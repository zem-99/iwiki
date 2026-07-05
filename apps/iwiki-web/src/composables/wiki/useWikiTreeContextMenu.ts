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

  const showPublish = ref(false);
  const publishPageId = ref('');
  const publishFromSpaceId = ref('');
  const publishTargetSpaceId = ref('');
  const publishVisibility = ref<PageVisibility>('public');

  const sharedSpaces = computed(() => wiki.getSharedSpaces());

  const createSpaceParentLabel = computed(() => {
    if (!createSpaceParentId.value) return '';
    return wiki.getSpace(createSpaceParentId.value)?.name ?? '';
  });

  function buildMenuItems(t: TreeContextTarget): TreeContextMenuItem[] {
    const items: TreeContextMenuItem[] = [];

    if (t.kind === 'root') {
      return items;
    }

    if (t.kind === 'space' && t.spaceId) {
      const space = wiki.getSpace(t.spaceId);
      if (!space) return items;

      if (wiki.canViewSpace(space)) {
        items.push({ id: 'create-page', label: '新建文档' });
      }

      if (wiki.canCreateSubSpace(space)) {
        items.push({ id: 'create-sub-space', label: '新建子空间' });
      }
      return items;
    }

    if (t.kind === 'page' && t.spaceId && t.pageId) {
      const page = wiki.getPage(t.pageId);
      if (!page) return items;

      items.push({ id: 'open-page', label: '打开' });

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

  async function createPageInSpace(spaceId: string, parentId: string | null = null) {
    const pageId = await wiki.createPage(spaceId, '未命名文档', parentId);
    await router.push({
      name: 'page-edit',
      params: { spaceId, pageId },
      query: { new: '1' },
    });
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

    closeMenu();
    if (!t) return;

    if (id === 'create-sub-space' && t.spaceId) {
      createSpaceParentId.value = t.spaceId;
      newSpaceName.value = '';
      showCreateSpace.value = true;
      return;
    }

    if (id === 'create-page' && t.spaceId) {
      await createPageInSpace(t.spaceId);
      return;
    }

    if (id === 'open-page' && t.spaceId && t.pageId) {
      await router.push({ name: 'page', params: { spaceId: t.spaceId, pageId: t.pageId } });
      return;
    }

    if (id === 'delete-page' && t.pageId) {
      const page = wiki.getPage(t.pageId);
      if (!page || !wiki.canDeletePage(page)) return;
      const hasChildren = wiki
        .getPagesBySpace(page.spaceId)
        .some((p) => p.parentId === page.id);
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
    if (!name || !createSpaceParentId.value) return;
    const parent = wiki.getSpace(createSpaceParentId.value);
    if (!parent || !wiki.canCreateSubSpace(parent)) return;

    await wiki.createSpace(name, '', createSpaceParentId.value);
    showCreateSpace.value = false;
    newSpaceName.value = '';
    createSpaceParentId.value = null;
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
    submitCreateSpace,
    showPublish,
    publishTargetSpaceId,
    publishVisibility,
    sharedSpaces,
    submitPublish,
  };
}
