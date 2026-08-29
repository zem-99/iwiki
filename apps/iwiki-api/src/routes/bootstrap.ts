import { Router } from 'express';
import { authMiddleware } from '../middleware/auth.js';
import {
  canViewPage,
  canViewSpace,
  canManageSpace,
  canCreateInSpace,
  getGrantedPageIds,
  getSpaceRow,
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
    spaces,
    pages: [],
    grantedPageIds,
    pendingRequestPageIds,
  });
});

export default router;
