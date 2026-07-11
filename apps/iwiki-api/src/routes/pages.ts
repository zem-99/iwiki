import { Router } from 'express';
import { nanoid } from 'nanoid';
import { db } from '../db/init.js';
import { authMiddleware } from '../middleware/auth.js';
import {
  canCreateInSpace,
  canEditPage,
  canViewPage,
  getGrantedPageIds,
  getSpaceRow,
  mapPage,
  mapSpace,
  setAllowedUsers,
  recordPageEditors,
  withCreatorAllowed,
} from '../services/permission.js';
import type { Visibility } from '../types.js';
import { deleteOwnPage, publishPageToSpace } from '../services/page-publish.js';
import { indexPageAsync } from '../services/rag-index.js';

const router = Router();

function allPages() {
  return db.prepare('SELECT * FROM pages').all() as Parameters<typeof mapPage>[0][];
}

function accessiblePages(user: { id: string; role: string }) {
  const granted = getGrantedPageIds(user.id);
  return allPages()
    .map(mapPage)
    .filter((p) => {
      const spaceRow = getSpaceRow(p.spaceId);
      if (!spaceRow) return false;
      return canViewPage(p, mapSpace(spaceRow), user.id, granted, user.role);
    });
}

router.get('/', authMiddleware, (req, res) => {
  res.json({ pages: accessiblePages(req.user!) });
});

router.get('/hot', authMiddleware, (req, res) => {
  const pages = accessiblePages(req.user!)
    .sort((a, b) => b.viewCount - a.viewCount)
    .slice(0, 8);
  res.json({ pages });
});

router.get('/search', authMiddleware, (req, res) => {
  const q = String(req.query.q ?? '')
    .toLowerCase()
    .trim();
  if (!q) {
    res.json({ pages: [] });
    return;
  }
  const pages = accessiblePages(req.user!).filter(
    (p) => p.title.toLowerCase().includes(q) || p.content.toLowerCase().includes(q)
  );
  res.json({ pages });
});

router.get('/recent', authMiddleware, (req, res) => {
  const rows = db
    .prepare(
      `SELECT pv.page_id, pv.space_id, pv.viewed_at
       FROM page_views pv
       WHERE pv.user_id = ?
       ORDER BY pv.viewed_at DESC
       LIMIT 20`
    )
    .all(req.user!.id) as { page_id: string; space_id: string; viewed_at: string }[];

  const granted = getGrantedPageIds(req.user!.id);
  const records = rows
    .map((r) => {
      const row = db.prepare('SELECT * FROM pages WHERE id = ?').get(r.page_id) as
        | Parameters<typeof mapPage>[0]
        | undefined;
      if (!row) return null;
      const page = mapPage(row);
      const spaceRow = getSpaceRow(page.spaceId);
      if (!spaceRow) return null;
      const space = mapSpace(spaceRow);
      if (!canViewPage(page, space, req.user!.id, granted, req.user!.role)) return null;
      return {
        record: { pageId: r.page_id, spaceId: r.space_id, readAt: r.viewed_at },
        page,
        space,
      };
    })
    .filter(Boolean);
  res.json({ records });
});

router.get('/:pageId', authMiddleware, (req, res) => {
  const row = db.prepare('SELECT * FROM pages WHERE id = ?').get(req.params.pageId) as
    | Parameters<typeof mapPage>[0]
    | undefined;
  if (!row) {
    res.status(404).json({ error: '页面不存在' });
    return;
  }
  const page = mapPage(row);
  const spaceRow = getSpaceRow(page.spaceId);
  if (!spaceRow) {
    res.status(404).json({ error: '空间不存在' });
    return;
  }
  const space = mapSpace(spaceRow);
  const granted = getGrantedPageIds(req.user!.id);
  if (!canViewPage(page, space, req.user!.id, granted, req.user!.role)) {
    res.status(403).json({ error: '无权查看', page: { id: page.id, visibility: page.visibility } });
    return;
  }
  res.json({ page, space });
});

router.post('/:pageId/view', authMiddleware, (req, res) => {
  const row = db.prepare('SELECT * FROM pages WHERE id = ?').get(req.params.pageId) as
    | Parameters<typeof mapPage>[0]
    | undefined;
  if (!row) {
    res.status(404).json({ error: '页面不存在' });
    return;
  }
  const page = mapPage(row);
  const spaceRow = getSpaceRow(page.spaceId);
  if (!spaceRow) {
    res.status(404).json({ error: '空间不存在' });
    return;
  }
  const granted = getGrantedPageIds(req.user!.id);
  if (!canViewPage(page, mapSpace(spaceRow), req.user!.id, granted, req.user!.role)) {
    res.status(403).json({ error: '无权查看' });
    return;
  }
  const now = new Date().toISOString();
  db.prepare('UPDATE pages SET view_count = view_count + 1 WHERE id = ?').run(page.id);
  db.prepare('DELETE FROM page_views WHERE user_id = ? AND page_id = ?').run(req.user!.id, page.id);
  db.prepare(
    'INSERT INTO page_views (user_id, page_id, space_id, viewed_at) VALUES (?, ?, ?, ?)'
  ).run(req.user!.id, page.id, page.spaceId, now);
  res.json({ ok: true, viewCount: page.viewCount + 1 });
});

