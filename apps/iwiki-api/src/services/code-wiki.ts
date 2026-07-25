import { createHash } from 'crypto';
import { nanoid } from 'nanoid';
import { db } from '../db/init.js';
import { deletePageRecursive, collectPageSubtreeIds } from './page-delete.js';
import { assertCanCreateCodeWiki } from './code-wiki-settings.js';
import { CODE_WIKI_SPACE_ID, ensureCodeWikiSpace } from './code-wiki-space.js';
import { enqueueCodeWikiJob, cancelQueuedJobRow, getCodeWikiQueueSnapshot, purgeCodeWikiJobs } from './code-wiki-queue.js';
import { rmSync } from 'fs';
import { getCodeWikiWorkDir } from './code-wiki-paths.js';
import { resolveCodeWikiModelId } from './code-wiki-llm.js';
import { isPlatformAdmin } from './platform-admin.js';
import {
  assertCanUseCodeWikiPro,
  isCodeWikiProModel,
  reserveCodeWikiProUsage,
  refundCodeWikiProUsage,
} from './code-wiki-pro-quota.js';
import {
  createInitialProgressDetail,
  parseProgressDetail,
  type ProgressDetail,
} from './code-wiki-progress.js';
import { clearCheckpoint } from './code-wiki-checkpoint.js';

export type CodeWikiStatus =
  | 'pending'
  | 'cloning'
  | 'analyzing'
  | 'writing'
  | 'indexing'
  | 'ready'
  | 'failed'
  | 'updating';

export type CodeWikiRow = {
  id: string;
  user_id: string;
  repo_url: string;
  repo_url_norm: string;
  repo_name: string;
  default_branch: string | null;
  head_commit: string | null;
  status: CodeWikiStatus;
  progress: number;
  stage_message: string;
  root_page_id: string | null;
  space_id: string;
  error_message: string | null;
  model_id: string | null;
  progress_detail: string | null;
  created_at: string;
  updated_at: string;
};

