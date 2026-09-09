import { Router } from 'express';
import { nanoid } from 'nanoid';
import { db } from '../db/init.js';
import { authMiddleware } from '../middleware/auth.js';
import { getDefaultTeamId } from '../services/default-team.js';
import {
  canCreateSubSpace,
  canDeleteSpace,
  canManageSpace,
  canViewPage,
  canViewSpace,
  getAllowedUserIdsByPage,
  getGrantedPageIds,
  getParentIdsWithChildren,
  getSpaceRow,
  mapPage,
  mapPageTreeMeta,
  mapSpace,
  getTeamMemberRole,
  setAllowedTeams,
  setAllowedUsers,
  withCreatorAllowed,
} from '../services/permission.js';
import { isPlatformAdmin } from '../services/platform-admin.js';
import type { Visibility } from '../types.js';

const router = Router();
const DEFAULT_CATALOG_LIMIT = 12;
const MAX_CATALOG_LIMIT = 100;

router.get('/', authMiddleware, (req, res) => {
  const rows = db.prepare('SELECT * FROM spaces ORDER BY updated_at DESC').all() as Parameters<
    typeof mapSpace
  >[0][];
  const spaces = rows.map(mapSpace).filter((s) => canViewSpace(s, req.user!.id));

  // 可见文档数：一次聚合查询，避免前端为「空间卡片」拉取整棵文档树
  const userId = req.user!.id;
  const granted = getGrantedPageIds(userId);
  const countRows = db
    .prepare(
      `SELECT id, space_id, parent_id, title, editor_id, visibility, updated_at, editor_mode
       FROM pages`
    )
    .all() as Parameters<typeof mapPageTreeMeta>[0][];
  const allowedByPage = getAllowedUserIdsByPage();
  const spaceById = new Map(spaces.map((s) => [s.id, s] as const));
  const countBySpace = new Map<string, number>();
  for (const row of countRows) {
    const space = spaceById.get(row.space_id);
    if (!space) continue;
    if (
      !canViewPage(mapPageTreeMeta(row, allowedByPage.get(row.id) ?? []), space, userId, granted)
    )
      continue;
    countBySpace.set(row.space_id, (countBySpace.get(row.space_id) ?? 0) + 1);
  }

  res.json({
    spaces: spaces.map((s) => ({ ...s, pageCount: countBySpace.get(s.id) ?? 0 })),
  });
});

/**
 * 按需目录：某空间下一层子空间 + 根级/指定父文档的子页（仅元数据，无正文）
 * query: limit, offset, parentPageId（空=空间根文档）
 */
