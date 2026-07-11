import { db } from '../db/init.js';
import { appPath } from './public-url.js';
import {
  addPageEditor,
  getSpaceRow,
  getUserById,
  mapPage,
  mapSpace,
} from './permission.js';
import {
  buildApprovalRequestMail,
  buildApprovalResultMail,
  isMailConfigured,
  mailConfig,
  sendMail,
} from './mailer.js';
import { createEmailActionToken, invalidateRequestTokens } from './email-action.js';

export type AccessRequestType = 'view' | 'edit';

export type AccessRequestRow = {
  id: string;
  page_id: string;
  user_id: string;
  status: string;
  created_at: string;
  type: AccessRequestType;
  message: string;
  last_notified_at: string | null;
};

export function getAccessRequestRow(requestId: string): AccessRequestRow | undefined {
  return db.prepare('SELECT * FROM access_requests WHERE id = ?').get(requestId) as
    | AccessRequestRow
    | undefined;
}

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
    type: (row.type ?? 'view') as AccessRequestType,
    message: row.message ?? '',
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
    lastNotifiedAt: row.last_notified_at,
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

/** 审批落库：更新状态并授予对应权限（view → access_grants；edit → page_editors） */
export function applyAccessRequestDecision(
  request: AccessRequestRow,
  action: 'approve' | 'reject'
): AccessRequestRow {
  const status = action === 'approve' ? 'approved' : 'rejected';
  db.prepare('UPDATE access_requests SET status = ? WHERE id = ?').run(status, request.id);
  if (action === 'approve') {
    const now = new Date().toISOString();
    if ((request.type ?? 'view') === 'edit') {
      addPageEditor(request.page_id, request.user_id);
    } else {
      db.prepare(`
        INSERT INTO access_grants (page_id, user_id, granted_at) VALUES (?, ?, ?)
        ON CONFLICT(page_id, user_id) DO NOTHING
      `).run(request.page_id, request.user_id, now);
    }
  }
  invalidateRequestTokens(request.id);
  return getAccessRequestRow(request.id)!;
}

function pageWebUrl(spaceId: string, pageId: string): string {
  return `${mailConfig.publicWebUrl}/space/${spaceId}/page/${pageId}`;
}

/** 审批人邮箱：文档创建人 + 平台管理员（去重、有 email 的） */
export function getApproverEmails(pageEditorId: string): string[] {
  const emails = new Set<string>();
  const creator = getUserById(pageEditorId);
  if (creator?.email?.trim()) emails.add(creator.email.trim());
  const adminRows = db
    .prepare(
      `SELECT u.email FROM users u
       INNER JOIN platform_admins pa ON pa.oauth_id = u.oauth_id
       WHERE u.email IS NOT NULL AND u.email != ''`
    )
    .all() as { email: string }[];
  for (const r of adminRows) emails.add(r.email.trim());
  return [...emails].filter(Boolean);
}

/** 发送审批提醒邮件（含一键通过/拒绝链接），返回收件人数 */
export async function sendApprovalRequestMail(request: AccessRequestRow): Promise<number> {
  if (!isMailConfigured()) {
    throw new Error('未配置邮件服务');
  }
  const detail = mapAccessRequestDetail(request);
  const recipients = getApproverEmails(detail.approverId);
  if (!recipients.length) {
    throw new Error('审批人均未设置邮箱，无法发送提醒');
  }
  const approveToken = createEmailActionToken(request.id, 'approve');
  const rejectToken = createEmailActionToken(request.id, 'reject');
  const actionBase = `${mailConfig.publicApiUrl}/api/permissions/email-action?token=`;

  const { subject, html } = buildApprovalRequestMail({
    applicantName: detail.userName,
    pageTitle: detail.pageTitle,
    requestType: detail.type,
    message: detail.message,
    createdAt: detail.createdAt,
    approveUrl: `${actionBase}${approveToken}`,
    rejectUrl: `${actionBase}${rejectToken}`,
    detailUrl: `${mailConfig.publicWebUrl}/me?tab=approvals`,
  });
  await sendMail(recipients, subject, html);
  db.prepare('UPDATE access_requests SET last_notified_at = ? WHERE id = ?').run(
    new Date().toISOString(),
    request.id
  );
  return recipients.length;
}

/** 审批结果通知申请人（无邮箱 / 未配置 SMTP 时静默跳过） */
export function notifyApplicantResult(request: AccessRequestRow, approved: boolean) {
  if (!isMailConfigured()) return;
  const applicant = getUserById(request.user_id);
  const email = applicant?.email?.trim();
  if (!email) return;
  const detail = mapAccessRequestDetail(request);
  const { subject, html } = buildApprovalResultMail({
    applicantName: detail.userName,
    pageTitle: detail.pageTitle,
    requestType: detail.type,
    approved,
    pageUrl: pageWebUrl(detail.spaceId, detail.pageId),
  });
  sendMail(email, subject, html, { kind: 'result' }).catch((e) => {
    console.error('[mail] 审批结果邮件发送失败:', e instanceof Error ? e.message : e);
  });
}
