import { db } from '../db/init.js';

const KEY_USERNAME = 'code_wiki_git_gitee_username';
const KEY_SECRET = 'code_wiki_git_gitee_secret';

const ENV_USERNAME = 'CODE_WIKI_GITEE_USERNAME';
const ENV_SECRET = 'CODE_WIKI_GITEE_TOKEN';

export type GitHostCredential = {
  host: 'gitee';
  username: string;
  secret: string;
};

export type GitCredentialAdminStatus = {
  host: 'gitee';
  configured: boolean;
  source: 'env' | 'database' | null;
  username: string | null;
  maskedSecret: string | null;
  envLocked: boolean;
};

function getDbSetting(key: string): string | null {
  const row = db.prepare('SELECT value FROM platform_settings WHERE key = ?').get(key) as
    | { value: string }
    | undefined;
  const value = row?.value?.trim();
  return value || null;
}

function setDbSetting(key: string, value: string, updatedBy: string) {
  const now = new Date().toISOString();
  db.prepare(
    `INSERT INTO platform_settings (key, value, updated_at, updated_by)
     VALUES (?, ?, ?, ?)
     ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at, updated_by = excluded.updated_by`
  ).run(key, value, now, updatedBy);
}

function maskSecret(secret: string): string {
  const trimmed = secret.trim();
  if (trimmed.length <= 8) return '****';
  return `${trimmed.slice(0, 3)}****${trimmed.slice(-4)}`;
}

function getEnvGiteeCred(): GitHostCredential | null {
  const username = process.env[ENV_USERNAME]?.trim();
  const secret = process.env[ENV_SECRET]?.trim();
  if (!username || !secret) return null;
  return { host: 'gitee', username, secret };
}

function getDbGiteeCred(): GitHostCredential | null {
  const username = getDbSetting(KEY_USERNAME);
  const secret = getDbSetting(KEY_SECRET);
  if (!username || !secret) return null;
  return { host: 'gitee', username, secret };
}

/** 运行时取凭证：环境变量优先于数据库 */
export function getGiteeGitCredential(): GitHostCredential | null {
  return getEnvGiteeCred() ?? getDbGiteeCred();
}

/**
 * 按仓库 host 解析可用凭证（目前仅 Gitee；后续可扩展 GitHub PAT）。
 */
export function getGitCredentialForHost(hostname: string): GitHostCredential | null {
  if (hostname.toLowerCase().includes('gitee')) {
    return getGiteeGitCredential();
  }
  return null;
}

export function getGiteeGitCredentialForAdmin(): GitCredentialAdminStatus {
  const env = getEnvGiteeCred();
  if (env) {
    return {
      host: 'gitee',
      configured: true,
      source: 'env',
      username: env.username,
      maskedSecret: maskSecret(env.secret),
      envLocked: true,
    };
  }
  const dbCred = getDbGiteeCred();
  if (dbCred) {
    return {
      host: 'gitee',
      configured: true,
      source: 'database',
      username: dbCred.username,
      maskedSecret: maskSecret(dbCred.secret),
      envLocked: false,
    };
  }
  return {
    host: 'gitee',
    configured: false,
    source: null,
    username: null,
    maskedSecret: null,
    envLocked: false,
  };
}

export function setGiteeGitCredential(
  input: { username: string; secret: string },
  updatedBy: string
) {
  if (getEnvGiteeCred()) {
    throw new Error(
      `当前由环境变量 ${ENV_USERNAME} / ${ENV_SECRET} 提供，请改 .env 或清除环境变量后再在后台保存`
    );
  }
  const username = input.username.trim();
  const secret = input.secret.trim();
  if (!username) throw new Error('缺少 Gitee 用户名');
  if (!secret) throw new Error('缺少 Gitee 密码或私人令牌');
  setDbSetting(KEY_USERNAME, username, updatedBy);
  setDbSetting(KEY_SECRET, secret, updatedBy);
  return getGiteeGitCredentialForAdmin();
}

export function clearGiteeGitCredential() {
  if (getEnvGiteeCred()) {
    throw new Error(
      `当前由环境变量 ${ENV_USERNAME} / ${ENV_SECRET} 提供，无法在后台清除`
    );
  }
  db.prepare('DELETE FROM platform_settings WHERE key = ?').run(KEY_USERNAME);
  db.prepare('DELETE FROM platform_settings WHERE key = ?').run(KEY_SECRET);
  return getGiteeGitCredentialForAdmin();
}
