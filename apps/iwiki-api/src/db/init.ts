import Database from 'better-sqlite3';
import { mkdirSync } from 'fs';
import { dirname, join } from 'path';
import { fileURLToPath } from 'url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const dataDir = process.env.IWIKI_DATA_DIR ?? join(__dirname, '../../data');
mkdirSync(dataDir, { recursive: true });

const dbPath = join(dataDir, 'iwiki.db');
export const db = new Database(dbPath);

db.pragma('journal_mode = WAL');
db.pragma('foreign_keys = ON');

export function initSchema() {
  db.exec(`
    CREATE TABLE IF NOT EXISTS users (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      role TEXT NOT NULL DEFAULT '编辑者'
    );

    CREATE TABLE IF NOT EXISTS teams (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      description TEXT NOT NULL DEFAULT ''
    );

    CREATE TABLE IF NOT EXISTS spaces (
      id TEXT PRIMARY KEY,
      team_id TEXT NOT NULL REFERENCES teams(id),
      name TEXT NOT NULL,
      description TEXT NOT NULL DEFAULT '',
      visibility TEXT NOT NULL DEFAULT 'public',
      updated_at TEXT NOT NULL,
      owner_id TEXT REFERENCES users(id),
      is_personal INTEGER NOT NULL DEFAULT 0
    );

    CREATE TABLE IF NOT EXISTS space_allowed_users (
      space_id TEXT NOT NULL REFERENCES spaces(id) ON DELETE CASCADE,
      user_id TEXT NOT NULL REFERENCES users(id),
      PRIMARY KEY (space_id, user_id)
    );

    CREATE TABLE IF NOT EXISTS pages (
      id TEXT PRIMARY KEY,
      space_id TEXT NOT NULL REFERENCES spaces(id) ON DELETE CASCADE,
      parent_id TEXT REFERENCES pages(id) ON DELETE SET NULL,
      title TEXT NOT NULL,
      content TEXT NOT NULL DEFAULT '',
      visibility TEXT NOT NULL DEFAULT 'public',
      editor_id TEXT NOT NULL REFERENCES users(id),
      view_count INTEGER NOT NULL DEFAULT 0,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS page_allowed_users (
      page_id TEXT NOT NULL REFERENCES pages(id) ON DELETE CASCADE,
      user_id TEXT NOT NULL REFERENCES users(id),
      PRIMARY KEY (page_id, user_id)
    );

    CREATE TABLE IF NOT EXISTS page_drafts (
      page_id TEXT NOT NULL REFERENCES pages(id) ON DELETE CASCADE,
      user_id TEXT NOT NULL REFERENCES users(id),
      title TEXT NOT NULL,
      content TEXT NOT NULL DEFAULT '',
      visibility TEXT NOT NULL DEFAULT 'public',
      allowed_user_ids TEXT NOT NULL DEFAULT '[]',
      updated_at TEXT NOT NULL,
      PRIMARY KEY (page_id, user_id)
    );

    CREATE TABLE IF NOT EXISTS access_requests (
      id TEXT PRIMARY KEY,
      page_id TEXT NOT NULL REFERENCES pages(id) ON DELETE CASCADE,
      user_id TEXT NOT NULL REFERENCES users(id),
      status TEXT NOT NULL DEFAULT 'pending',
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS access_grants (
      page_id TEXT NOT NULL REFERENCES pages(id) ON DELETE CASCADE,
      user_id TEXT NOT NULL REFERENCES users(id),
      granted_at TEXT NOT NULL,
      PRIMARY KEY (page_id, user_id)
    );

    CREATE TABLE IF NOT EXISTS page_views (
      user_id TEXT NOT NULL REFERENCES users(id),
      page_id TEXT NOT NULL REFERENCES pages(id) ON DELETE CASCADE,
      space_id TEXT NOT NULL,
      viewed_at TEXT NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_page_views_user ON page_views(user_id, viewed_at DESC);

    CREATE TABLE IF NOT EXISTS user_posts (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id),
      title TEXT NOT NULL,
      content TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS platform_admins (
      oauth_id TEXT PRIMARY KEY,
      added_by TEXT REFERENCES users(id),
      added_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS platform_settings (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL DEFAULT '',
      updated_at TEXT NOT NULL,
      updated_by TEXT REFERENCES users(id)
    );
  `);
  ensureUserOAuthColumns();
  ensurePlatformAdminsTable();
  ensurePlatformSettingsTable();
  ensureSpacePersonalColumns();
  ensureSpaceParentColumn();
  ensurePageEditorsTable();
  ensurePageRagChunksTable();
  ensureWikiCollabTables();
  ensureAccessRequestColumns();
  ensureEmailActionTokensTable();
  ensureApiTokensTable();
}

