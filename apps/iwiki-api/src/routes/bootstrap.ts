import { Router } from 'express';
import { authMiddleware } from '../middleware/auth.js';
import {
  canViewPage,
  canViewSpace,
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

router.get('/bootstrap', authMiddleware, (req, res) => {
  const userId = req.user!.id;
  repairPersonalSpaces();
  ensurePersonalSpace(userId, req.user!.name);
  const grantedPageIds = getGrantedPageIds(userId);

  const spaceRows = db.prepare('SELECT * FROM spaces ORDER BY updated_at DESC').all() as Parameters<
    typeof mapSpace
  >[0][];
  const spaces = spaceRows.map(mapSpace).filter((s) => canViewSpace(s, userId));

  const pageRows = db.prepare('SELECT * FROM pages').all() as Parameters<typeof mapPage>[0][];
  const accessiblePages = pageRows
    .map(mapPage)
    .filter((p) => {
      const spaceRow = getSpaceRow(p.spaceId);
      if (!spaceRow) return false;
      return canViewPage(p, mapSpace(spaceRow), userId, grantedPageIds);
    });

  const lockedPages = pageRows
    .map(mapPage)
    .filter((p) => {
      const spaceRow = getSpaceRow(p.spaceId);
      if (!spaceRow) return false;
      const space = mapSpace(spaceRow);
      if (!canViewSpace(space, userId)) return false;
      return !canViewPage(p, space, userId, grantedPageIds);
    })
    .map((p) => ({
      ...p,
      content: '',
      locked: true,
    }));

  const pages = [...accessiblePages, ...lockedPages];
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
    pages,
    grantedPageIds,
    pendingRequestPageIds,
  });
});

export default router;
