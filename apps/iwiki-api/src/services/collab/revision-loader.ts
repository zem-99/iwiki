import { db } from '../../db/init.js';
import { gunzipText } from './gzip.js';
import { applyForwardPatch } from './diff-generator.js';
import type { WikiRevisionRow } from './types.js';

function listValidRevisions(pageId: string): WikiRevisionRow[] {
  return db
    .prepare(
      `SELECT * FROM wiki_revision
       WHERE page_id = ? AND expire_mark = 0
       ORDER BY rev_no ASC`
    )
    .all(pageId) as WikiRevisionRow[];
}

/** 还原 pageId 在 targetRevNo 的完整文本 */
export function loadRevisionText(pageId: string, targetRevNo: number): string {
  if (targetRevNo <= 0) {
    throw new Error('基线版本已过期，请刷新页面获取最新文档');
  }

  const revs = listValidRevisions(pageId);
  if (!revs.length) {
    throw new Error('基线版本已过期，请刷新页面获取最新文档');
  }

  const target = revs.find((r) => r.rev_no === targetRevNo);
  if (!target && targetRevNo > revs[revs.length - 1]!.rev_no) {
    throw new Error('基线版本已过期，请刷新页面获取最新文档');
  }

  const snapshot = [...revs].reverse().find((r) => r.rev_no <= targetRevNo && r.is_snapshot === 1);
  if (!snapshot?.full_content) {
    throw new Error('基线版本已过期，请刷新页面获取最新文档');
  }

  let text = gunzipText(snapshot.full_content);
  const between = revs.filter((r) => r.rev_no > snapshot.rev_no && r.rev_no <= targetRevNo);

  for (const rev of between) {
    if (rev.is_snapshot === 1 && rev.full_content) {
      text = gunzipText(rev.full_content);
      continue;
    }
    if (!rev.reverse_diff) {
      throw new Error('基线版本已过期，请刷新页面获取最新文档');
    }
    text = applyForwardPatch(text, rev.reverse_diff);
  }

  return text;
}

export function getLatestRevNo(pageId: string): number {
  const row = db
    .prepare(`SELECT MAX(rev_no) AS revNo FROM wiki_revision WHERE page_id = ? AND expire_mark = 0`)
    .get(pageId) as { revNo: number | null } | undefined;
  return row?.revNo ?? 0;
}

export function getLatestPageText(pageId: string): string {
  const latestRevNo = getLatestRevNo(pageId);
  if (latestRevNo === 0) {
    const page = db.prepare('SELECT content FROM pages WHERE id = ?').get(pageId) as
      | { content: string }
      | undefined;
    return page?.content ?? '';
  }
  return loadRevisionText(pageId, latestRevNo);
}