router.get('/:spaceId/catalog', authMiddleware, (req, res) => {
  const spaceRow = getSpaceRow(req.params.spaceId);
  if (!spaceRow) {
    res.status(404).json({ error: '空间不存在' });
    return;
  }
  const space = mapSpace(spaceRow);
  const userId = req.user!.id;
  if (!canViewSpace(space, userId)) {
    res.status(403).json({ error: '无权查看该空间' });
    return;
  }

  const limitRaw = Number(req.query.limit ?? DEFAULT_CATALOG_LIMIT);
  const offsetRaw = Number(req.query.offset ?? 0);
  const limit = Number.isFinite(limitRaw)
    ? Math.min(MAX_CATALOG_LIMIT, Math.max(1, Math.floor(limitRaw)))
    : DEFAULT_CATALOG_LIMIT;
  const offset = Number.isFinite(offsetRaw) ? Math.max(0, Math.floor(offsetRaw)) : 0;
  const parentPageId =
    typeof req.query.parentPageId === 'string' && req.query.parentPageId.trim()
      ? req.query.parentPageId.trim()
      : null;

  const granted = getGrantedPageIds(userId);

  // 仅空间根层（无 parentPageId）返回子空间
  let childSpaces: ReturnType<typeof mapSpace>[] = [];
  if (!parentPageId) {
    const childRows = db
      .prepare(
        `SELECT * FROM spaces WHERE parent_id = ? ORDER BY name COLLATE NOCASE ASC`
      )
      .all(space.id) as Parameters<typeof mapSpace>[0][];
    childSpaces = childRows.map(mapSpace).filter((s) => canViewSpace(s, userId));
  }

  // 轻量元数据 + 批量可见成员：避免逐页 N+1（正文不取）
  const metaRows = (
    parentPageId
      ? db
          .prepare(
            `SELECT id, space_id, parent_id, title, editor_id, visibility, updated_at, editor_mode
             FROM pages WHERE space_id = ? AND parent_id = ? ORDER BY title COLLATE NOCASE ASC`
          )
          .all(space.id, parentPageId)
      : db
          .prepare(
            `SELECT id, space_id, parent_id, title, editor_id, visibility, updated_at, editor_mode
             FROM pages WHERE space_id = ? AND parent_id IS NULL ORDER BY title COLLATE NOCASE ASC`
          )
          .all(space.id)
  ) as Parameters<typeof mapPageTreeMeta>[0][];
  const allowedByPage = getAllowedUserIdsByPage();
  const visiblePages = metaRows
    .map((row) => mapPageTreeMeta(row, allowedByPage.get(row.id) ?? []))
    .filter((p) => canViewPage(p, space, userId, granted));

  // 子空间 + 文档合并后按 limit 截断（空间根层）
  type Entry =
    | { kind: 'space'; space: (typeof childSpaces)[0] }
    | { kind: 'page'; page: (typeof visiblePages)[0] };

  const entries: Entry[] = parentPageId
    ? visiblePages.map((page) => ({ kind: 'page' as const, page }))
    : [
        ...childSpaces.map((s) => ({ kind: 'space' as const, space: s })),
        ...visiblePages.map((page) => ({ kind: 'page' as const, page })),
      ];

  const total = entries.length;
  const slice = entries.slice(offset, offset + limit);
  const hasMore = offset + slice.length < total;

  const slicePages = slice.filter((e) => e.kind === 'page').map((e) => e.page);
  const parentsWithChildren = getParentIdsWithChildren(slicePages.map((p) => p.id));

  res.json({
    space,
    childSpaces: slice.filter((e) => e.kind === 'space').map((e) => e.space),
    pages: slicePages.map((p) => ({ ...p, hasChildren: parentsWithChildren.has(p.id) })),
    parentPageId,
    total,
    limit,
    offset,
    hasMore,
  });
});

/**
 * 整棵目录：一次性返回空间 + 全部可见后代子空间 + 全部可见文档（仅元数据，无正文）。
 * 每个子空间/文档带 kind 标记（'space' | 'page'），供前端区分渲染。
 */
