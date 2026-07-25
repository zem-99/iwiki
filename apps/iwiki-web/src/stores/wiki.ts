import { defineStore } from 'pinia';
import { computed, ref } from 'vue';
import type { TreeNode } from '@sse/ui';
import { api, getToken } from '@/services/api';

export type PageVisibility = 'public' | 'private' | 'restricted';

export interface WikiPage {
  id: string;
  spaceId: string;
  parentId: string | null;
  title: string;
  content: string;
  updatedAt: string;
  editor: string;
  editorId: string;
  visibility: PageVisibility;
  allowedUserIds: string[];
  editorUserIds?: string[];
  editors?: { id: string; name: string }[];
  viewCount: number;
  locked?: boolean;
}

export interface WikiSpace {
  id: string;
  name: string;
  description: string;
  updatedAt: string;
  visibility: PageVisibility;
  allowedUserIds: string[];
  ownerId?: string;
  isPersonal?: boolean;
  parentId?: string | null;
  /** @deprecated 内部字段 */
  teamId?: string;
}

export type AccessRequestType = 'view' | 'edit';

export interface AccessRequest {
  id: string;
  type: AccessRequestType;
  message: string;
  pageId: string;
  pageTitle: string;
  pageVisibility: PageVisibility;
  spaceId: string;
  spaceName: string;
  userId: string;
  userName: string;
  approverId: string;
  approverName: string;
  status: 'pending' | 'approved' | 'rejected';
  createdAt: string;
  lastNotifiedAt?: string | null;
  approvalPath: string;
  pagePath: string;
}

export interface PageApprover {
  id: string;
  name: string;
  hasEmail: boolean;
  roles: ('creator' | 'admin')[];
}

export interface ReadRecord {
  pageId: string;
  spaceId: string;
  readAt: string;
}

export interface WikiUser {
  id: string;
  name: string;
  email?: string;
  avatarUrl?: string;
  oauthId?: string;
  isPlatformAdmin?: boolean;
}

export interface PageDraft {
  pageId: string;
  userId: string;
  title: string;
  content: string;
  visibility: PageVisibility;
  allowedUserIds: string[];
  updatedAt: string;
}

function buildTree(pages: WikiPage[], parentId: string | null = null): TreeNode[] {
  return pages
    .filter((p) => p.parentId === parentId)
    .map((p) => ({
      id: p.id,
      label: p.title,
      children: buildTree(pages, p.id),
    }));
}

