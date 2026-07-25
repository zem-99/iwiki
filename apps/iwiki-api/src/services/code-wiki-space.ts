import { db } from '../db/init.js';
import { getDefaultTeamId } from './default-team.js';

/** 全局共享「代码仓库 Wiki」空间（固定 id，启动时 ensure） */
export const CODE_WIKI_SPACE_ID = 'space-code-wiki';

export function ensureCodeWikiSpace() {
  getDefaultTeamId();
  const existing = db.prepare('SELECT id FROM spaces WHERE id = ?').get(CODE_WIKI_SPACE_ID);
  const now = new Date().toISOString().slice(0, 10);
  if (existing) {
    db.prepare(
      `UPDATE spaces SET name = ?, description = ?, visibility = ?, is_personal = 0, owner_id = NULL
       WHERE id = ?`
    ).run(
      '代码仓库 Wiki',
      '由用户从 Git 仓库自动生成的代码文档；全员可查看，生成者可编辑',
      'public',
      CODE_WIKI_SPACE_ID
    );
    return CODE_WIKI_SPACE_ID;
  }
  db.prepare(
    `INSERT INTO spaces (id, team_id, name, description, visibility, updated_at, owner_id, is_personal)
     VALUES (?, ?, ?, ?, ?, ?, NULL, 0)`
  ).run(
    CODE_WIKI_SPACE_ID,
    getDefaultTeamId(),
    '代码仓库 Wiki',
    '由用户从 Git 仓库自动生成的代码文档；全员可查看，生成者可编辑',
    'public',
    now
  );
  return CODE_WIKI_SPACE_ID;
}
