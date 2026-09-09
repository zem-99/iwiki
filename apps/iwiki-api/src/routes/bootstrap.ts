import { Router } from 'express';
import { authMiddleware } from '../middleware/auth.js';
import {
  canViewPage,
  canViewSpace,
  canManageSpace,
  canCreateInSpace,
  getGrantedPageIds,
  getSpaceRow,
  getAllowedUserIdsByPage,
  mapPageTreeMeta,
  mapPage,
  mapSpace,
} from '../services/permission.js';
import { getUserPendingRequestPageIds } from '../services/access-request.js';
import { isPlatformAdmin } from '../services/platform-admin.js';
import { ensurePersonalSpace, repairPersonalSpaces } from '../services/personal-space.js';
import { db } from '../db/init.js';

const router = Router();

/** 进站只返回空间列表（目录骨架），不返回文档正文/全文目录 */
router.get('/bootstrap', authMiddleware, (req, res) => {
  const userId = req.user!.id;
  repairPersonalSpaces();
  ensurePersonalSpace(userId, req.user!.name);
  const grantedPageIds = getGrantedPageIds(userId);

  const spaceRows = db.prepare('SELECT * FROM spaces ORDER BY updated_at DESC').all() as Parameters<
    typeof mapSpace
  >[0][];
  const spaces = spaceRows
    .map(mapSpace)
    .filter((s) => canViewSpace(s, userId))
    .map((s) => ({
      ...s,
      canManage: canManageSpace(s, userId),
      canEdit: canCreateInSpace(s, userId),
    }));

  // 可见文档数统计：侧栏知识库列表直接展示，避免前端为计数再发一次请求。
  // 与 GET /spaces 同一套聚合口径（可见空间内、当前用户可见的文档数）。
  const countRows = db
    .prepare(
      `SELECT id, space_id, parent_id, title, editor_id, visibility, updated_at, editor_mode, published
       FROM pages`
    )
    .all() as Parameters<typeof mapPageTreeMeta>[0][];
  const allowedByPage = getAllowedUserIdsByPage();
  const spaceById = new Map(spaces.map((s) => [s.id, s] as const));
  const countBySpace = new Map<string, number>();
  for (const row of countRows) {
    const space = spaceById.get(row.space_id);
    if (!space) continue;
    if (!canViewPage(mapPageTreeMeta(row, allowedByPage.get(row.id) ?? []), space, userId, grantedPageIds))
      continue;
    countBySpace.set(row.space_id, (countBySpace.get(row.space_id) ?? 0) + 1);
  }

  const pendingRequestPageIds = getUserPendingRequestPageIds(userId);

  res.json({
    user: {
      id: req.user!.id,
      name: req.user!.name,
      email: req.user!.email,
      avatarUrl: req.user!.avatarUrl,
      oauthId: req.user!.oauthId,
      isPlatformAdmin: isPlatformAdmin(req.user!.id),
    },
    spaces: spaces.map((s) => ({ ...s, pageCount: countBySpace.get(s.id) ?? 0 })),
    pages: [],
    grantedPageIds,
    pendingRequestPageIds,
  });
});

export default router;
