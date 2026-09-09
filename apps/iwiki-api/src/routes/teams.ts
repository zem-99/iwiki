import { Router } from 'express';
import { nanoid } from 'nanoid';
import { db } from '../db/init.js';
import { authMiddleware } from '../middleware/auth.js';
import { isPlatformAdmin } from '../services/platform-admin.js';
import { DEFAULT_TEAM_ID } from '../services/default-team.js';
import { NotificationIntegration } from '../services/notification/notification-integration.js';
import type { DocumentTemplate, EditorMode, TeamMemberRole } from '../types.js';

const router = Router();
const ROLES = new Set<TeamMemberRole>(['owner', 'admin', 'member']);
const ROLE_LABEL: Record<TeamMemberRole, string> = {
  owner: '所有者',
  admin: '管理员',
  member: '普通成员'
};

function roleFor(teamId: string, userId: string): TeamMemberRole | undefined {
  return (db.prepare('SELECT role FROM team_members WHERE team_id = ? AND user_id = ?').get(teamId, userId) as { role: TeamMemberRole } | undefined)?.role;
}

function canManage(teamId: string, userId: string) {
  const role = roleFor(teamId, userId);
  return isPlatformAdmin(userId) || role === 'owner' || role === 'admin';
}

function teamExists(teamId: string) {
  return Boolean(db.prepare('SELECT 1 FROM teams WHERE id = ? AND id <> ?').get(teamId, DEFAULT_TEAM_ID));
}

type DocumentTemplateRow = {
  id: string;
  team_id: string;
  name: string;
  description: string;
  content: string;
  editor_mode: string;
  created_by: string;
  created_at: string;
  updated_at: string;
};

