import { db } from '../db/init.js';
import { getSpaceRow, mapPage, mapSpace } from './permission.js';

export function deletePageRecursive(pageId: string) {
  const children = db.prepare('SELECT id FROM pages WHERE parent_id = ?').all(pageId) as {
    id: string;
  }[];
  for (const child of children) {
    deletePageRecursive(child.id);
  }
  db.prepare('DELETE FROM pages WHERE id = ?').run(pageId);
}

export function getPageAdminInfo(pageId: string) {
  const row = db.prepare('SELECT * FROM pages WHERE id = ?').get(pageId) as
    | Parameters<typeof mapPage>[0]
    | undefined;
  if (!row) return null;

  const page = mapPage(row);
  const spaceRow = getSpaceRow(page.spaceId);
  if (!spaceRow) return null;

  const childCount = db
    .prepare('SELECT COUNT(*) as c FROM pages WHERE parent_id = ?')
    .get(pageId) as { c: number };

  return {
    page,
    space: mapSpace(spaceRow),
    childCount: childCount.c,
  };
}

export function deletePageById(pageId: string) {
  const info = getPageAdminInfo(pageId);
  if (!info) {
    throw new Error('文档不存在');
  }
  deletePageRecursive(pageId);
  return {
    deletedId: pageId,
    title: info.page.title,
    spaceId: info.page.spaceId,
    spaceName: info.space.name,
    deletedWithChildren: info.childCount > 0,
  };
}