router.post('/', authMiddleware, (req, res) => {
  const {
    spaceId,
    title,
    parentId = null,
    visibility = 'public',
    allowedUserIds = [],
    editorUserIds = [],
    content = '',
  } = req.body as {
    spaceId?: string;
    title?: string;
    parentId?: string | null;
    visibility?: Visibility;
    allowedUserIds?: string[];
    editorUserIds?: string[];
    content?: string;
  };
  if (!spaceId || !title?.trim()) {
    res.status(400).json({ error: '缺少 spaceId 或 title' });
    return;
  }
  const spaceRow = getSpaceRow(spaceId);
  if (!spaceRow) {
    res.status(404).json({ error: '空间不存在' });
    return;
  }
  const space = mapSpace(spaceRow);
  const userId = req.user!.id;
  if (!canCreateInSpace(space, userId, req.user!.role)) {
    res.status(403).json({ error: '无权在该空间创建文档' });
    return;
  }
  const defaultVis: Visibility = space.isPersonal ? 'private' : 'public';
  const vis = visibility ?? defaultVis;
  const allowed =
    vis === 'public' ? [] : withCreatorAllowed(userId, allowedUserIds ?? []);
  const id = `page-${nanoid(8)}`;
  const now = new Date().toISOString().slice(0, 10);
  db.prepare(`
    INSERT INTO pages (id, space_id, parent_id, title, content, visibility, editor_id, view_count, updated_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, 0, ?)
  `).run(
    id,
    spaceId,
    parentId,
    title.trim(),
    typeof content === 'string' ? content : '',
    vis,
    req.user!.id,
    now
  );
  setAllowedUsers('page', id, allowed);
  recordPageEditors(id, userId, userId, editorUserIds);
  db.prepare('UPDATE spaces SET updated_at = ? WHERE id = ?').run(now, spaceId);
  const page = mapPage(
    db.prepare('SELECT * FROM pages WHERE id = ?').get(id) as Parameters<typeof mapPage>[0]
  );
  res.status(201).json({ page });
});

router.put('/:pageId', authMiddleware, (req, res) => {
  const row = db.prepare('SELECT * FROM pages WHERE id = ?').get(req.params.pageId) as
    | Parameters<typeof mapPage>[0]
    | undefined;
  if (!row) {
    res.status(404).json({ error: '页面不存在' });
    return;
  }
  const page = mapPage(row);
  const spaceRow = getSpaceRow(page.spaceId);
  if (!spaceRow) {
    res.status(404).json({ error: '空间不存在' });
    return;
  }
  const space = mapSpace(spaceRow);
  if (!canEditPage(page, space, req.user!.id, req.user!.role)) {
    res.status(403).json({ error: '无权编辑' });
    return;
  }

  const { title, content, visibility, allowedUserIds, editorUserIds } = req.body as {
    title?: string;
    content?: string;
    visibility?: Visibility;
    allowedUserIds?: string[];
    editorUserIds?: string[];
  };
  const vis = visibility ?? page.visibility;
  const allowed =
    vis === 'public'
      ? []
      : withCreatorAllowed(req.user!.id, allowedUserIds ?? page.allowedUserIds);
  const now = new Date().toISOString().slice(0, 10);
  db.prepare(`
    UPDATE pages SET title = ?, content = ?, visibility = ?, updated_at = ?
    WHERE id = ?
  `).run(
    title ?? page.title,
    content ?? page.content,
    vis,
    now,
    page.id
  );
  setAllowedUsers('page', page.id, allowed);
  recordPageEditors(page.id, page.editorId, req.user!.id, editorUserIds);
  db.prepare('DELETE FROM page_drafts WHERE page_id = ? AND user_id = ?').run(
    page.id,
    req.user!.id
  );
  db.prepare('UPDATE spaces SET updated_at = ? WHERE id = ?').run(now, page.spaceId);
  const updated = mapPage(
    db.prepare('SELECT * FROM pages WHERE id = ?').get(page.id) as Parameters<typeof mapPage>[0]
  );
  indexPageAsync(updated.id, updated.title, updated.content);
  res.json({ page: updated });
});

router.delete('/:pageId', authMiddleware, (req, res) => {
  try {
    const result = deleteOwnPage(req.params.pageId, req.user!.id);
    res.json(result);
  } catch (e) {
    const message = e instanceof Error ? e.message : '删除失败';
    const status = message === '文档不存在' ? 404 : message === '无权删除该文档' ? 403 : 400;
    res.status(status).json({ error: message });
  }
});

router.post('/:pageId/publish-to-space', authMiddleware, (req, res) => {
  const { targetSpaceId, visibility = 'public', allowedUserIds = [] } = req.body as {
    targetSpaceId?: string;
    visibility?: Visibility;
    allowedUserIds?: string[];
  };
  if (!targetSpaceId?.trim()) {
    res.status(400).json({ error: '缺少 targetSpaceId' });
    return;
  }
  try {
    const page = publishPageToSpace(
      req.params.pageId,
      req.user!.id,
      targetSpaceId.trim(),
      visibility,
      allowedUserIds
    );
    res.json({ page });
  } catch (e) {
    const message = e instanceof Error ? e.message : '发布失败';
    res.status(400).json({ error: message });
  }
});

export default router;
