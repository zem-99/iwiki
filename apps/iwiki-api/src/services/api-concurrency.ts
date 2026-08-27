import type { RequestHandler } from 'express';
import { db } from '../db/init.js';

const SETTINGS_KEY = 'api_max_concurrent';
const DEFAULT_MAX = 32;
const MIN_MAX = 1;
const HARD_MAX = 256;

let inFlight = 0;
let waitQueue: Array<() => void> = [];

function getDbSetting(key: string): string | null {
  const row = db.prepare('SELECT value FROM platform_settings WHERE key = ?').get(key) as
    | { value: string }
    | undefined;
  const value = row?.value?.trim();
  return value || null;
}

export function getApiMaxConcurrent(): number {
  const fromEnv = Number(process.env.API_MAX_CONCURRENT);
  if (Number.isFinite(fromEnv) && fromEnv >= MIN_MAX) {
    return Math.min(HARD_MAX, Math.floor(fromEnv));
  }
  const raw = getDbSetting(SETTINGS_KEY);
  const n = raw ? Number(raw) : DEFAULT_MAX;
  if (!Number.isFinite(n) || n < MIN_MAX) return DEFAULT_MAX;
  return Math.min(HARD_MAX, Math.floor(n));
}

export function setApiMaxConcurrent(value: number, updatedBy: string | null) {
  const n = Math.floor(Number(value));
  if (!Number.isFinite(n) || n < MIN_MAX || n > HARD_MAX) {
    throw new Error(`并发上限须为 ${MIN_MAX}–${HARD_MAX} 的整数`);
  }
  const now = new Date().toISOString();
  db.prepare(
    `INSERT INTO platform_settings (key, value, updated_at, updated_by)
     VALUES (?, ?, ?, ?)
     ON CONFLICT(key) DO UPDATE SET
       value = excluded.value,
       updated_at = excluded.updated_at,
       updated_by = excluded.updated_by`
  ).run(SETTINGS_KEY, String(n), now, updatedBy);
  return n;
}

export function getApiConcurrencyStatus() {
  return {
    maxConcurrent: getApiMaxConcurrent(),
    inFlight,
    queued: waitQueue.length,
    envLocked: Boolean(process.env.API_MAX_CONCURRENT?.trim()),
  };
}

function acquire(): Promise<void> {
  if (inFlight < getApiMaxConcurrent()) {
    inFlight += 1;
    return Promise.resolve();
  }
  return new Promise((resolve) => {
    waitQueue.push(() => {
      inFlight += 1;
      resolve();
    });
  });
}

function release() {
  inFlight = Math.max(0, inFlight - 1);
  const next = waitQueue.shift();
  if (next) next();
}

/** 全局限流：健康检查除外。超出上限的请求排队等待。 */
export const apiConcurrencyMiddleware: RequestHandler = (req, res, next) => {
  if (req.path === '/health' || req.path === '/api/health') {
    next();
    return;
  }

  let released = false;
  const done = () => {
    if (released) return;
    released = true;
    release();
  };

  void acquire()
    .then(() => {
      res.on('finish', done);
      res.on('close', done);
      next();
    })
    .catch((err) => {
      done();
      next(err);
    });
};