function ensureApiTokensTable() {
  db.exec(`
    CREATE TABLE IF NOT EXISTS api_tokens (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id),
      name TEXT NOT NULL,
      token_hash TEXT NOT NULL UNIQUE,
      created_at TEXT NOT NULL,
      last_used_at TEXT,
      revoked_at TEXT
    );
    CREATE INDEX IF NOT EXISTS idx_api_tokens_user ON api_tokens(user_id);
  `);
}

function ensureAccessRequestColumns() {
  const cols = db.prepare('PRAGMA table_info(access_requests)').all() as { name: string }[];
  const names = new Set(cols.map((c) => c.name));
  if (!names.has('type')) {
    db.exec(`ALTER TABLE access_requests ADD COLUMN type TEXT NOT NULL DEFAULT 'view'`);
  }
  if (!names.has('message')) {
    db.exec(`ALTER TABLE access_requests ADD COLUMN message TEXT NOT NULL DEFAULT ''`);
  }
  if (!names.has('last_notified_at')) {
    db.exec(`ALTER TABLE access_requests ADD COLUMN last_notified_at TEXT`);
  }
}

function ensureEmailActionTokensTable() {
  db.exec(`
    CREATE TABLE IF NOT EXISTS email_action_tokens (
      token_hash TEXT PRIMARY KEY,
      request_id TEXT NOT NULL REFERENCES access_requests(id) ON DELETE CASCADE,
      action TEXT NOT NULL,
      expires_at TEXT NOT NULL,
      used INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_email_action_tokens_request ON email_action_tokens(request_id);
  `);
}

function ensureWikiCollabTables() {
  db.exec(`
    CREATE TABLE IF NOT EXISTS wiki_revision (
      rev_id INTEGER PRIMARY KEY AUTOINCREMENT,
      page_id TEXT NOT NULL REFERENCES pages(id) ON DELETE CASCADE,
      rev_no INTEGER NOT NULL,
      editor_uid TEXT NOT NULL,
      is_snapshot INTEGER NOT NULL DEFAULT 0,
      full_content BLOB NULL,
      reverse_diff BLOB NULL,
      create_ts INTEGER NOT NULL,
      expire_mark INTEGER NOT NULL DEFAULT 0,
      UNIQUE(page_id, rev_no)
    );
    CREATE INDEX IF NOT EXISTS idx_rev_page_no ON wiki_revision(page_id, rev_no);
    CREATE INDEX IF NOT EXISTS idx_rev_expire ON wiki_revision(expire_mark);

    CREATE TABLE IF NOT EXISTS wiki_edit_lock (
      lock_id INTEGER PRIMARY KEY AUTOINCREMENT,
      page_id TEXT NOT NULL UNIQUE REFERENCES pages(id) ON DELETE CASCADE,
      user_id TEXT NOT NULL,
      expire_ts INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS wiki_temp_draft (
      draft_id INTEGER PRIMARY KEY AUTOINCREMENT,
      page_id TEXT NOT NULL,
      user_id TEXT NOT NULL,
      base_rev_no INTEGER NOT NULL,
      conflict_draft BLOB NOT NULL,
      conflict_json BLOB NOT NULL,
      create_ts INTEGER NOT NULL,
      expire_ts INTEGER NOT NULL,
      UNIQUE(page_id, user_id)
    );
    CREATE INDEX IF NOT EXISTS idx_draft_expire ON wiki_temp_draft(expire_ts);
  `);

  const cols = db.prepare('PRAGMA table_info(pages)').all() as { name: string }[];
  if (!cols.some((c) => c.name === 'latest_rev_no')) {
    db.exec(`ALTER TABLE pages ADD COLUMN latest_rev_no INTEGER NOT NULL DEFAULT 0`);
  }
}

function ensurePageRagChunksTable() {
  db.exec(`
    CREATE TABLE IF NOT EXISTS page_rag_chunks (
      id TEXT PRIMARY KEY,
      page_id TEXT NOT NULL REFERENCES pages(id) ON DELETE CASCADE,
      chunk_index INTEGER NOT NULL,
      title TEXT NOT NULL DEFAULT '',
      text TEXT NOT NULL,
      embedding TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_page_rag_chunks_page ON page_rag_chunks(page_id);
  `);
  const cols = db.prepare('PRAGMA table_info(page_rag_chunks)').all() as { name: string }[];
  const names = new Set(cols.map((c) => c.name));
  if (!names.has('heading')) {
    db.exec(`ALTER TABLE page_rag_chunks ADD COLUMN heading TEXT NOT NULL DEFAULT ''`);
  }
  if (!names.has('chunk_version')) {
    db.exec(`ALTER TABLE page_rag_chunks ADD COLUMN chunk_version INTEGER NOT NULL DEFAULT 1`);
  }
}

