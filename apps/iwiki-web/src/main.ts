import { createApp } from 'vue';
import { createPinia } from 'pinia';
import SseUi from '@sse/ui';
import '@/styles/iwiki-theme.css';

import App from './App.vue';
import router from './router';
import { bootGuardOAuthCallback } from '@/composables/auth/oauth-guard';

bootGuardOAuthCallback();

const app = createApp(App);
app.use(createPinia());
app.use(router);
app.use(SseUi);

router.isReady().then(() => {
  app.mount('#app');
});
