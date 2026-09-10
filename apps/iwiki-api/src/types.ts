export type Visibility = 'public' | 'private' | 'restricted' | 'team';
export type TeamMemberRole = 'owner' | 'admin' | 'member';
export type SpaceAccessRole = 'viewer' | 'editor';
export type RequestStatus = 'pending' | 'approved' | 'rejected';

export interface User {
  id: string;
  name: string;
  role: string;
  email?: string;
  avatarUrl?: string;
  oauthId?: string;
}

export interface Team {
  id: string;
  name: string;
  description: string;
  createdBy?: string;
  createdAt?: string;
  updatedAt?: string;
  myRole?: TeamMemberRole;
  memberCount?: number;
}

export interface DocumentTemplate {
  id: string;
  teamId: string;
  name: string;
  description: string;
  content: string;
  editorMode: EditorMode;
  createdBy: string;
  createdAt: string;
  updatedAt: string;
}

export interface Space {
  id: string;
  teamId: string;
  name: string;
  description: string;
  updatedAt: string;
  visibility: Visibility;
  allowedUserIds: string[];
  allowedTeams?: { teamId: string; role: SpaceAccessRole }[];
  ownerId?: string;
  isPersonal?: boolean;
  parentId?: string | null;
  /** 根知识库：出现在知识库列表/首页；子空间不直接出现在根列表 */
  isRoot?: boolean;
  /** 当前用户可见的文档数（仅空间列表接口返回，避免前端拉整棵树统计） */
  pageCount?: number;
}

export type EditorMode = 'rich' | 'markdown';

export interface Page {
  id: string;
  spaceId: string;
  parentId: string | null;
  title: string;
  content: string;
  updatedAt: string;
  editor: string;
  editorId: string;
  visibility: Visibility;
  allowedUserIds: string[];
  editorUserIds?: string[];
  editors?: { id: string; name: string }[];
  viewCount: number;
  /** 0=草稿（仅创建者/可编辑者可见），1=已发布。旧数据默认已发布 */
  published?: boolean;
  /** rich=所见即所得；markdown=源码双栏 */
  editorMode?: EditorMode;
}

export interface Draft {
  pageId: string;
  userId: string;
  title: string;
  content: string;
  visibility: Visibility;
  allowedUserIds: string[];
  updatedAt: string;
}

export interface AccessRequest {
  id: string;
  pageId: string;
  userId: string;
  userName: string;
  status: RequestStatus;
  createdAt: string;
}

export interface UserPost {
  id: string;
  userId: string;
  title: string;
  content: string;
  createdAt: string;
}

export interface ReadRecord {
  pageId: string;
  spaceId: string;
  readAt: string;
}
