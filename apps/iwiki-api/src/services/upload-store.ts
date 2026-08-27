import { existsSync, mkdirSync } from 'fs';
import { dirname, extname, join, resolve } from 'path';
import { fileURLToPath } from 'url';
import { randomBytes } from 'crypto';

const __dirname = dirname(fileURLToPath(import.meta.url));

const ALLOWED_EXT = new Set(['.png', '.jpg', '.jpeg', '.gif', '.webp', '.svg']);

export function getUploadDir(): string {
  const dir = process.env.IWIKI_UPLOAD_DIR
    ? resolve(process.env.IWIKI_UPLOAD_DIR)
    : resolve(__dirname, '../../upload');
  if (!existsSync(dir)) {
    mkdirSync(dir, { recursive: true });
  }
  return dir;
}

export function normalizeImageExt(filename: string, mime?: string): string | null {
  const raw = extname(filename || '').toLowerCase();
  if (ALLOWED_EXT.has(raw)) return raw === '.jpeg' ? '.jpg' : raw;

  const fromMime: Record<string, string> = {
    'image/png': '.png',
    'image/jpeg': '.jpg',
    'image/jpg': '.jpg',
    'image/gif': '.gif',
    'image/webp': '.webp',
    'image/svg+xml': '.svg',
  };
  const m = mime ? fromMime[mime.toLowerCase()] : undefined;
  return m && ALLOWED_EXT.has(m) ? m : null;
}

export function makeUploadFilename(ext: string): string {
  const stamp = Date.now().toString(36);
  const rand = randomBytes(6).toString('hex');
  return `${stamp}-${rand}${ext}`;
}

export function uploadFilePath(filename: string): string {
  return join(getUploadDir(), filename);
}
