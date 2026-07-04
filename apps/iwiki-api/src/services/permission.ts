import { db } from '../db/init.js';
import type { Page, Space, User, Visibility } from '../types.js';
import { isPlatformAdmin } from './platform-admin.js';

function getAllowedUserIds(table: 'space' | 'page', id: string): string[] {
  const sql =
    table === 'space'
      ? 'SELECT user_id FROM space_allowed_users WHERE space_id = ?'
      : 'SELECT user_id FROM page_allowed_users WHERE page_id = ?';
  return (db.prepare(sql).all(id) as { user_id: string }[]).map((r) => r.user_id);
}

export function getUserById(id: string): User | undefined {
  const row = db.prepare('SELECT id, name, role, email, avatar_url, oauth_id FROM users WHERE id = ?').get(id) as
    | {
        id: string;
        name: string;
        role: string;
        email?: string;
        avatar_url?: string;
        oauth_id?: string;
      }
    | undefined;
  if (!row) return undefined;
  return {
    id: row.id,
    name: row.name,
    role: row.role,
    email: row.email,
    avatarUrl: row.avatar_url?.trim() || undefined,
    oauthId: row.oauth_id,
  };
}

export function getSpaceRow(id: string) {
  return db.prepare('SELECT * FROM spaces WHERE id = ?').get(id) as
    | {
        id: string;
        team_id: string;
        name: string;
        description: string;
        visibility: Visibility;
        updated_at: string;
        owner_id?: string | null;
        is_personal?: number | null;
        parent_id?: string | null;
      }
    | undefined;
}

export function mapSpace(row: NonNullable<ReturnType<typeof getSpaceRow>>): Space {
  const ownerFromId = row.id.startsWith('space-personal-')
    ? row.id.slice('space-personal-'.length)
    : undefined;
  const isPersonal =
    Boolean(row.is_personal) ||
    row.id.startsWith('space-personal-') ||
    row.description === '个人私密文稿';

  return {
    id: row.id,
    teamId: row.team_id,
    name: row.name,
    description: row.description,
    updatedAt: row.updated_at,
    visibility: row.visibility,
    allowedUserIds: getAllowedUserIds('space', row.id),
    ownerId: row.owner_id ?? ownerFromId ?? undefined,
    isPersonal,
    parentId: row.parent_id ?? null,
  };
}

export function mapPage(row: {
  id: string;
  space_id: string;
  parent_id: string | null;
  title: string;
  content: string;
  visibility: Visibility;
  editor_id: string;
  view_count: number;
  updated_at: string;
}): Page {
  const editor = getUserById(row.editor_id);
  return {
    id: row.id,
    spaceId: row.space_id,
    parentId: row.parent_id,
    title: row.title,
    content: row.content,
    visibility: row.visibility,
    editorId: row.editor_id,
    editor: editor?.name ?? '未知',
    viewCount: row.view_count,
    updatedAt: row.updated_at,
    allowedUserIds: getAllowedUserIds('page', row.id),
  };
}

export function getGrantedPageIds(userId: string): string[] {
  return (
    db.prepare('SELECT page_id FROM access_grants WHERE user_id = ?').all(userId) as {
      page_id: string;
    }[]
  ).map((r) => r.page_id);
}

export function canViewSpace(space: Space, userId: string, _userRole?: string): boolean {
  if (space.isPersonal) return space.ownerId === userId;
  if (isPlatformAdmin(userId)) return true;
  if (space.visibility === 'public') return true;
  if (space.visibility === 'private') return space.allowedUserIds.includes(userId);
  if (space.visibility === 'restricted') {
    return space.allowedUserIds.includes(userId);
  }
  return false;
}

export function canCreateInSpace(space: Space, userId: string, _userRole?: string): boolean {
  return canViewSpace(space, userId);
}

/** 在当前空间下新建子空间 */
export function canCreateSubSpace(space: Space, userId: string): boolean {
  if (!canViewSpace(space, userId)) return false;
  if (space.isPersonal) return space.ownerId === userId;
  return isPlatformAdmin(userId);
}

export function canViewPage(
  page: Page,
  space: Space,
  userId: string,
  grantedIds: string[],
  _userRole?: string
): boolean {
  if (space.isPersonal && space.ownerId !== userId) return false;
  if (!canViewSpace(space, userId)) return false;
  if (isPlatformAdmin(userId)) return true;
  if (page.editorId === userId) return true;
  if (page.visibility === 'public') return true;
  if (page.visibility === 'private') return page.allowedUserIds.includes(userId);
  if (page.visibility === 'restricted') {
    return page.allowedUserIds.includes(userId) || grantedIds.includes(page.id);
  }
  return false;
}

export function canEditPage(page: Page, space: Space, userId: string, _userRole?: string): boolean {
  if (!canViewSpace(space, userId)) return false;
  if (page.editorId === userId) return true;
  if (isPlatformAdmin(userId)) return true;
  return false;
}

export function canDeletePage(page: Page, space: Space, userId: string): boolean {
  if (space.isPersonal && space.ownerId !== userId) return false;
  if (!canViewSpace(space, userId)) return false;
  if (isPlatformAdmin(userId)) return true;
  return page.editorId === userId;
}

export function withCreatorAllowed(userId: string, allowedUserIds: string[] = []) {
  return [...new Set([userId, ...allowedUserIds])];
}

export function setAllowedUsers(table: 'space' | 'page', id: string, userIds: string[]) {
  const del =
    table === 'space'
      ? db.prepare('DELETE FROM space_allowed_users WHERE space_id = ?')
      : db.prepare('DELETE FROM page_allowed_users WHERE page_id = ?');
  const ins =
    table === 'space'
      ? db.prepare('INSERT INTO space_allowed_users (space_id, user_id) VALUES (?, ?)')
      : db.prepare('INSERT INTO page_allowed_users (page_id, user_id) VALUES (?, ?)');
  del.run(id);
  for (const uid of userIds) ins.run(id, uid);
}
