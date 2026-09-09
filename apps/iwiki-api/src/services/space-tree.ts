import { db } from '../db/init.js';
import { getSpaceRow, mapSpace } from './permission.js';

/** 递归收集空间及其全部后代子空间 id（含自身，防环） */
export function collectSpaceSubtreeIds(spaceId: string): string[] {
  const ids = [spaceId];
  const rows = db.prepare('SELECT id, parent_id FROM spaces').all() as {
    id: string;
    parent_id: string | null;
  }[];
  let grew = true;
  while (grew) {
    grew = false;
    for (const row of rows) {
      if (row.parent_id && ids.includes(row.parent_id) && !ids.includes(row.id)) {
        ids.push(row.id);
        grew = true;
      }
    }
  }
  return ids;
}

/** 递归收集某空间下全部文档 id（含子空间文档、子文档） */
export function collectSpacePageIds(spaceIds: string[]): string[] {
  if (!spaceIds.length) return [];
  const placeholders = spaceIds.map(() => '?').join(',');
  const rows = db
    .prepare(`SELECT id FROM pages WHERE space_id IN (${placeholders})`)
    .all(...spaceIds) as { id: string }[];
  return rows.map((r) => r.id);
}

/**
 * 级联删除空间：空间本身 + 全部后代子空间 + 各空间内全部文档。
 * SQLite 外键开启 ON DELETE CASCADE，删除 spaces 行会连带清理 page_allowed_users /
 * page_drafts / page_views / page_rag_chunks 等子表；这里只需先把 pages 行删掉
 * （pages.spaces 外键是 CASCADE，反之 spaces 被删时 pages 不会自动删，必须手动）。
 */
export function deleteSpaceCascade(spaceId: string): { spaceIds: string[]; pageIds: string[] } {
  const spaceIds = collectSpaceSubtreeIds(spaceId);
  const pageIds = collectSpacePageIds(spaceIds);
  const placeholders = spaceIds.map(() => '?').join(',');
  const tx = db.transaction(() => {
    if (pageIds.length) {
      const ph = pageIds.map(() => '?').join(',');
      db.prepare(`DELETE FROM pages WHERE id IN (${ph})`).run(...pageIds);
    }
    db.prepare(`DELETE FROM spaces WHERE id IN (${placeholders})`).run(...spaceIds);
  });
  tx();
  return { spaceIds, pageIds };
}

/** 沿 parent_id 上溯取空间所在树的根空间行 */
export function rootOfSpace(space: { id: string; parentId?: string | null }) {
  let cur = getSpaceRow(space.id);
  let guard = 0;
  while (cur && guard++ < 100) {
    const mapped = mapSpace(cur);
    if (!mapped.parentId) return mapped;
    cur = getSpaceRow(mapped.parentId);
  }
  return cur ? mapSpace(cur) : undefined;
}

/**
 * 空间移动后使前端目录缓存失效。
 * 前端 loadSpaceCatalog 按层缓存，跨空间移动后旧缓存不再可信；
 * 这里通过 bump spaces.updated_at 让前端 bootstrap 后强制刷新（catalogLoaded 随 bootstrap 重置）。
 */
export function invalidateCatalogAfterMove(spaceId: string) {
  db.prepare('UPDATE spaces SET updated_at = ? WHERE id = ?').run(
    new Date().toISOString(),
    spaceId
  );
}
