import { db } from '../../db/init.js';
import { MAX_INCREMENTAL_REVS } from './types.js';

let lastVacuumAt = 0;
const VACUUM_INTERVAL_MS = 6 * 60 * 60 * 1000;

export function cleanupExpiredConflictDraftsStep(now = Date.now()) {
  db.prepare('DELETE FROM wiki_temp_draft WHERE expire_ts < ?').run(now);
}

export function markExpiredIncrementalRevisions() {
  const pages = db.prepare('SELECT DISTINCT page_id AS pageId FROM wiki_revision').all() as {
    pageId: string;
  }[];

  const markStmt = db.prepare(`
    UPDATE wiki_revision
    SET expire_mark = 1
    WHERE page_id = ?
      AND is_snapshot = 0
      AND expire_mark = 0
      AND rev_no NOT IN (
        SELECT rev_no FROM wiki_revision
        WHERE page_id = ? AND is_snapshot = 0 AND expire_mark = 0
        ORDER BY rev_no DESC
        LIMIT ?
      )
  `);

  for (const { pageId } of pages) {
    markStmt.run(pageId, pageId, MAX_INCREMENTAL_REVS);
  }
}

export function deleteMarkedRevisionsBatch(limit = 100): number {
  const result = db.prepare('DELETE FROM wiki_revision WHERE expire_mark = 1 LIMIT ?').run(limit);
  return result.changes;
}

export function maybeVacuum(now = Date.now()) {
  if (now - lastVacuumAt < VACUUM_INTERVAL_MS) return;
  lastVacuumAt = now;
  try {
    db.exec('VACUUM');
    console.log('[wiki-collab] VACUUM completed');
  } catch (e) {
    console.warn('[wiki-collab] VACUUM failed', e);
  }
}

export function runCollabMaintenance() {
  try {
    cleanupExpiredConflictDraftsStep();
    db.prepare('DELETE FROM wiki_edit_lock WHERE expire_ts < ?').run(Date.now());
    markExpiredIncrementalRevisions();
    let deleted = 0;
    do {
      deleted = deleteMarkedRevisionsBatch(100);
    } while (deleted >= 100);
    maybeVacuum();
  } catch (e) {
    console.warn('[wiki-collab] maintenance error', e);
  }
}
