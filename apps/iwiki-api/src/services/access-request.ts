import { db } from '../db/init.js';
import { appPath } from './public-url.js';
import {
  getSpaceRow,
  getUserById,
  mapPage,
  mapSpace,
} from './permission.js';

export type AccessRequestRow = {
  id: string;
  page_id: string;
  user_id: string;
  status: string;
  created_at: string;
};

export function mapAccessRequestDetail(row: AccessRequestRow) {
  const pageRow = db.prepare('SELECT * FROM pages WHERE id = ?').get(row.page_id) as
    | Parameters<typeof mapPage>[0]
    | undefined;
  const page = pageRow ? mapPage(pageRow) : null;
  const spaceRow = page ? getSpaceRow(page.spaceId) : undefined;
  const space = spaceRow ? mapSpace(spaceRow) : null;
  const applicant = getUserById(row.user_id);
  const approver = page ? getUserById(page.editorId) : undefined;

  return {
    id: row.id,
    pageId: row.page_id,
    pageTitle: page?.title ?? row.page_id,
    pageVisibility: page?.visibility ?? 'restricted',
    spaceId: page?.spaceId ?? '',
    spaceName: space?.name ?? '',
    userId: row.user_id,
    userName: applicant?.name ?? row.user_id,
    approverId: page?.editorId ?? '',
    approverName: approver?.name ?? '未知',
    status: row.status as 'pending' | 'approved' | 'rejected',
    createdAt: row.created_at,
    approvalPath: page
      ? appPath(`/me?tab=approvals&pageId=${page.id}`)
      : appPath('/me?tab=approvals'),
    pagePath: page ? appPath(`/space/${page.spaceId}/page/${page.id}`) : '',
  };
}

export function getUserPendingRequestPageIds(userId: string): string[] {
  const rows = db
    .prepare(
      'SELECT page_id FROM access_requests WHERE user_id = ? AND status = ?'
    )
    .all(userId, 'pending') as { page_id: string }[];
  return rows.map((r) => r.page_id);
}
