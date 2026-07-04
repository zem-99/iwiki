import { db } from '../db/init.js';
import type { OAuthUserInfo } from './oauth-client.js';
import { getUserById } from './permission.js';
import type { User } from '../types.js';
import { ensurePersonalSpace } from './personal-space.js';
import { normalizeAvatarUrl } from './user-avatar.js';

export function upsertOAuthUser(info: OAuthUserInfo): User {
  const oauthId = String(info.user_id);
  const avatarUrl = normalizeAvatarUrl(info.avatar_url) ?? '';

  const existing = db.prepare('SELECT id FROM users WHERE oauth_id = ?').get(oauthId) as
    | { id: string }
    | undefined;

  if (existing) {
    db.prepare(
      'UPDATE users SET name = ?, email = ?, avatar_url = ? WHERE oauth_id = ?'
    ).run(info.name, info.email ?? '', avatarUrl, oauthId);
    const user = getUserById(existing.id)!;
    ensurePersonalSpace(user.id, user.name);
    return user;
  }

  const id = `user-oauth-${oauthId}`;
  db.prepare(
    'INSERT INTO users (id, name, role, oauth_id, email, avatar_url) VALUES (?, ?, ?, ?, ?, ?)'
  ).run(id, info.name, '编辑者', oauthId, info.email ?? '', avatarUrl);

  const user = getUserById(id)!;
  ensurePersonalSpace(user.id, user.name);
  return user;
}
