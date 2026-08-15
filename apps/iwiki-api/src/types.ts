export type Visibility = 'public' | 'private' | 'restricted';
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
}

export interface Space {
  id: string;
  teamId: string;
  name: string;
  description: string;
  updatedAt: string;
  visibility: Visibility;
  allowedUserIds: string[];
  ownerId?: string;
  isPersonal?: boolean;
  parentId?: string | null;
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
