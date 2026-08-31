import { createRouter, createWebHistory } from 'vue-router';
import NotificationList from '@/views/NotificationList.vue';
import NotificationDetail from '@/views/NotificationDetail.vue';

const router = createRouter({
  history: createWebHistory(),
  routes: [
    {
      path: '/notifications',
      name: 'NotificationList',
      component: NotificationList,
      meta: {
        title: '通知中心',
        requiresAuth: true
      }
    },
    {
      path: '/notifications/:id',
      name: 'NotificationDetail',
      component: NotificationDetail,
      meta: {
        title: '通知详情',
        requiresAuth: true
      }
    }
  ]
});

export default router;