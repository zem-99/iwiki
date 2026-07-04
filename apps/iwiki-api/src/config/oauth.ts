import { loadEnvFile } from './load-env.js';

loadEnvFile();

function trimTrailingSlash(url: string) {
  return url.replace(/\/$/, '');
}

/** SSE Market 前端授权页根地址，如 https://ssemarket.cn/new */
const webBaseUrl = trimTrailingSlash(process.env.OAUTH_BASE_URL ?? 'https://ssemarket.cn');

/** OAuth API 根地址（无 /new），如 https://ssemarket.cn */
const apiBaseUrl = trimTrailingSlash(
  process.env.OAUTH_API_BASE_URL ?? (webBaseUrl.replace(/\/new$/, '') || 'https://ssemarket.cn')
);

export const oauthConfig = {
  webBaseUrl,
  apiBaseUrl,
  appId: process.env.OAUTH_APP_ID ?? '',
  appSecret: process.env.OAUTH_APP_SECRET ?? '',
  redirectUri:
    process.env.OAUTH_REDIRECT_URI ?? 'http://localhost:5173/oauth/callback',
  authorizePath: process.env.OAUTH_AUTHORIZE_PATH ?? '/connect',
  scope: 'read_basic',
};

export function isOAuthConfigured() {
  return Boolean(oauthConfig.appId && oauthConfig.appSecret);
}
