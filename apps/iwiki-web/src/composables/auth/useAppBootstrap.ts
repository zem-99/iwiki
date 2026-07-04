import { watch } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { useAuthStore } from '@/stores/auth';
import { useWikiStore } from '@/stores/wiki';
import { getToken, api } from '@/services/api';
import { loadPersistedUser, clearPersistedAuth, persistAuth } from './oauth-session';
import { isOAuthPending, isPublicPath } from './oauth-guard';

export function useAppBootstrap() {
  const route = useRoute();
  const router = useRouter();
  const auth = useAuthStore();
  const wiki = useWikiStore();

  async function ensureAuthenticated() {
    if (isOAuthPending()) return false;

    const browserPath = window.location.pathname;
    if (isPublicPath(browserPath)) return false;

    if (!getToken()) {
      await router.replace({ name: 'login', query: { redirect: route.fullPath } });
      return false;
    }

    if (auth.user) return true;

    const cached = loadPersistedUser();
    if (cached) {
      auth.user = cached;
      return true;
    }

    const ok = await auth.restoreSession();
    if (!ok) {
      await router.replace({
        name: 'login',
        query: { redirect: route.fullPath, reason: 'session' },
      });
      return false;
    }

    return true;
  }

  async function ensureWikiReady() {
    const userId = auth.user?.id;
    if (wiki.initialized && userId && wiki.currentUser.id === userId) {
      try {
        const { user } = await api.getMe();
        if (user.id === userId) {
          wiki.currentUser = { ...wiki.currentUser, ...user };
          auth.user = { ...auth.user!, ...user };
          const token = getToken();
          if (token) persistAuth(token, auth.user!);
        }
      } catch {
        /* ignore profile refresh errors */
      }
      return;
    }
    if (wiki.initialized && userId && wiki.currentUser.id !== userId) {
      wiki.reset();
    }
    try {
      await wiki.bootstrap();
      if (auth.user && wiki.currentUser.id === auth.user.id) {
        const merged = {
          ...auth.user,
          name: wiki.currentUser.name,
          email: wiki.currentUser.email,
          avatarUrl: wiki.currentUser.avatarUrl,
          isPlatformAdmin: wiki.currentUser.isPlatformAdmin,
        };
        auth.user = merged;
        const token = getToken();
        if (token) persistAuth(token, merged);
      }
    } catch (e) {
      const message = e instanceof Error ? e.message : String(e);
      if (message.includes('用户不存在') || message.includes('未登录')) {
        clearPersistedAuth();
        auth.user = null;
        wiki.reset();
        await router.replace({
          name: 'login',
          query: { redirect: route.fullPath, reason: 'session' },
        });
      }
    }
  }

  async function initApp() {
    await router.isReady();

    const browserPath = window.location.pathname;
    if (isPublicPath(route.path) || isPublicPath(browserPath)) return;
    if (isOAuthPending()) return;

    if (!(await ensureAuthenticated())) return;
    await ensureWikiReady();
  }

  watch(
    () => route.path,
    () => {
      void (async () => {
        await router.isReady();
        const browserPath = window.location.pathname;
        if (
          !isPublicPath(route.path) &&
          !isPublicPath(browserPath) &&
          !isOAuthPending()
        ) {
          await initApp();
        }
      })();
    },
    { immediate: true }
  );

  return { wiki, initApp };
}
