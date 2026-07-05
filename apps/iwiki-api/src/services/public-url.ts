/** 对外链接前缀，生产环境通常为 /iwiki */
export function appPath(path: string): string {
  const base = (process.env.IWIKI_PUBLIC_BASE_PATH ?? '/iwiki').replace(/\/$/, '');
  const normalized = path.startsWith('/') ? path : `/${path}`;
  if (normalized === base || normalized.startsWith(`${base}/`)) {
    return normalized;
  }
  return `${base}${normalized}`;
}
