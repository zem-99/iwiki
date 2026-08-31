import { defineStore } from 'pinia';
import { computed, ref } from 'vue';
import type { TreeNode } from '@sse/ui';
import { api, getToken } from '@/services/api';

export type PageVisibility = 'public' | 'private' | 'restricted' | 'team';
export type EditorMode = 'rich' | 'markdown';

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
  /** rich=所见即所得；markdown=源码双栏 */
  editorMode?: EditorMode;
}

export interface WikiSpace {
  id: string;
  name: string;
  description: string;
  updatedAt: string;
  visibility: PageVisibility;
  allowedUserIds: string[];
  allowedTeams?: { teamId: string; role: 'viewer' | 'editor' }[];
  canManage?: boolean;
  canEdit?: boolean;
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
      title: p.title,
      children: buildTree(pages, p.id),
    }));
}

export const useWikiStore = defineStore('wiki', () => {
  const currentUser = ref<WikiUser | null>(null);
  const allUsers = ref<WikiUser[]>([]);
  const allSpaces = ref<WikiSpace[]>([]);
  const allPages = ref<WikiPage[]>([]);
  const allAccessRequests = ref<AccessRequest[]>([]);
  const recentReadCache = ref<ReadRecord[]>([]);
  const hotPages = ref<WikiPage[]>([]);
  const myAccessRequests = ref<AccessRequest[]>([]);

  function getSpace(id: string) {
    return allSpaces.value.find((s) => s.id === id);
  }

  function getPage(id: string) {
    return allPages.value.find((p) => p.id === id);
  }

  function getPagesBySpace(spaceId: string) {
    return allPages.value.filter((p) => p.spaceId === spaceId);
  }

  function getAccessiblePages() {
    return allPages.value.filter((p) => canViewPage(p));
  }

  function isPlatformAdmin() {
    return currentUser.value?.isPlatformAdmin || false;
  }

  function visibilityLabel(v: PageVisibility): string {
    return { public: '公开', private: '私密', restricted: '指定人', team: '团队成员' }[v];
  }

  function canViewPage(page: WikiPage): boolean {
    const space = getSpace(page.spaceId);
    if (!space) return false;
    if (page.visibility === 'public') return true;
    if (page.visibility === 'private' && page.editorId === currentUser.value?.id) return true;
    if (page.visibility === 'team' && space.teamId) return true;
    if (page.allowedUserIds.includes(currentUser.value?.id || '')) return true;
    return false;
  }

  function canEditPage(page: WikiPage): boolean {
    if (!canViewPage(page)) return false;
    if (page.editorId === currentUser.value?.id) return true;
    const space = getSpace(page.spaceId);
    if (space?.canEdit) return true;
    return false;
  }

  /** 判断当前用户是否可查看该文档的读者列表（owner / 空间 admin / 平台管理员） */
  function canViewReaders(page: WikiPage, userId = currentUser.value?.id): boolean {
    if (!userId) return false;
    
    // 检查是否是平台管理员
    if (isPlatformAdmin()) return true;
    
    // 检查是否是页面所有者
    if (page.editorId === userId) return true;
    
    // 检查是否是空间管理员
    const space = getSpace(page.spaceId);
    if (space && space.canManage) return true;
    
    // 检查是否是团队的编辑者（后端团队管理员）
    // 注意：前端没有直接的团队角色信息，这里通过检查空间是否有允许编辑的团队来间接判断
    if (space?.allowedTeams?.some(team => team.role === 'editor')) return true;
    
    return false;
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

  async function getPageReaders(pageId: string) {
    const { readers } = await api.getPageReaders(pageId);
    return readers;
  }

  function getRecentRead(limit = 10) {
    return recentReadCache.value.slice(0, limit);
  }

  const hotPages = computed(() =>
    [...getAccessiblePages()].sort((a, b) => b.viewCount - a.viewCount).slice(0, 8)
  );

  function upsertPage(page: WikiPage) {
    const index = allPages.value.findIndex((p) => p.id === page.id);
    if (index >= 0) {
      allPages.value[index] = page;
    } else {
      allPages.value.push(page);
    }
  }

  function upsertSpace(space: WikiSpace) {
    const index = allSpaces.value.findIndex((s) => s.id === space.id);
    if (index >= 0) {
      allSpaces.value[index] = space;
    } else {
      allSpaces.value.push(space);
    }
  }

  async function loadUsers() {
    const users = await api.getUsers();
    allUsers.value = users;
    if (currentUser.value) {
      const user = users.find((u) => u.id === currentUser.value!.id);
      if (user) currentUser.value = user;
    }
  }

  async function loadSpaces() {
    const spaces = await api.getSpaces();
    allSpaces.value = spaces;
  }

  async function loadSpaceTree(spaceId: string) {
    const space = getSpace(spaceId);
    if (!space) return false;
    const pages = await api.getSpacePages(spaceId);
    allPages.value = allPages.value.filter((p) => p.spaceId !== spaceId);
    pages.forEach(upsertPage);
    return true;
  }

  async function loadPageContent(pageId: string, options?: { force?: boolean }) {
    const page = getPage(pageId);
    if (!page) return null;
    if (!options?.force && page.content) return page;
    const result = await api.getPageContent(pageId);
    if (result) {
      upsertPage(result);
      return result;
    }
    return null;
  }

  async function checkPageVersion(pageId: string) {
    const result = await api.checkPageVersion(pageId);
    return result;
  }

  async function refreshRecentRead() {
    const records = await api.getRecentRead();
    recentReadCache.value = records.map((r) => ({
      pageId: r.record.pageId,
      spaceId: r.record.spaceId,
      readAt: r.record.readAt,
    }));
  }

  function findMyEditRequest(pageId: string) {
    return myAccessRequests.value.find(
      (r) => r.pageId === pageId && r.type === 'edit' && r.status === 'pending'
    );
  }

  async function loadAccessRequests() {
    const requests = await api.getAccessRequests();
    allAccessRequests.value = requests;
    myAccessRequests.value = requests.filter((r) => r.userId === currentUser.value?.id);
  }

  function findMyViewRequest(pageId: string) {
    return myAccessRequests.value.find(
      (r) => r.pageId === pageId && r.type === 'view' && r.status === 'pending'
    );
  }

  function findMyEditRequest(pageId: string) {
    return myAccessRequests.value.find(
      (r) => r.pageId === pageId && r.type === 'edit' && r.status === 'pending'
    );
  }

  return {
    // state
    currentUser,
    allUsers,
    allSpaces,
    allPages,
    allAccessRequests,
    recentReadCache,
    hotPages,
    myAccessRequests,

    // getters
    getSpace,
    getPage,
    getPagesBySpace,
    getAccessiblePages,
    isPlatformAdmin,
    visibilityLabel,
    canViewPage,
    canEditPage,
    canViewReaders,

    // actions
    recordPageView,
    getPageReaders,
    getRecentRead,
    upsertPage,
    upsertSpace,
    loadUsers,
    loadSpaces,
    loadSpaceTree,
    loadPageContent,
    checkPageVersion,
    refreshRecentRead,
    loadAccessRequests,
    findMyViewRequest,
    findMyEditRequest,
  };
});