router.get('/:spaceId/tree', authMiddleware, (req, res) => {
  const spaceRow = getSpaceRow(req.params.spaceId);
  if (!spaceRow) {
    res.status(404).json({ error: '空间不存在' });
    return;
  }
  const space = mapSpace(spaceRow);
  const userId = req.user!.id;
  if (!canViewSpace(space, userId)) {
    res.status(403).json({ error: '无权查看该空间' });
    return;
  }

  const granted = getGrantedPageIds(userId);

  // 当前用户可见的全部空间，按 parentId 分组，用于递归收集后代子空间
  const spaceRows = db.prepare('SELECT * FROM spaces').all() as Parameters<
    typeof mapSpace
  >[0][];
  const visibleByParent = new Map<string, ReturnType<typeof mapSpace>[]>();
  for (const row of spaceRows) {
    const s = mapSpace(row);
    if (!canViewSpace(s, userId)) continue;
    const key = s.parentId ?? '';
    const list = visibleByParent.get(key) ?? [];
    list.push(s);
    visibleByParent.set(key, list);
  }

  const childSpaces: ReturnType<typeof mapSpace>[] = [];
  const collect = (parentId: string) => {
    for (const s of visibleByParent.get(parentId) ?? []) {
      childSpaces.push(s);
      collect(s.id);
    }
  };
  collect(space.id);

  const spaceIds = new Set([space.id, ...childSpaces.map((s) => s.id)]);
  const spaceById = new Map<string, ReturnType<typeof mapSpace>>([
    ...childSpaces.map((s) => [s.id, s] as const),
    [space.id, space],
  ]);

  // 轻量取整库页面元数据（不加载正文 content，避免大字段拖慢进站），
  // 可见成员一次性批量读出，避免逐页 N+1 查询导致目录加载卡顿
  const pageRows = db
    .prepare(
      'SELECT id, space_id, parent_id, title, editor_id, visibility, updated_at, editor_mode FROM pages'
    )
    .all() as Parameters<typeof mapPageTreeMeta>[0][];
  const allowedByPage = getAllowedUserIdsByPage();
  const pages = pageRows
    .filter((row) => spaceIds.has(row.space_id))
    .map((row) => mapPageTreeMeta(row, allowedByPage.get(row.id) ?? []))
    .filter((p) => canViewPage(p, spaceById.get(p.spaceId)!, userId, granted))
    .map((p) => ({ ...p, kind: 'page' as const }))
    .sort((a, b) => a.title.localeCompare(b.title, 'zh'));

  // 结果确定化：子空间按名称排序，避免依赖 DB 插入顺序导致刷新顺序变化
  childSpaces.sort((a, b) => a.name.localeCompare(b.name, 'zh'));

  res.json({
    space,
    childSpaces: childSpaces.map((s) => ({ ...s, kind: 'space' as const })),
    pages,
  });
});