/** 规范化 Git URL，用于去重（支持 https / git@ / ssh） */
export function normalizeRepoUrl(raw: string): { norm: string; name: string } | null {
  let s = raw.trim();
  if (!s) return null;
  const ssh = s.match(/^git@([^:]+):(.+)$/i);
  if (ssh) {
    s = `https://${ssh[1]}/${ssh[2]}`;
  }
  s = s.replace(/^ssh:\/\/git@/i, 'https://');
  s = s.replace(/^git:\/\//i, 'https://');
  if (!/^https?:\/\//i.test(s)) {
    if (/^[\w.-]+\/[\w.-]+\/[\w.-]+/.test(s) || /^[\w.-]+\.[\w.-]+\/.+/.test(s)) {
      s = `https://${s}`;
    } else {
      return null;
    }
  }
  try {
    const u = new URL(s);
    let path = u.pathname.replace(/\/+/g, '/').replace(/\/$/, '');
    if (path.endsWith('.git')) path = path.slice(0, -4);
    if (!path || path === '/') return null;
    const parts = path.split('/').filter(Boolean);
    const name = parts[parts.length - 1] || 'repo';
    const host = u.hostname.toLowerCase();
    return { norm: `${host}${path}`.toLowerCase(), name };
  } catch {
    return null;
  }
}

export function mapCodeWiki(row: CodeWikiRow) {
  const detail = parseProgressDetail(row.progress_detail);
  return {
    id: row.id,
    userId: row.user_id,
    repoUrl: row.repo_url,
    repoUrlNorm: row.repo_url_norm,
    repoName: row.repo_name,
    defaultBranch: row.default_branch,
    headCommit: row.head_commit,
    status: row.status,
    progress: row.progress,
    stageMessage: row.stage_message,
    rootPageId: row.root_page_id,
    spaceId: row.space_id,
    errorMessage: row.error_message,
    modelId: row.model_id,
    progressDetail: detail,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export function getCodeWikiRow(id: string): CodeWikiRow | undefined {
  return db.prepare('SELECT * FROM code_wikis WHERE id = ?').get(id) as CodeWikiRow | undefined;
}

export function listUserCodeWikis(userId: string) {
  const rows = db
    .prepare('SELECT * FROM code_wikis WHERE user_id = ? ORDER BY updated_at DESC')
    .all(userId) as CodeWikiRow[];
  return rows.map(mapCodeWiki);
}

export function updateCodeWikiProgress(
  id: string,
  patch: Partial<{
    status: CodeWikiStatus;
    progress: number;
    stageMessage: string;
    errorMessage: string | null;
    headCommit: string | null;
    defaultBranch: string | null;
    rootPageId: string | null;
    repoName: string;
    modelId: string | null;
    progressDetail: ProgressDetail | null;
  }>
) {
  const row = getCodeWikiRow(id);
  if (!row) return;
  const now = new Date().toISOString();
  const detailJson =
    patch.progressDetail !== undefined
      ? patch.progressDetail
        ? JSON.stringify(patch.progressDetail)
        : null
      : row.progress_detail;
  db.prepare(
    `UPDATE code_wikis SET
      status = ?,
      progress = ?,
      stage_message = ?,
      error_message = ?,
      head_commit = ?,
      default_branch = ?,
      root_page_id = ?,
      repo_name = ?,
      model_id = ?,
      progress_detail = ?,
      updated_at = ?
     WHERE id = ?`
  ).run(
    patch.status ?? row.status,
    patch.progress ?? row.progress,
    patch.stageMessage ?? row.stage_message,
    patch.errorMessage !== undefined ? patch.errorMessage : row.error_message,
    patch.headCommit !== undefined ? patch.headCommit : row.head_commit,
    patch.defaultBranch !== undefined ? patch.defaultBranch : row.default_branch,
    patch.rootPageId !== undefined ? patch.rootPageId : row.root_page_id,
    patch.repoName ?? row.repo_name,
    patch.modelId !== undefined ? patch.modelId : row.model_id,
    detailJson,
    now,
    id
  );
}

export type RegisterResult =
  | { kind: 'created'; wiki: ReturnType<typeof mapCodeWiki> }
  | { kind: 'existing'; wiki: ReturnType<typeof mapCodeWiki> };

export function registerCodeWiki(
  userId: string,
  repoUrl: string,
  modelId?: string | null
): RegisterResult {
  const parsed = normalizeRepoUrl(repoUrl);
  if (!parsed) {
    throw Object.assign(new Error('无法识别为有效的 Git 仓库地址'), { status: 400 });
  }
  ensureCodeWikiSpace();
  const resolvedModel = resolveCodeWikiModelId(modelId, { isAdmin: isPlatformAdmin(userId) });

  const existing = db
    .prepare('SELECT * FROM code_wikis WHERE user_id = ? AND repo_url_norm = ?')
    .get(userId, parsed.norm) as CodeWikiRow | undefined;
  if (existing) {
    if (existing.status === 'failed') {
      return {
        kind: 'existing',
        wiki: requestCodeWikiUpdate(userId, existing.id, modelId ?? existing.model_id),
      };
    }
    return { kind: 'existing', wiki: mapCodeWiki(existing) };
  }

  assertCanCreateCodeWiki(userId);
  assertCanUseCodeWikiPro(userId, resolvedModel);

  const id = `cw-${nanoid(8)}`;
  const now = new Date().toISOString();
  const detail = createInitialProgressDetail(resolvedModel);
  db.prepare(
    `INSERT INTO code_wikis (
      id, user_id, repo_url, repo_url_norm, repo_name, status, progress, stage_message,
      space_id, model_id, progress_detail, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, 'pending', 0, '排队中', ?, ?, ?, ?, ?)`
  ).run(
    id,
    userId,
    repoUrl.trim(),
    parsed.norm,
    parsed.name,
    CODE_WIKI_SPACE_ID,
    resolvedModel,
    JSON.stringify(detail),
    now,
    now
  );

  const jobId = enqueueCodeWikiJob(id, 'generate');
  if (isCodeWikiProModel(resolvedModel)) {
    reserveCodeWikiProUsage({ userId, codeWikiId: id, mode: 'generate', jobId });
  }
  return { kind: 'created', wiki: mapCodeWiki(getCodeWikiRow(id)!) };
}

export function requestCodeWikiUpdate(
  userId: string,
  id: string,
  modelId?: string | null
) {
  const row = getCodeWikiRow(id);
  if (!row) throw Object.assign(new Error('记录不存在'), { status: 404 });
  if (row.user_id !== userId) throw Object.assign(new Error('无权操作'), { status: 403 });
  if (row.status !== 'ready' && row.status !== 'failed') {
    throw Object.assign(new Error('当前状态不可更新，请等待生成完成'), { status: 400 });
  }
  const resolvedModel = resolveCodeWikiModelId(modelId ?? row.model_id, {
    isAdmin: isPlatformAdmin(userId),
  });
  assertCanUseCodeWikiPro(userId, resolvedModel);
  const detail = createInitialProgressDetail(resolvedModel);
  const mode = row.root_page_id ? 'update' : 'generate';
  updateCodeWikiProgress(id, {
    status: 'updating',
    progress: 0,
    stageMessage: row.status === 'failed' ? '排队重试中' : '排队更新中',
    errorMessage: null,
    modelId: resolvedModel,
    progressDetail: detail,
  });
  const jobId = enqueueCodeWikiJob(id, mode);
  if (isCodeWikiProModel(resolvedModel)) {
    reserveCodeWikiProUsage({ userId, codeWikiId: id, mode, jobId });
  }
  return mapCodeWiki(getCodeWikiRow(id)!);
}

/** 删除登记，并递归删除对应 wiki 文档树、队列任务与工作目录（生成中也可删，闭环停跑） */
export function deleteCodeWiki(userId: string, id: string, asAdmin = false) {
  const row = getCodeWikiRow(id);
  if (!row) throw Object.assign(new Error('记录不存在'), { status: 404 });
  if (!asAdmin && row.user_id !== userId) {
    throw Object.assign(new Error('无权删除'), { status: 403 });
  }

  const deletedPageIds =
    row.root_page_id && db.prepare('SELECT id FROM pages WHERE id = ?').get(row.root_page_id)
      ? collectPageSubtreeIds(row.root_page_id)
      : [];

  const workDir = getCodeWikiWorkDir(id);

  const tx = db.transaction(() => {
    // 先清全部任务（含 running），流水线收尾见登记已删则不再续跑
    const purgedJobs = purgeCodeWikiJobs(id);
    // 未开跑的 Pro 预留退还；已 consumed 保留计入限额
    refundCodeWikiProUsage(id);
    db.prepare('UPDATE code_wikis SET root_page_id = NULL, updated_at = ? WHERE id = ?').run(
      new Date().toISOString(),
      id
    );
    if (row.root_page_id) {
      deletePageRecursive(row.root_page_id);
    }
    db.prepare('DELETE FROM code_wikis WHERE id = ?').run(id);
    return purgedJobs;
  });
  const purgedJobs = tx();

  try {
    clearCheckpoint(workDir);
  } catch {
    /* ignore */
  }
  try {
    rmSync(workDir, { recursive: true, force: true });
  } catch {
    /* ignore */
  }
  return { deletedId: id, deletedPageIds, purgedJobs };
}

/**
 * 取消排队中的任务（尚未开始执行）。
 * - 首次生成且无文档：删除登记（释放配额）
 * - 更新排队：取消任务并恢复 ready
 */
export function cancelQueuedCodeWiki(userId: string, id: string, asAdmin = false) {
  const row = getCodeWikiRow(id);
  if (!row) throw Object.assign(new Error('记录不存在'), { status: 404 });
  if (!asAdmin && row.user_id !== userId) {
    throw Object.assign(new Error('无权操作'), { status: 403 });
  }

  const snap = getCodeWikiQueueSnapshot(id);
  if (snap.jobStatus === 'running') {
    throw Object.assign(new Error('任务已开始生成，无法取消排队'), { status: 400 });
  }
  if (snap.jobStatus !== 'queued') {
    throw Object.assign(new Error('当前不在排队中，无需取消'), { status: 400 });
  }

  const removed = cancelQueuedJobRow(id);
  if (!removed) {
    throw Object.assign(new Error('任务已开始生成，无法取消排队'), { status: 400 });
  }
  refundCodeWikiProUsage(id);

  // 已有文档：取消更新排队，回到可阅读状态
  if (row.root_page_id) {
    updateCodeWikiProgress(id, {
      status: 'ready',
      progress: 100,
      stageMessage: '已取消更新排队',
      errorMessage: null,
    });
    const next = getCodeWikiRow(id)!;
    return {
      kind: 'reverted' as const,
      wiki: {
        ...mapCodeWiki(next),
        queue: getCodeWikiQueueSnapshot(id),
      },
    };
  }

  // 尚未产出文档：整单删除
  const deleted = deleteCodeWiki(userId, id, asAdmin);
  return { kind: 'deleted' as const, ...deleted };
}

export function hashContent(content: string): string {
  return createHash('sha256').update(content).digest('hex');
}

export function upsertCodeWikiFileHash(
  codeWikiId: string,
  path: string,
  contentHash: string,
  pageId?: string | null
) {
  const now = new Date().toISOString();
  db.prepare(
    `INSERT INTO code_wiki_files (code_wiki_id, path, content_hash, page_id, updated_at)
     VALUES (?, ?, ?, ?, ?)
     ON CONFLICT(code_wiki_id, path) DO UPDATE SET
       content_hash = excluded.content_hash,
       page_id = COALESCE(excluded.page_id, code_wiki_files.page_id),
       updated_at = excluded.updated_at`
  ).run(codeWikiId, path, contentHash, pageId ?? null, now);
}

export function listCodeWikiFileHashes(codeWikiId: string) {
  return db
    .prepare('SELECT path, content_hash, page_id FROM code_wiki_files WHERE code_wiki_id = ?')
    .all(codeWikiId) as { path: string; content_hash: string; page_id: string | null }[];
}

export function clearCodeWikiFileHashes(codeWikiId: string) {
  db.prepare('DELETE FROM code_wiki_files WHERE code_wiki_id = ?').run(codeWikiId);
}