function mapDocumentTemplate(row: DocumentTemplateRow): DocumentTemplate {
  return {
    id: row.id,
    teamId: row.team_id,
    name: row.name,
    description: row.description,
    content: row.content,
    editorMode: row.editor_mode === 'markdown' ? 'markdown' : 'rich',
    createdBy: row.created_by,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function normalizeEditorMode(value: unknown): EditorMode {
  return value === 'markdown' ? 'markdown' : 'rich';
}

function canViewTeam(teamId: string, userId: string) {
  return isPlatformAdmin(userId) || Boolean(roleFor(teamId, userId));
}

router.get('/', authMiddleware, (req, res) => {
  const userId = req.user!.id;
  const rows = db.prepare(`
    SELECT t.id, t.name, t.description, t.created_by AS createdBy,
           t.created_at AS createdAt, t.updated_at AS updatedAt, tm.role AS myRole,
           (SELECT COUNT(*) FROM team_members x WHERE x.team_id = t.id) AS memberCount,
           (SELECT COUNT(*) FROM spaces s WHERE s.team_id = t.id) AS spaceCount
    FROM teams t LEFT JOIN team_members tm ON tm.team_id = t.id AND tm.user_id = ?
    WHERE t.id <> ? AND (? = 1 OR tm.user_id IS NOT NULL)
    ORDER BY COALESCE(t.updated_at, t.created_at, '') DESC, t.name COLLATE NOCASE
  `).all(userId, DEFAULT_TEAM_ID, isPlatformAdmin(userId) ? 1 : 0);
  res.json({ teams: rows });
});

router.post('/', authMiddleware, (req, res) => {
  const { name, description = '' } = req.body as { name?: string; description?: string };
  if (!name?.trim()) return void res.status(400).json({ error: '缺少用户组名称' });
  const id = `team-${nanoid(8)}`;
  const now = new Date().toISOString();
  db.transaction(() => {
    db.prepare(`INSERT INTO teams (id, name, description, created_by, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?)`)
      .run(id, name.trim(), description.trim(), req.user!.id, now, now);
    db.prepare(`INSERT INTO team_members (team_id, user_id, role, joined_at, added_by) VALUES (?, ?, 'owner', ?, ?)`)
      .run(id, req.user!.id, now, req.user!.id);
  })();
  res.status(201).json({ team: { id, name: name.trim(), description: description.trim(), myRole: 'owner', memberCount: 1, spaceCount: 0 } });
});

router.get('/:teamId/templates', authMiddleware, (req, res) => {
  const teamId = req.params.teamId;
  const userId = req.user!.id;
  if (!teamExists(teamId)) return void res.status(404).json({ error: '用户组不存在' });
  if (!canViewTeam(teamId, userId)) return void res.status(403).json({ error: '无权查看该团队模板库' });

  const rows = db
    .prepare('SELECT * FROM document_templates WHERE team_id = ? ORDER BY updated_at DESC, name COLLATE NOCASE')
    .all(teamId) as DocumentTemplateRow[];
  res.json({ templates: rows.map(mapDocumentTemplate), canManage: canManage(teamId, userId) });
});

router.post('/:teamId/templates', authMiddleware, (req, res) => {
  const teamId = req.params.teamId;
  const userId = req.user!.id;
  if (!teamExists(teamId)) return void res.status(404).json({ error: '用户组不存在' });
  if (!canManage(teamId, userId)) return void res.status(403).json({ error: '仅团队管理员可新建模板' });

  const { name, description = '', content = '', editorMode = 'rich' } = req.body as {
    name?: string;
    description?: string;
    content?: string;
    editorMode?: EditorMode;
  };
  if (!name?.trim()) return void res.status(400).json({ error: '缺少模板名称' });

  const id = `tpl-${nanoid(10)}`;
  const now = new Date().toISOString();
  db.prepare(`
    INSERT INTO document_templates
      (id, team_id, name, description, content, editor_mode, created_by, created_at, updated_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    id, teamId, name.trim(), description.trim(), content, normalizeEditorMode(editorMode),
    userId, now, now
  );
  const row = db.prepare('SELECT * FROM document_templates WHERE id = ?').get(id) as DocumentTemplateRow;
  res.status(201).json({ template: mapDocumentTemplate(row) });
});

router.put('/:teamId/templates/:templateId', authMiddleware, (req, res) => {
  const { teamId, templateId } = req.params;
  const userId = req.user!.id;
  if (!teamExists(teamId)) return void res.status(404).json({ error: '用户组不存在' });
  if (!canManage(teamId, userId)) return void res.status(403).json({ error: '仅团队管理员可编辑模板' });

  const existing = db
    .prepare('SELECT * FROM document_templates WHERE id = ? AND team_id = ?')
    .get(templateId, teamId) as DocumentTemplateRow | undefined;
  if (!existing) return void res.status(404).json({ error: '模板不存在' });

  const body = req.body as {
    name?: string;
    description?: string;
    content?: string;
    editorMode?: EditorMode;
  };
  const name = body.name === undefined ? existing.name : body.name.trim();
  if (!name) return void res.status(400).json({ error: '模板名称不能为空' });
  const description = body.description === undefined ? existing.description : body.description.trim();
  const content = body.content === undefined ? existing.content : body.content;
  const editorMode = body.editorMode === undefined
    ? normalizeEditorMode(existing.editor_mode)
    : normalizeEditorMode(body.editorMode);
  const now = new Date().toISOString();

  db.prepare(`
    UPDATE document_templates
       SET name = ?, description = ?, content = ?, editor_mode = ?, updated_at = ?
     WHERE id = ? AND team_id = ?
  `).run(name, description, content, editorMode, now, templateId, teamId);
  const row = db.prepare('SELECT * FROM document_templates WHERE id = ?').get(templateId) as DocumentTemplateRow;
  res.json({ template: mapDocumentTemplate(row) });
});

router.delete('/:teamId/templates/:templateId', authMiddleware, (req, res) => {
  const { teamId, templateId } = req.params;
  const userId = req.user!.id;
  if (!teamExists(teamId)) return void res.status(404).json({ error: '用户组不存在' });
  if (!canManage(teamId, userId)) return void res.status(403).json({ error: '仅团队管理员可删除模板' });

  const result = db
    .prepare('DELETE FROM document_templates WHERE id = ? AND team_id = ?')
    .run(templateId, teamId);
  if (!result.changes) return void res.status(404).json({ error: '模板不存在' });
  res.json({ ok: true });
});

router.get('/:teamId', authMiddleware, (req, res) => {
  const id = req.params.teamId;
  if (!teamExists(id)) return void res.status(404).json({ error: '用户组不存在' });
  const myRole = roleFor(id, req.user!.id);
  if (!myRole && !isPlatformAdmin(req.user!.id)) return void res.status(403).json({ error: '无权查看该用户组' });
  const team = db.prepare(`SELECT id, name, description, created_by AS createdBy, created_at AS createdAt, updated_at AS updatedAt FROM teams WHERE id = ?`).get(id);
  const memberCount = (db.prepare('SELECT COUNT(*) c FROM team_members WHERE team_id = ?').get(id) as { c: number }).c;
  const spaceCount = (db.prepare('SELECT COUNT(*) c FROM spaces WHERE team_id = ?').get(id) as { c: number }).c;
  res.json({ team: { ...(team as object), myRole, memberCount, spaceCount } });
});

router.put('/:teamId', authMiddleware, (req, res) => {
  const id = req.params.teamId;
  if (!teamExists(id)) return void res.status(404).json({ error: '用户组不存在' });
  if (!canManage(id, req.user!.id)) return void res.status(403).json({ error: '无权管理该用户组' });
  const { name, description } = req.body as { name?: string; description?: string };
  if (!name?.trim() && description === undefined) return void res.status(400).json({ error: '缺少要更新的字段' });
  if (name?.trim()) db.prepare('UPDATE teams SET name = ? WHERE id = ?').run(name.trim(), id);
  if (description !== undefined) db.prepare('UPDATE teams SET description = ? WHERE id = ?').run(description.trim(), id);
  db.prepare('UPDATE teams SET updated_at = ? WHERE id = ?').run(new Date().toISOString(), id);
  res.json({ team: db.prepare('SELECT id, name, description FROM teams WHERE id = ?').get(id) });
});

router.delete('/:teamId', authMiddleware, (req, res) => {
  const id = req.params.teamId;
  if (!teamExists(id)) return void res.status(404).json({ error: '用户组不存在' });
  if (!isPlatformAdmin(req.user!.id) && roleFor(id, req.user!.id) !== 'owner') return void res.status(403).json({ error: '仅所有者可删除用户组' });
  const count = (db.prepare('SELECT COUNT(*) c FROM spaces WHERE team_id = ?').get(id) as { c: number }).c;
  if (count) return void res.status(409).json({ error: '请先删除或转移该用户组的团队空间' });
  db.prepare('DELETE FROM teams WHERE id = ?').run(id);
  res.json({ ok: true });
});

router.get('/:teamId/members', authMiddleware, (req, res) => {
  const id = req.params.teamId;
  if (!teamExists(id)) return void res.status(404).json({ error: '用户组不存在' });
  if (!roleFor(id, req.user!.id) && !isPlatformAdmin(req.user!.id)) return void res.status(403).json({ error: '无权查看成员' });
  const members = db.prepare(`
    SELECT u.id, u.name, u.email, u.avatar_url AS avatarUrl, tm.role, tm.joined_at AS joinedAt
    FROM team_members tm JOIN users u ON u.id = tm.user_id WHERE tm.team_id = ?
    ORDER BY CASE tm.role WHEN 'owner' THEN 0 WHEN 'admin' THEN 1 ELSE 2 END, u.name COLLATE NOCASE
  `).all(id);
  res.json({ members });
});

router.post('/:teamId/members', authMiddleware, (req, res) => {
  const id = req.params.teamId;
  if (!teamExists(id)) return void res.status(404).json({ error: '用户组不存在' });
  if (!canManage(id, req.user!.id)) return void res.status(403).json({ error: '无权管理成员' });
  const body = req.body as { userIds?: string[]; role?: TeamMemberRole };
  const userIds = [...new Set((body.userIds ?? []).filter(Boolean))];
  const role = body.role ?? 'member';
  if (!userIds.length) return void res.status(400).json({ error: '请选择要添加的用户' });
  if (!ROLES.has(role)) return void res.status(400).json({ error: '成员角色无效' });
  if (role === 'owner' && roleFor(id, req.user!.id) !== 'owner' && !isPlatformAdmin(req.user!.id)) return void res.status(403).json({ error: '仅所有者可添加其他所有者' });
  const now = new Date().toISOString();
  const insert = db.prepare(`INSERT INTO team_members (team_id, user_id, role, joined_at, added_by)
    VALUES (?, ?, ?, ?, ?) ON CONFLICT(team_id, user_id) DO UPDATE SET role = excluded.role`);
  const exists = db.prepare('SELECT 1 FROM users WHERE id = ?');
  try {
    db.transaction(() => {
      for (const userId of userIds) {
        if (!exists.get(userId)) throw new Error(`用户不存在：${userId}`);
        insert.run(id, userId, role, now, req.user!.id);
      }
      db.prepare('UPDATE teams SET updated_at = ? WHERE id = ?').run(now, id);
    })();
  } catch (e) { return void res.status(400).json({ error: e instanceof Error ? e.message : '添加成员失败' }); }
  res.status(201).json({ ok: true, added: userIds.length });
});

router.put('/:teamId/members/:userId', authMiddleware, (req, res) => {
  const id = req.params.teamId;
  if (!canManage(id, req.user!.id)) return void res.status(403).json({ error: '无权管理成员' });
  const { role } = req.body as { role?: TeamMemberRole };
  if (!role || !ROLES.has(role)) return void res.status(400).json({ error: '成员角色无效' });
  const actorRole = roleFor(id, req.user!.id);
  const targetRole = roleFor(id, req.params.userId);
  if (!targetRole) return void res.status(404).json({ error: '成员不存在' });
  if ((role === 'owner' || targetRole === 'owner') && actorRole !== 'owner' && !isPlatformAdmin(req.user!.id)) return void res.status(403).json({ error: '仅所有者可调整所有者身份' });
  if (targetRole === 'owner' && role !== 'owner') {
    const owners = (db.prepare(`SELECT COUNT(*) c FROM team_members WHERE team_id = ? AND role = 'owner'`).get(id) as { c: number }).c;
    if (owners <= 1) return void res.status(409).json({ error: '用户组至少需要保留一名所有者' });
  }
  db.prepare('UPDATE team_members SET role = ? WHERE team_id = ? AND user_id = ?').run(role, id, req.params.userId);
  res.json({ ok: true });

  // 角色实际变更：给被变更用户发送实时通知（失败不影响变更结果）
  if (targetRole && targetRole !== role) {
    const team = db.prepare('SELECT name FROM teams WHERE id = ?').get(id) as { name: string } | undefined;
    void NotificationIntegration.sendTeamRoleChangeNotification(
      req.params.userId,
      id,
      team?.name || '用户组',
      ROLE_LABEL[targetRole],
      ROLE_LABEL[role]
    ).catch(() => { /* 通知失败不影响角色变更 */ });
  }
});

router.delete('/:teamId/members/:userId', authMiddleware, (req, res) => {
  const id = req.params.teamId;
  if (!canManage(id, req.user!.id)) return void res.status(403).json({ error: '无权管理成员' });
  const targetRole = roleFor(id, req.params.userId);
  if (!targetRole) return void res.status(404).json({ error: '成员不存在' });
  if (targetRole === 'owner') return void res.status(409).json({ error: '请先转移或取消所有者身份' });
  db.prepare('DELETE FROM team_members WHERE team_id = ? AND user_id = ?').run(id, req.params.userId);
  res.json({ ok: true });
});

router.get('/:teamId/spaces', authMiddleware, (req, res) => {
  const id = req.params.teamId;
  if (!roleFor(id, req.user!.id) && !isPlatformAdmin(req.user!.id)) return void res.status(403).json({ error: '无权查看团队空间' });
  res.json({ spaces: db.prepare('SELECT * FROM spaces WHERE team_id = ? ORDER BY updated_at DESC').all(id) });
});

export default router;