router.post('/', authMiddleware, (req, res) => {
  const {
    name,
    description,
    visibility = 'public',
    allowedUserIds = [],
    allowedTeams = [],
    teamId: requestedTeamId,
    parentId = null,
  } = req.body as {
    name?: string;
    description?: string;
    visibility?: Visibility;
    allowedUserIds?: string[];
    allowedTeams?: { teamId: string; role: 'viewer' | 'editor' }[];
    teamId?: string;
    parentId?: string | null;
  };

  if (!name?.trim()) {
    res.status(400).json({ error: '缺少空间名称' });
    return;
  }

  const userId = req.user!.id;
  let effectiveVisibility = visibility;
  let effectiveAllowed = allowedUserIds;
  let effectiveAllowedTeams = allowedTeams;
  let parent_id: string | null = parentId?.trim() || null;
  let teamId = requestedTeamId?.trim() || getDefaultTeamId();
  let ownerId: string | null = null;
  let isPersonal = 0;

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
    effectiveAllowedTeams = parent.allowedTeams ?? [];
    teamId = parent.teamId;
    if (parent.isPersonal) {
      ownerId = parent.ownerId ?? userId;
      isPersonal = 1;
      effectiveVisibility = 'private';
      effectiveAllowed = withCreatorAllowed(userId, parent.allowedUserIds);
      effectiveAllowedTeams = [];
    }
  } else if (!isPlatformAdmin(userId)) {
    const teamRole = requestedTeamId ? getTeamMemberRole(teamId, userId) : undefined;
    if (teamRole !== 'owner' && teamRole !== 'admin') {
      res.status(403).json({ error: '仅平台管理员或用户组管理员可创建顶级空间' });
      return;
    }
  }

  if (requestedTeamId && !db.prepare('SELECT 1 FROM teams WHERE id = ?').get(teamId)) {
    res.status(404).json({ error: '用户组不存在' });
    return;
  }
  const id = `space-${nanoid(8)}`;
  const now = new Date().toISOString().slice(0, 10);
  db.prepare(
    `INSERT INTO spaces
       (id, team_id, name, description, visibility, updated_at, parent_id, owner_id, is_personal)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(
    id,
    teamId,
    name.trim(),
    description?.trim() ?? '',
    effectiveVisibility,
    now,
    parent_id,
    ownerId,
    isPersonal
  );

  const allowed =
    effectiveVisibility === 'public'
      ? effectiveAllowed
      : withCreatorAllowed(userId, effectiveAllowed);
  setAllowedUsers('space', id, allowed);
  setAllowedTeams(id, effectiveAllowedTeams.filter((item) => item.teamId !== teamId));

  const row = db.prepare('SELECT * FROM spaces WHERE id = ?').get(id);
  res.status(201).json({ space: mapSpace(row as Parameters<typeof mapSpace>[0]) });
});

router.put('/:spaceId', authMiddleware, (req, res) => {
  const row = getSpaceRow(req.params.spaceId);
  if (!row) {
    res.status(404).json({ error: '空间不存在' });
    return;
  }
  const space = mapSpace(row);
  const userId = req.user!.id;
  if (!canManageSpace(space, userId)) {
    res.status(403).json({ error: '无权编辑该空间' });
    return;
  }

  const { name, description, visibility, allowedUserIds, allowedTeams } = req.body as {
    name?: string;
    description?: string;
    visibility?: Visibility;
    allowedUserIds?: string[];
    allowedTeams?: { teamId: string; role: 'viewer' | 'editor' }[];
  };
  if (!name?.trim() && description === undefined && visibility === undefined && allowedUserIds === undefined && allowedTeams === undefined) {
    res.status(400).json({ error: '缺少要更新的字段' });
    return;
  }
  if (name?.trim()) {
    db.prepare('UPDATE spaces SET name = ? WHERE id = ?').run(name.trim(), space.id);
  }
  if (description !== undefined) {
    db.prepare('UPDATE spaces SET description = ? WHERE id = ?').run(
      description.trim(),
      space.id
    );
  }
  if (visibility !== undefined) {
    db.prepare('UPDATE spaces SET visibility = ? WHERE id = ?').run(visibility, space.id);
  }
  if (allowedUserIds !== undefined) {
    setAllowedUsers('space', space.id, visibility === 'public' ? [] : withCreatorAllowed(userId, allowedUserIds));
  }
  if (allowedTeams !== undefined) {
    setAllowedTeams(space.id, allowedTeams.filter((item) => item.teamId !== space.teamId));
  }
  db.prepare('UPDATE spaces SET updated_at = ? WHERE id = ?').run(
    new Date().toISOString().slice(0, 10),
    space.id
  );
  const updated = db.prepare('SELECT * FROM spaces WHERE id = ?').get(space.id);
  res.json({ space: mapSpace(updated as Parameters<typeof mapSpace>[0]) });
});

router.delete('/:spaceId', authMiddleware, (req, res) => {
  const row = getSpaceRow(req.params.spaceId);
  if (!row) {
    res.status(404).json({ error: '空间不存在' });
    return;
  }
  const space = mapSpace(row);
  const userId = req.user!.id;
  if (!canDeleteSpace(space, userId)) {
    res.status(403).json({
      error: space.isPersonal && !space.parentId ? '个人根空间不可删除' : '无权删除该空间',
    });
    return;
  }

  const childCount = db
    .prepare('SELECT COUNT(*) as c FROM spaces WHERE parent_id = ?')
    .get(space.id) as { c: number };
  if (childCount.c > 0) {
    res.status(400).json({ error: '请先删除该空间下的所有子空间' });
    return;
  }
  const pageCount = db
    .prepare('SELECT COUNT(*) as c FROM pages WHERE space_id = ?')
    .get(space.id) as { c: number };
  if (pageCount.c > 0) {
    res.status(400).json({ error: '请先删除该空间下的所有文档' });
    return;
  }

  db.prepare('DELETE FROM spaces WHERE id = ?').run(space.id);
  res.json({ ok: true });
});

export default router;