export const useWikiStore = defineStore('wiki', () => {
  const loading = ref(false);
  const error = ref<string | null>(null);
  const initialized = ref(false);

  const isPlatformAdmin = ref(false);
  const currentUser = ref<WikiUser>({ id: '', name: '' });
  const spaces = ref<WikiSpace[]>([]);
  const pages = ref<WikiPage[]>([]);
  const myAccessRequests = ref<AccessRequest[]>([]);
  const pendingApprovals = ref<AccessRequest[]>([]);
  const allUsers = ref<WikiUser[]>([]);
  const recentReadCache = ref<{ record: ReadRecord; page: WikiPage; space: WikiSpace }[]>([]);
  const grantedPageIds = ref<string[]>([]);
  const pendingRequestPageIds = ref<Set<string>>(new Set());

  function reset() {
    initialized.value = false;
    loading.value = false;
    error.value = null;
    currentUser.value = { id: '', name: '' };
    isPlatformAdmin.value = false;
    spaces.value = [];
    pages.value = [];
    grantedPageIds.value = [];
    pendingRequestPageIds.value = new Set();
    myAccessRequests.value = [];
    pendingApprovals.value = [];
    recentReadCache.value = [];
    allUsers.value = [];
  }

  async function bootstrap() {
    if (!getToken()) {
      initialized.value = false;
      return;
    }
    loading.value = true;
    error.value = null;
    try {
      const data = await api.bootstrap();
      currentUser.value = data.user;
      isPlatformAdmin.value = Boolean(data.user.isPlatformAdmin);
      spaces.value = data.spaces;
      pages.value = data.pages;
      grantedPageIds.value = data.grantedPageIds;
      pendingRequestPageIds.value = new Set(data.pendingRequestPageIds ?? []);
      initialized.value = true;
      await refreshRecentRead();
      await loadMyAccessRequests();
    } catch (e) {
      error.value = e instanceof Error ? e.message : '加载失败';
      throw e;
    } finally {
      loading.value = false;
    }
  }

  async function refreshRecentRead() {
    try {
      const { records } = await api.getRecentRead();
      recentReadCache.value = records;
    } catch {
      recentReadCache.value = [];
    }
  }

  function getSpace(id: string) {
    return spaces.value.find((s) => s.id === id);
  }

  function getPagesBySpace(spaceId: string) {
    return pages.value.filter((p) => p.spaceId === spaceId);
  }

  /** 递归收集空间及其全部子空间 ID（仅含当前用户可见的子空间） */
  function collectDescendantSpaceIds(spaceId: string): string[] {
    const ids = [spaceId];
    for (const child of getChildSpaces(spaceId)) {
      ids.push(...collectDescendantSpaceIds(child.id));
    }
    return ids;
  }

  /** 空间及其子空间内的全部文档 */
  function getPagesBySpaceRecursive(spaceId: string) {
    const spaceIds = new Set(collectDescendantSpaceIds(spaceId));
    return pages.value.filter((p) => spaceIds.has(p.spaceId));
  }

  function countViewablePagesBySpaceRecursive(spaceId: string) {
    return getPagesBySpaceRecursive(spaceId).filter((p) => canViewPage(p)).length;
  }

  function getPage(pageId: string) {
    return pages.value.find((p) => p.id === pageId);
  }

  function getTree(spaceId: string) {
    return buildTree(
      getPagesBySpace(spaceId).filter((p) => canViewPage(p) || p.locked)
    );
  }

  function isPersonalSpace(space: WikiSpace) {
    return Boolean(
      space.isPersonal ||
        space.id.startsWith('space-personal-') ||
        space.description === '个人私密文稿'
    );
  }

  function getPersonalSpace() {
    return spaces.value.find(
      (s) => isPersonalSpace(s) && s.ownerId === currentUser.value.id
    );
  }

  function getSharedSpaces() {
    return spaces.value.filter((s) => !isPersonalSpace(s) && wikiCanViewSpace(s));
  }

  function getRootSharedSpaces() {
    return getSharedSpaces().filter((s) => !s.parentId);
  }

  function getChildSpaces(parentId: string) {
    return spaces.value.filter((s) => s.parentId === parentId && wikiCanViewSpace(s));
  }

  function canCreateSubSpace(space: WikiSpace, userId = currentUser.value.id): boolean {
    if (!canViewSpace(space, userId)) return false;
    if (isPersonalSpace(space)) return space.ownerId === userId;
    return isPlatformAdmin.value;
  }

  function wikiCanViewSpace(space: WikiSpace, userId = currentUser.value.id) {
    return canViewSpace(space, userId);
  }

  function canViewSpace(space: WikiSpace, userId = currentUser.value.id): boolean {
    if (isPersonalSpace(space)) return space.ownerId === userId;
    if (isPlatformAdmin.value) return true;
    if (space.visibility === 'public') return true;
    if (space.visibility === 'private') return space.allowedUserIds.includes(userId);
    if (space.visibility === 'restricted') return space.allowedUserIds.includes(userId);
    return false;
  }

  function canViewPage(page: WikiPage, userId = currentUser.value.id): boolean {
    const space = getSpace(page.spaceId);
    if (space && isPersonalSpace(space) && space.ownerId !== userId) return false;
    if (!space || !canViewSpace(space, userId)) return false;
    if (isPlatformAdmin.value && space && !isPersonalSpace(space)) return true;
    if (page.editorId === userId) return true;
    if (page.visibility === 'public') return true;
    if (page.visibility === 'private') return page.allowedUserIds.includes(userId);
    if (page.visibility === 'restricted') {
      return page.allowedUserIds.includes(userId) || grantedPageIds.value.includes(page.id);
    }
    return false;
  }

  function canEditPage(page: WikiPage, userId = currentUser.value.id): boolean {
    const space = getSpace(page.spaceId);
    if (!space || !canViewSpace(space, userId)) return false;
    if (page.editorId === userId) return true;
    if (page.editorUserIds?.includes(userId)) return true;
    if (isPlatformAdmin.value) return true;
    return false;
  }

  function canDeletePage(page: WikiPage, userId = currentUser.value.id): boolean {
    const space = getSpace(page.spaceId);
    if (space && isPersonalSpace(space) && space.ownerId !== userId) return false;
    if (isPlatformAdmin.value) return true;
    if (!space || !canViewSpace(space, userId)) return false;
    return page.editorId === userId;
  }

  function getMyDocuments(userId = currentUser.value.id) {
    return pages.value
      .filter((p) => p.editorId === userId)
      .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  }

  async function loadUsers() {
    if (!isPlatformAdmin.value) {
      allUsers.value = [];
      return [];
    }
    const { users } = await api.listUsers();
    allUsers.value = users;
    return users;
  }

  function getAccessiblePages(userId = currentUser.value.id) {
    return pages.value.filter((p) => canViewPage(p, userId));
  }

  function hasPendingRequest(pageId: string) {
    return pendingRequestPageIds.value.has(pageId);
  }

  async function requestAccess(
    pageId: string,
    options: { type?: AccessRequestType; message?: string } = {}
  ) {
    const { request } = await api.requestAccess(pageId, options);
    upsertAccessRequest(request);
    if (request.type !== 'edit') pendingRequestPageIds.value.add(pageId);
    return request;
  }

  async function remindAccessRequest(requestId: string, approverIds?: string[]) {
    const { sentTo, request } = await api.remindAccessRequest(requestId, approverIds);
    upsertAccessRequest(request);
    return sentTo;
  }

  async function loadPageApprovers(pageId: string) {
    const { approvers } = await api.getPageApprovers(pageId);
    return approvers;
  }

  function upsertAccessRequest(request: AccessRequest) {
    const idx = myAccessRequests.value.findIndex((r) => r.id === request.id);
    if (idx >= 0) myAccessRequests.value[idx] = request;
    else myAccessRequests.value.unshift(request);
  }

  async function loadMyAccessRequests() {
    try {
      const { requests } = await api.getMyAccessRequests();
      myAccessRequests.value = requests;
      pendingRequestPageIds.value = new Set(
        requests
          .filter((r) => r.status === 'pending' && r.type !== 'edit')
          .map((r) => r.pageId)
      );
    } catch {
      myAccessRequests.value = [];
    }
  }

  async function loadPendingApprovals() {
    try {
      const { requests } = await api.getPendingApprovals();
      pendingApprovals.value = requests;
    } catch {
      pendingApprovals.value = [];
    }
  }

  async function approveAccessRequest(requestId: string) {
    const { request } = await api.approveAccessRequest(requestId);
    upsertAccessRequest(request);
    pendingApprovals.value = pendingApprovals.value.filter((r) => r.id !== requestId);
    return request;
  }

  async function rejectAccessRequest(requestId: string) {
    const { request } = await api.rejectAccessRequest(requestId);
    upsertAccessRequest(request);
    pendingApprovals.value = pendingApprovals.value.filter((r) => r.id !== requestId);
    return request;
  }

  function getAccessRequestForPage(pageId: string) {
    return myAccessRequests.value.find(
      (r) => r.pageId === pageId && r.status === 'pending' && r.type !== 'edit'
    );
  }

  function getEditRequestForPage(pageId: string) {
    return myAccessRequests.value.find(
      (r) => r.pageId === pageId && r.type === 'edit' && r.status === 'pending'
    );
  }

  async function recordPageView(pageId: string) {
    const page = getPage(pageId);
    if (!page || !canViewPage(page)) return;
    try {
      const { viewCount } = await api.recordView(pageId);
      page.viewCount = viewCount;
      await refreshRecentRead();
    } catch {
      /* ignore */
    }
  }

  function getRecentRead(limit = 10) {
    return recentReadCache.value.slice(0, limit);
  }

  const hotPages = computed(() =>
    [...getAccessiblePages()].sort((a, b) => b.viewCount - a.viewCount).slice(0, 8)
  );

  function upsertPage(page: WikiPage) {
    const idx = pages.value.findIndex((p) => p.id === page.id);
    if (idx >= 0) pages.value[idx] = page;
    else pages.value.push(page);
  }

  function upsertSpace(space: WikiSpace) {
    const idx = spaces.value.findIndex((s) => s.id === space.id);
    if (idx >= 0) spaces.value[idx] = space;
    else spaces.value.push(space);
  }

  /** 本地缓存没有时，按 id 拉取并写入 store（CodeWiki 刚生成等场景） */
  async function ensurePage(pageId: string) {
    const existing = getPage(pageId);
    if (existing) return existing;
    try {
      const { page, space } = await api.getPage(pageId);
      upsertSpace(space);
      upsertPage(page);
      return page;
    } catch {
      return undefined;
    }
  }

  async function updatePage(
    pageId: string,
    title: string,
    content: string,
    visibility?: PageVisibility,
    allowedUserIds?: string[]
  ) {
    const page = getPage(pageId);
    if (!page) return;
    const { page: updated } = await api.updatePage(pageId, {
      title,
      content,
      visibility: visibility ?? page.visibility,
      allowedUserIds: allowedUserIds ?? page.allowedUserIds,
    });
    upsertPage(updated);
  }

  async function publishPage(
    pageId: string,
    title: string,
    content: string,
    visibility: PageVisibility,
    allowedUserIds: string[],
    baseRevNo: number
  ) {
    const result = await api.saveWikiPage(pageId, {
      baseRevNo,
      draftContent: content,
      title,
      visibility,
      allowedUserIds,
    });
    if (result.conflict) {
      return {
        conflict: true as const,
        mergedDraft: result.data!.mergedDraft,
        conflictList: result.data!.conflictList,
      };
    }
    if (result.page) upsertPage(result.page);
    return { conflict: false as const, newRevNo: result.newRevNo! };
  }

  async function loadWikiEditInfo(pageId: string) {
    const { data } = await api.getWikiPageEditInfo(pageId);
    return data;
  }

  async function saveWikiPageCollab(
    pageId: string,
    baseRevNo: number,
    draftContent: string,
    meta?: {
      title?: string;
      visibility?: PageVisibility;
      allowedUserIds?: string[];
      editorUserIds?: string[];
    }
  ) {
    const result = await api.saveWikiPage(pageId, {
      baseRevNo,
      draftContent,
      title: meta?.title,
      visibility: meta?.visibility,
      allowedUserIds: meta?.allowedUserIds,
      editorUserIds: meta?.editorUserIds,
    });
    if (result.conflict) {
      return {
        conflict: true as const,
        mergedDraft: result.data!.mergedDraft,
        conflictList: result.data!.conflictList,
      };
    }
    if (result.page) upsertPage(result.page);
    return { conflict: false as const, newRevNo: result.newRevNo! };
  }

  async function getWikiConflictDraft(pageId: string) {
    const { data } = await api.getWikiConflictDraft(pageId);
    return data;
  }

  async function resolveWikiConflict(
    pageId: string,
    finalContent: string,
    meta?: { title?: string; visibility?: PageVisibility; allowedUserIds?: string[] }
  ) {
    const { page, newRevNo } = await api.resolveWikiConflict(pageId, {
      finalContent,
      title: meta?.title,
      visibility: meta?.visibility,
      allowedUserIds: meta?.allowedUserIds,
    });
    upsertPage(page);
    return newRevNo;
  }

  async function saveDraft(
    pageId: string,
    title: string,
    content: string,
    visibility: PageVisibility,
    allowedUserIds: string[]
  ) {
    return api.saveDraft(pageId, { title, content, visibility, allowedUserIds });
  }

  async function loadDraft(pageId: string) {
    const { draft } = await api.getDraft(pageId);
    return draft;
  }

  async function createSpace(name: string, description = '', parentId?: string | null) {
    const { space } = await api.createSpace({ name, description, parentId: parentId ?? undefined });
    spaces.value.push(space);
    return space.id;
  }

  async function createPage(
    spaceId: string,
    title: string,
    parentId: string | null = null,
    visibility?: PageVisibility,
    allowedUserIds: string[] = [],
    content = '',
    editorUserIds: string[] = []
  ) {
    const space = getSpace(spaceId);
    const vis = visibility ?? (space?.isPersonal ? 'private' : 'public');
    const { page } = await api.createPage({
      spaceId,
      title,
      parentId,
      visibility: vis,
      allowedUserIds,
      editorUserIds,
      content,
    });
    pages.value.push(page);
    return page.id;
  }

  async function deletePage(pageId: string) {
    const page = getPage(pageId);
    const space = page ? getSpace(page.spaceId) : undefined;
    const othersPersonal =
      space &&
      isPersonalSpace(space) &&
      space.ownerId !== currentUser.value.id;

    if (isPlatformAdmin.value && !othersPersonal) {
      await api.deleteAdminPage(pageId);
    } else {
      await api.deletePage(pageId);
    }
    const removeIds = new Set<string>();
    function collect(id: string) {
      removeIds.add(id);
      pages.value.filter((p) => p.parentId === id).forEach((p) => collect(p.id));
    }
    collect(pageId);
    pages.value = pages.value.filter((p) => !removeIds.has(p.id));
  }

  /** 本地移除一批页面（如 CodeWiki 删除后同步侧栏） */
  function removePagesLocal(pageIds: string[]) {
    if (!pageIds.length) return;
    const removeIds = new Set(pageIds);
    pages.value = pages.value.filter((p) => !removeIds.has(p.id));
  }

  async function publishPageToSpace(
    pageId: string,
    targetSpaceId: string,
    visibility: PageVisibility = 'public',
    allowedUserIds: string[] = []
  ) {
    const { page } = await api.publishPageToSpace(pageId, {
      targetSpaceId,
      visibility,
      allowedUserIds,
    });
    upsertPage(page);
    return page;
  }

  async function searchPages(query: string) {
    const q = query.trim();
    if (!q) return [];
    const { pages: results } = await api.searchPages(q);
    return results;
  }

  function visibilityLabel(v: PageVisibility) {
    return { public: '公开', private: '私密', restricted: '指定人' }[v];
  }

  return {
    loading,
    error,
    initialized,
    spaces,
    pages,
    currentUser,
    isPlatformAdmin,
    accessRequests: myAccessRequests,
    myAccessRequests,
    pendingApprovals,
    allUsers,
    hotPages,
    grantedPageIds,
    reset,
    bootstrap,
    getSpace,
    getPersonalSpace,
    getSharedSpaces,
    getRootSharedSpaces,
    getChildSpaces,
    canCreateSubSpace,
    getPagesBySpace,
    getPagesBySpaceRecursive,
    countViewablePagesBySpaceRecursive,
    getPage,
    ensurePage,
    upsertPage,
    upsertSpace,
    getTree,
    canViewSpace,
    canViewPage,
    canEditPage,
    canDeletePage,
    getMyDocuments,
    getAccessiblePages,
    hasPendingRequest,
    requestAccess,
    remindAccessRequest,
    loadPageApprovers,
    loadMyAccessRequests,
    loadPendingApprovals,
    approveAccessRequest,
    rejectAccessRequest,
    getAccessRequestForPage,
    getEditRequestForPage,
    recordPageView,
    getRecentRead,
    updatePage,
    publishPage,
    saveDraft,
    loadDraft,
    loadWikiEditInfo,
    saveWikiPageCollab,
    getWikiConflictDraft,
    resolveWikiConflict,
    createPage,
    createSpace,
    deletePage,
    removePagesLocal,
    publishPageToSpace,
    searchPages,
    visibilityLabel,
    loadUsers,
    refreshRecentRead,
  };
});