function ensurePageEditorsTable() {
  db.exec(`
    CREATE TABLE IF NOT EXISTS page_editors (
      page_id TEXT NOT NULL REFERENCES pages(id) ON DELETE CASCADE,
      user_id TEXT NOT NULL REFERENCES users(id),
      PRIMARY KEY (page_id, user_id)
    );
  `);
  db.exec(`
    INSERT OR IGNORE INTO page_editors (page_id, user_id)
    SELECT id, editor_id FROM pages WHERE editor_id IS NOT NULL AND editor_id != ''
  `);
}

function ensureSpaceParentColumn() {
  const cols = db.prepare('PRAGMA table_info(spaces)').all() as { name: string }[];
  const names = new Set(cols.map((c) => c.name));
  if (!names.has('parent_id')) {
    db.exec(`ALTER TABLE spaces ADD COLUMN parent_id TEXT REFERENCES spaces(id) ON DELETE CASCADE`);
  }
}

function ensureSpacePersonalColumns() {
  const cols = db.prepare('PRAGMA table_info(spaces)').all() as { name: string }[];
  const names = new Set(cols.map((c) => c.name));
  if (!names.has('owner_id')) {
    db.exec(`ALTER TABLE spaces ADD COLUMN owner_id TEXT REFERENCES users(id)`);
  }
  if (!names.has('is_personal')) {
    db.exec(`ALTER TABLE spaces ADD COLUMN is_personal INTEGER NOT NULL DEFAULT 0`);
  }
}

function ensurePlatformSettingsTable() {
  const tables = db
    .prepare("SELECT name FROM sqlite_master WHERE type='table' AND name='platform_settings'")
    .get();
  if (!tables) {
    db.exec(`
      CREATE TABLE platform_settings (
        key TEXT PRIMARY KEY,
        value TEXT NOT NULL DEFAULT '',
        updated_at TEXT NOT NULL,
        updated_by TEXT REFERENCES users(id)
      );
    `);
  }
}

function ensurePlatformAdminsTable() {
  const tables = db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name='platform_admins'").get();
  if (!tables) {
    db.exec(`
      CREATE TABLE platform_admins (
        oauth_id TEXT PRIMARY KEY,
        added_by TEXT REFERENCES users(id),
        added_at TEXT NOT NULL
      );
    `);
  }
}

function ensureUserOAuthColumns() {
  const cols = db.prepare('PRAGMA table_info(users)').all() as { name: string }[];
  const names = new Set(cols.map((c) => c.name));
  if (!names.has('oauth_id')) {
    db.exec(`ALTER TABLE users ADD COLUMN oauth_id TEXT`);
    db.exec(`ALTER TABLE users ADD COLUMN email TEXT NOT NULL DEFAULT ''`);
    db.exec(`ALTER TABLE users ADD COLUMN avatar_url TEXT NOT NULL DEFAULT ''`);
    db.exec(`CREATE UNIQUE INDEX IF NOT EXISTS idx_users_oauth_id ON users(oauth_id) WHERE oauth_id IS NOT NULL`);
  }
}

export function isSeeded(): boolean {
  const row = db.prepare('SELECT COUNT(*) as c FROM platform_admins').get() as { c: number };
  return row.c > 0;
}

/** 清空全部业务数据（保留表结构） */
export function resetDatabase() {
  db.exec('PRAGMA foreign_keys = OFF');
  const tables = [
    'page_views',
    'api_tokens',
    'email_action_tokens',
    'access_grants',
    'access_requests',
    'page_drafts',
    'wiki_temp_draft',
    'wiki_edit_lock',
    'wiki_revision',
    'page_rag_chunks',
    'page_editors',
    'page_allowed_users',
    'pages',
    'space_allowed_users',
    'spaces',
    'user_posts',
    'platform_admins',
    'platform_settings',
    'teams',
    'users',
  ];
  for (const table of tables) {
    db.exec(`DELETE FROM ${table}`);
  }
  db.exec('PRAGMA foreign_keys = ON');
  console.log('Database cleared.');
}
