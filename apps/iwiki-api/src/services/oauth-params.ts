import { oauthConfig } from '../config/oauth.js';

/** 授权页 query：同时带 appid（SSE Market 新约定）与 app_id（AuthorizeOAuth2App Bind 字段） */
export function buildOAuthAuthorizeParams(state: string) {
  const params = new URLSearchParams({
    appid: oauthConfig.appId,
    redirect_uri: oauthConfig.redirectUri,
    response_type: 'code',
    scope: oauthConfig.scope,
    state,
  });
  params.set('app_id', oauthConfig.appId);
  return params;
}

export function buildOAuthAuthorizeUrl(state: string) {
  const params = buildOAuthAuthorizeParams(state);
  return `${oauthConfig.webBaseUrl}${oauthConfig.authorizePath}?${params}`;
}
