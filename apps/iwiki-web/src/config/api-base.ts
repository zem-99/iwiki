/** 生产: https://ssemarket.cn/iwiki-api；开发: /api（Vite 代理） */
const raw = (import.meta.env.VITE_API_BASE as string | undefined)?.trim() || '/api';

export function apiUrl(path: string): string {
  const normalized = path.startsWith('/') ? path : `/${path}`;
  return `${raw.replace(/\/$/, '')}${normalized}`;
}
