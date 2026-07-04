import { Router } from 'express';
import { nanoid } from 'nanoid';
import { db } from '../db/init.js';
import { authMiddleware } from '../middleware/auth.js';
import {
  canViewPage,
  getGrantedPageIds,
  getSpaceRow,
  getUserById,
  mapPage,
  mapSpace,
} from '../services/permission.js';
import { isPlatformAdmin } from '../services/platform-admin.js';
import {
  mapAccessRequestDetail,
  type AccessRequestRow,
} from '../services/access-request.js';

const router = Router();

router.post('/:pageId/access-requests', authMiddleware, (req, res) => {
  const row = db.prepare('SELECT * FROM pages WHERE id = ?').get(req.params.pageId) as
    | Parameters<typeof mapPage>[0]
    | undefined;
  if (!row) {
    res.status(404).json({ error: '页面不存在' });
    return;
  }
  const page = mapPage(row);
  const granted = getGrantedPageIds(req.user!.id);
  const spaceRow = getSpaceRow(page.spaceId);
  if (spaceRow && canViewPage(page, mapSpace(spaceRow), req.user!.id, granted, req.user!.role)) {
    res.status(400).json({ error: '已有访问权限' });
    return;
  }
  const existing = db
    .prepare(
      'SELECT * FROM access_requests WHERE page_id = ? AND user_id = ? AND status = ?'
    )
    .get(req.params.pageId, req.user!.id, 'pending') as AccessRequestRow | undefined;
  if (existing) {
    res.status(200).json({ request: mapAccessRequestDetail(existing) });
    return;
  }
  const id = `req-${nanoid(8)}`;
  const now = new Date().toISOString();
  db.prepare(
    'INSERT INTO access_requests (id, page_id, user_id, status, created_at) VALUES (?, ?, ?, ?, ?)'
  ).run(id, req.params.pageId, req.user!.id, 'pending', now);

  const created = db.prepare('SELECT * FROM access_requests WHERE id = ?').get(id) as AccessRequestRow;
  res.status(201).json({ request: mapAccessRequestDetail(created) });
});

router.get('/me/access-requests', authMiddleware, (req, res) => {
  const rows = db
    .prepare(
      'SELECT * FROM access_requests WHERE user_id = ? ORDER BY created_at DESC'
    )
    .all(req.user!.id) as AccessRequestRow[];
  res.json({ requests: rows.map(mapAccessRequestDetail) });
});

router.get('/me/pending-approvals', authMiddleware, (req, res) => {
  const userId = req.user!.id;
  const isAdmin = isPlatformAdmin(req.user!.id);
  const rows = db
    .prepare(
      `SELECT ar.* FROM access_requests ar
       INNER JOIN pages p ON p.id = ar.page_id
       WHERE ar.status = 'pending' AND (p.editor_id = ? OR ? = 1)
       ORDER BY ar.created_at DESC`
    )
    .all(userId, isAdmin ? 1 : 0) as AccessRequestRow[];
  res.json({ requests: rows.map(mapAccessRequestDetail) });
});

router.get('/:pageId/access-requests/pending', authMiddleware, (req, res) => {
  const row = db.prepare('SELECT * FROM pages WHERE id = ?').get(req.params.pageId) as
    | Parameters<typeof mapPage>[0]
    | undefined;
  if (!row) {
    res.status(404).json({ error: '页面不存在' });
    return;
  }
  const page = mapPage(row);
  if (page.editorId !== req.user!.id && !isPlatformAdmin(req.user!.id)) {
    res.status(403).json({ error: '无权审批' });
    return;
  }
  const rows = db
    .prepare(
      'SELECT * FROM access_requests WHERE page_id = ? AND status = ? ORDER BY created_at DESC'
    )
    .all(req.params.pageId, 'pending') as AccessRequestRow[];
  res.json({ requests: rows.map(mapAccessRequestDetail) });
});

router.post('/access-requests/:requestId/approve', authMiddleware, (req, res) => {
  const request = db
    .prepare('SELECT * FROM access_requests WHERE id = ?')
    .get(req.params.requestId) as AccessRequestRow | undefined;
  if (!request) {
    res.status(404).json({ error: '申请不存在' });
    return;
  }
  const pageRow = db.prepare('SELECT * FROM pages WHERE id = ?').get(request.page_id) as
    | Parameters<typeof mapPage>[0]
    | undefined;
  if (!pageRow) {
    res.status(404).json({ error: '页面不存在' });
    return;
  }
  const page = mapPage(pageRow);
  if (page.editorId !== req.user!.id && !isPlatformAdmin(req.user!.id)) {
    res.status(403).json({ error: '无权审批' });
    return;
  }
  const now = new Date().toISOString();
  db.prepare('UPDATE access_requests SET status = ? WHERE id = ?').run('approved', request.id);
  db.prepare(`
    INSERT INTO access_grants (page_id, user_id, granted_at) VALUES (?, ?, ?)
    ON CONFLICT(page_id, user_id) DO NOTHING
  `).run(request.page_id, request.user_id, now);
  const updated = db.prepare('SELECT * FROM access_requests WHERE id = ?').get(request.id) as AccessRequestRow;
  res.json({ request: mapAccessRequestDetail(updated) });
});

router.post('/access-requests/:requestId/reject', authMiddleware, (req, res) => {
  const request = db
    .prepare('SELECT * FROM access_requests WHERE id = ?')
    .get(req.params.requestId) as AccessRequestRow | undefined;
  if (!request) {
    res.status(404).json({ error: '申请不存在' });
    return;
  }
  const pageRow = db.prepare('SELECT * FROM pages WHERE id = ?').get(request.page_id) as
    | Parameters<typeof mapPage>[0]
    | undefined;
  if (!pageRow) {
    res.status(404).json({ error: '页面不存在' });
    return;
  }
  const page = mapPage(pageRow);
  if (page.editorId !== req.user!.id && !isPlatformAdmin(req.user!.id)) {
    res.status(403).json({ error: '无权审批' });
    return;
  }
  db.prepare('UPDATE access_requests SET status = ? WHERE id = ?').run(
    'rejected',
    req.params.requestId
  );
  const updated = db.prepare('SELECT * FROM access_requests WHERE id = ?').get(request.id) as AccessRequestRow;
  res.json({ request: mapAccessRequestDetail(updated) });
});

router.get('/me/grants', authMiddleware, (req, res) => {
  const grantedPageIds = getGrantedPageIds(req.user!.id);
  res.json({ grantedPageIds });
});

export default router;
