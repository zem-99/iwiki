import { Router } from 'express';
import { nanoid } from 'nanoid';
import { db } from '../db/init.js';
import { authMiddleware } from '../middleware/auth.js';
import { requirePlatformAdmin } from '../middleware/platform-admin.js';
import type { AiProviderId } from '../services/ai-models.js';
import {
  addPlatformAdmin,
  listPlatformAdmins,
  removePlatformAdmin,
} from '../services/platform-admin.js';
import {
  clearProviderApiKey,
  getAiSettingsForAdmin,
  setProviderApiKey,
} from '../services/platform-settings.js';
import { getDefaultTeamId } from '../services/default-team.js';
import { deletePageById, getPageAdminInfo } from '../services/page-admin.js';
import { mapSpace, setAllowedUsers, withCreatorAllowed } from '../services/permission.js';
import type { Visibility } from '../types.js';

const router = Router();

router.use(authMiddleware, requirePlatformAdmin);

function parseProvider(value: unknown): AiProviderId | null {
  if (value === 'deepseek' || value === 'mimo') return value;
  return null;
}

router.get('/admins', (_req, res) => {
  res.json({ admins: listPlatformAdmins() });
});

router.post('/admins', (req, res) => {
  const { oauthId } = req.body as { oauthId?: string };
  if (!oauthId?.trim()) {
    res.status(400).json({ error: '缺少 oauthId' });
    return;
  }
  try {
    addPlatformAdmin(oauthId.trim(), req.user!.id);
    res.status(201).json({ admins: listPlatformAdmins() });
  } catch (e) {
    res.status(400).json({ error: e instanceof Error ? e.message : '添加失败' });
  }
});

router.delete('/admins/:oauthId', (req, res) => {
  try {
    removePlatformAdmin(req.params.oauthId);
    res.json({ admins: listPlatformAdmins() });
  } catch (e) {
    res.status(400).json({ error: e instanceof Error ? e.message : '删除失败' });
  }
});

router.get('/settings/ai', (_req, res) => {
  res.json(getAiSettingsForAdmin());
});

router.put('/settings/ai', (req, res) => {
  const { apiKey, provider: providerRaw } = req.body as {
    apiKey?: string;
    provider?: string;
  };
  const provider = parseProvider(providerRaw) ?? 'deepseek';
  if (!apiKey?.trim()) {
    res.status(400).json({ error: '缺少 apiKey' });
    return;
  }
  try {
    setProviderApiKey(provider, apiKey, req.user!.id);
    res.json(getAiSettingsForAdmin());
  } catch (e) {
    res.status(400).json({ error: e instanceof Error ? e.message : '保存失败' });
  }
});

router.delete('/settings/ai', (req, res) => {
  const provider = parseProvider(req.body?.provider ?? req.query.provider) ?? 'deepseek';
  try {
    clearProviderApiKey(provider);
    res.json(getAiSettingsForAdmin());
  } catch (e) {
    res.status(400).json({ error: e instanceof Error ? e.message : '清除失败' });
  }
});

router.get('/org', (_req, res) => {
  const spaceRows = db.prepare('SELECT * FROM spaces ORDER BY updated_at DESC').all() as Parameters<
    typeof mapSpace
  >[0][];
  res.json({ spaces: spaceRows.map(mapSpace) });
});

router.get('/pages/:pageId', (req, res) => {
  const info = getPageAdminInfo(req.params.pageId.trim());
  if (!info) {
    res.status(404).json({ error: '文档不存在' });
    return;
  }
  res.json(info);
});

router.delete('/pages/:pageId', (req, res) => {
  try {
    const result = deletePageById(req.params.pageId.trim());
    res.json(result);
  } catch (e) {
    const message = e instanceof Error ? e.message : '删除失败';
    res.status(message === '文档不存在' ? 404 : 400).json({ error: message });
  }
});

router.post('/spaces', (req, res) => {
  const { name, description = '', visibility = 'public', allowedUserIds = [] } = req.body as {
    name?: string;
    description?: string;
    visibility?: Visibility;
    allowedUserIds?: string[];
  };
  if (!name?.trim()) {
    res.status(400).json({ error: '缺少空间名称' });
    return;
  }
  const teamId = getDefaultTeamId();
  const id = `space-${nanoid(8)}`;
  const now = new Date().toISOString().slice(0, 10);
  db.prepare(
    'INSERT INTO spaces (id, team_id, name, description, visibility, updated_at) VALUES (?, ?, ?, ?, ?, ?)'
  ).run(id, teamId, name.trim(), description.trim(), visibility, now);
  const allowed =
    visibility === 'public' ? allowedUserIds : withCreatorAllowed(req.user!.id, allowedUserIds);
  setAllowedUsers('space', id, allowed);
  const row = db.prepare('SELECT * FROM spaces WHERE id = ?').get(id);
  res.status(201).json({ space: mapSpace(row as Parameters<typeof mapSpace>[0]) });
});

router.put('/spaces/:spaceId', (req, res) => {
  const row = db.prepare('SELECT * FROM spaces WHERE id = ?').get(req.params.spaceId);
  if (!row) {
    res.status(404).json({ error: '空间不存在' });
    return;
  }
  const { name, description, visibility, allowedUserIds } = req.body as {
    name?: string;
    description?: string;
    visibility?: Visibility;
    allowedUserIds?: string[];
  };
  if (name?.trim()) {
    db.prepare('UPDATE spaces SET name = ? WHERE id = ?').run(name.trim(), req.params.spaceId);
  }
  if (description !== undefined) {
    db.prepare('UPDATE spaces SET description = ? WHERE id = ?').run(
      description.trim(),
      req.params.spaceId
    );
  }
  if (visibility) {
    db.prepare('UPDATE spaces SET visibility = ? WHERE id = ?').run(
      visibility,
      req.params.spaceId
    );
    const allowed =
      visibility === 'public'
        ? (allowedUserIds ?? [])
        : withCreatorAllowed(req.user!.id, allowedUserIds ?? []);
    setAllowedUsers('space', req.params.spaceId, allowed);
  } else if (allowedUserIds) {
    setAllowedUsers('space', req.params.spaceId, allowedUserIds);
  }
  db.prepare('UPDATE spaces SET updated_at = ? WHERE id = ?').run(
    new Date().toISOString().slice(0, 10),
    req.params.spaceId
  );
  const updated = db.prepare('SELECT * FROM spaces WHERE id = ?').get(req.params.spaceId);
  res.json({ space: mapSpace(updated as Parameters<typeof mapSpace>[0]) });
});

router.delete('/spaces/:spaceId', (req, res) => {
  const pageCount = db
    .prepare('SELECT COUNT(*) as c FROM pages WHERE space_id = ?')
    .get(req.params.spaceId) as { c: number };
  if (pageCount.c > 0) {
    res.status(400).json({ error: '请先删除该空间下的所有文档' });
    return;
  }
  const result = db.prepare('DELETE FROM spaces WHERE id = ?').run(req.params.spaceId);
  if (result.changes === 0) {
    res.status(404).json({ error: '空间不存在' });
    return;
  }
  res.json({ ok: true });
});

export default router;
