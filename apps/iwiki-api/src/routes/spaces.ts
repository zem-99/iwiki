import { Router } from 'express';
import { nanoid } from 'nanoid';
import { db } from '../db/init.js';
import { authMiddleware } from '../middleware/auth.js';
import { getDefaultTeamId } from '../services/default-team.js';
import {
  canCreateSubSpace,
  canViewSpace,
  getSpaceRow,
  mapSpace,
  setAllowedUsers,
  withCreatorAllowed,
} from '../services/permission.js';
import { isPlatformAdmin } from '../services/platform-admin.js';
import type { Visibility } from '../types.js';

const router = Router();

router.get('/', authMiddleware, (req, res) => {
  const rows = db.prepare('SELECT * FROM spaces ORDER BY updated_at DESC').all() as Parameters<
    typeof mapSpace
  >[0][];
  const spaces = rows.map(mapSpace).filter((s) => canViewSpace(s, req.user!.id));
  res.json({ spaces });
});

router.post('/', authMiddleware, (req, res) => {
  const {
    name,
    description,
    visibility = 'public',
    allowedUserIds = [],
    parentId = null,
  } = req.body as {
    name?: string;
    description?: string;
    visibility?: Visibility;
    allowedUserIds?: string[];
    parentId?: string | null;
  };

  if (!name?.trim()) {
    res.status(400).json({ error: '缺少空间名称' });
    return;
  }

  const userId = req.user!.id;
  let effectiveVisibility = visibility;
  let effectiveAllowed = allowedUserIds;
  let parent_id: string | null = parentId?.trim() || null;

  if (parent_id) {
    const parentRow = getSpaceRow(parent_id);
    if (!parentRow) {
      res.status(404).json({ error: '父空间不存在' });
      return;
    }
    const parent = mapSpace(parentRow);
    if (!canCreateSubSpace(parent, userId)) {
      res.status(403).json({ error: '无权在该空间下创建子空间' });
      return;
    }
    effectiveVisibility = parent.visibility;
    effectiveAllowed =
      parent.visibility === 'public' ? [] : withCreatorAllowed(userId, parent.allowedUserIds);
  } else if (!isPlatformAdmin(userId)) {
    res.status(403).json({ error: '仅管理员可创建顶级空间' });
    return;
  }

  const teamId = getDefaultTeamId();
  const id = `space-${nanoid(8)}`;
  const now = new Date().toISOString().slice(0, 10);
  db.prepare(
    `INSERT INTO spaces (id, team_id, name, description, visibility, updated_at, parent_id)
     VALUES (?, ?, ?, ?, ?, ?, ?)`
  ).run(id, teamId, name.trim(), description?.trim() ?? '', effectiveVisibility, now, parent_id);

  const allowed =
    effectiveVisibility === 'public'
      ? effectiveAllowed
      : withCreatorAllowed(userId, effectiveAllowed);
  setAllowedUsers('space', id, allowed);

  const row = db.prepare('SELECT * FROM spaces WHERE id = ?').get(id);
  res.status(201).json({ space: mapSpace(row as Parameters<typeof mapSpace>[0]) });
});

export default router;
