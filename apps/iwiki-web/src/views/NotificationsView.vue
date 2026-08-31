<template>
  <div class="notifications-view">
    <div class="page-header">
      <h1>通知中心</h1>
      <div class="header-actions">
        <button 
          v-if="unreadCount > 0" 
          class="mark-all-read-btn"
          @click="markAllAsRead"
        >
          全部标记为已读
        </button>
      </div>
    </div>
    
    <div class="filters">
      <div class="filter-group">
        <button 
          v-for="filter in filters" 
          :key="filter.value"
          class="filter-btn"
          :class="{ active: currentFilter === filter.value }"
          @click="currentFilter = filter.value"
        >
          {{ filter.label }}
          <span v-if="filter.count && filter.count > 0" class="filter-count">
            {{ filter.count }}
          </span>
        </button>
      </div>
    </div>
    
    <div v-if="loading" class="loading-state">
      <div class="loading-spinner"></div>
      <p>加载中...</p>
    </div>
    
    <div v-else-if="filteredNotifications.length === 0" class="empty-state">
      <div class="empty-icon">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
          <path d="M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9"></path>
          <path d="M13.73 21a2 2 0 0 1-3.46 0"></path>
        </svg>
      </div>
      <h3>暂无通知</h3>
      <p>{{ currentFilter === 'unread' ? '没有未读通知' : '没有通知记录' }}</p>
    </div>
    
    <div v-else class="notifications-list">
      <div 
        v-for="notification in filteredNotifications" 
        :key="notification.id"
        class="notification-item"
        :class="{ 'unread': notification.isRead === 0 }"
      >
        <div class="notification-icon">
          <svg 
            :viewBox="getNotificationIcon(notification.type)" 
            fill="none" 
            stroke="currentColor" 
            stroke-width="2"
          >
            <path :d="getNotificationIcon(notification.type)"></path>
          </svg>
        </div>
        
        <div class="notification-content">
          <div class="notification-header">
            <h4 class="notification-title">{{ notification.title }}</h4>
            <span class="notification-time">{{ formatTime(notification.createdAt) }}</span>
          </div>
          
          <p class="notification-text">{{ notification.content }}</p>
          
          <div v-if="notification.metadata" class="notification-meta">
            <span 
              v-for="(value, key) in notification.metadata" 
              :key="key"
              class="meta-tag"
            >
              {{ key }}: {{ value }}
            </span>
          </div>
          
          <div class="notification-actions">
            <button 
              v-if="notification.isRead === 0"
              class="mark-read-btn"
              @click="markAsRead(notification.id)"
            >
              标记为已读
            </button>
          </div>
        </div>
      </div>
    </div>
    
    <div v-if="hasMore" class="load-more">
      <button 
        class="load-more-btn"
        @click="loadMore"
        :disabled="loadingMore"
      >
        {{ loadingMore ? '加载中...' : '加载更多' }}
      </button>
    </div>
  </div>
</template>

<script setup lang="ts">
import { ref, computed, onMounted, onUnmounted } from 'vue';
import { getWebSocketService, type NotificationData } from '@/services/websocket';

const wsService = getWebSocketService();

const loading = ref(true);
const loadingMore = ref(false);
const notifications = ref<NotificationData[]>([]);
const unreadCount = ref(0);
const currentFilter = ref('all');
const currentPage = ref(0);
const hasMore = ref(true);

const filters = computed(() => [
  { label: '全部', value: 'all', count: notifications.value.length },
  { label: '未读', value: 'unread', count: notifications.value.filter(n => n.isRead === 0).length }
]);

const filteredNotifications = computed(() => {
  if (currentFilter.value === 'unread') {
    return notifications.value.filter(n => n.isRead === 0);
  }
  return notifications.value;
});

// 初始化
onMounted(() => {
  // 监听WebSocket连接状态
  wsService.isConnected.value = true;
  
  // 监听通知数据
  wsService.on('notifications-data', (data: { notifications: NotificationData[]; count: number }) => {
    notifications.value = data.notifications;
    unreadCount.value = data.count;
    loading.value = false;
  });
  
  // 监听新通知
  wsService.on('new-notification', (notification: NotificationData) => {
    notifications.value.unshift(notification);
    unreadCount.value++;
  });
  
  // 监听未读计数更新
  wsService.on('unread-count-updated', (data: { count: number }) => {
    unreadCount.value = data.count;
  });
  
  // 请求初始通知数据
  loadNotifications();
});

// 组件卸载时断开连接
onUnmounted(() => {
  wsService.disconnect();
});

// 加载通知数据
const loadNotifications = () => {
  loading.value = true;
  currentPage.value = 0;
  hasMore.value = true;
  
  // 这里可以调用API获取通知数据
  // 简化处理，直接使用WebSocket服务
  wsService.send('get-notifications', { page: 0, limit: 20 });
};

// 加载更多
const loadMore = () => {
  if (loadingMore.value || !hasMore.value) return;
  
  loadingMore.value = true;
  currentPage.value++;
  
  // 这里可以调用API加载更多通知
  // 简化处理，模拟加载更多
  setTimeout(() => {
    hasMore.value = false;
    loadingMore.value = false;
  }, 1000);
};

// 标记单个通知为已读
const markAsRead = (notificationId: string) => {
  wsService.markNotificationAsRead(notificationId);
};

// 标记所有通知为已读
const markAllAsRead = () => {
  wsService.markAllNotificationsAsRead();
  // 更新本地状态
  notifications.value.forEach(n => {
    n.isRead = 1;
  });
  unreadCount.value = 0;
};

// 格式化时间
const formatTime = (timestamp: string) => {
  const date = new Date(timestamp);
  const now = new Date();
  const diff = now.getTime() - date.getTime();
  
  // 小于1分钟
  if (diff < 60000) return '刚刚';
  
  // 小于1小时
  if (diff < 3600000) return `${Math.floor(diff / 60000)} 分钟前`;
  
  // 小于1天
  if (diff < 86400000) return `${Math.floor(diff / 3600000)} 小时前`;
  
  // 小于7天
  if (diff < 604800000) return `${Math.floor(diff / 86400000)} 天前`;
  
  // 显示日期
  return date.toLocaleDateString();
};

// 获取通知图标
const getNotificationIcon = (type: string) => {
  switch (type) {
    case 'permission_change':
      return 'M12 15v2m-6 4h12a2 2 0 002-2v-6a2 2 0 00-2-2H6a2 2 0 00-2 2v6a2 2 0 002 2zm10-10V7a4 4 0 00-8 0v4h8z';
    case 'comment':
      return 'M17 8h2a2 2 0 012 2v6a2 2 0 01-2 2h-2v4l-4-4H9a1.994 1.994 0 01-1.414-.586m0 0L11 14h4a2 2 0 002-2V6a2 2 0 00-2-2H5a2 2 0 00-2 2v6a2 2 0 002 2h2v4l.586-.586z';
    case 'code_wiki_complete':
      return 'M10 20l4-16m4 4l4 4-4 4M6 16l-4-4 4-4';
    case 'page_edit':
      return 'M11 5H6a2 2 0 00-2 2v11a2 2 0 002 2h11a2 2 0 002-2v-5m-1.414-9.414a2 2 0 112.828 2.828L11.828 15H9v-2.828l8.586-8.586z';
    case 'access_request':
      return 'M8 12h.01M12 12h.01M16 12h.01M21 12c0 4.418-4.03 8-9 8a9.863 9.863 0 01-4.255-.949L3 20l1.395-3.72C3.512 15.042 3 13.574 3 12c0-4.418 4.03-8 9-8s9 3.582 9 8z';
    default:
      return 'M15 17h5l-1.405-1.405A2.032 2.032 0 0118 14.158V11a6.002 6.002 0 00-4-5.659V5a2 2 0 10-4 0v.341C7.67 6.165 6 8.388 6 11v3.159c0 .538-.214 1.055-.595 1.436L4 17h5m6 0v1a3 3 0 11-6 0v-1m6 0H9';
  }
};
</script>

<style scoped>
.notifications-view {
  max-width: 800px;
  margin: 0 auto;
  padding: 24px;
}

.page-header {
  display: flex;
  justify-content: space-between;
  align-items: center;
  margin-bottom: 24px;
}

.page-header h1 {
  margin: 0;
  font-size: 28px;
  font-weight: 600;
  color: #1f2937;
}

.header-actions {
  display: flex;
  gap: 12px;
}

.mark-all-read-btn {
  background: #3b82f6;
  color: white;
  border: none;
  padding: 8px 16px;
  border-radius: 6px;
  font-size: 14px;
  font-weight: 500;
  cursor: pointer;
  transition: background-color 0.2s;
}

.mark-all-read-btn:hover {
  background-color: #2563eb;
}

.filters {
  display: flex;
  gap: 8px;
  margin-bottom: 24px;
  border-bottom: 1px solid #e5e7eb;
  padding-bottom: 12px;
}

.filter-btn {
  background: none;
  border: none;
  padding: 8px 16px;
  border-radius: 6px;
  font-size: 14px;
  color: #6b7280;
  cursor: pointer;
  transition: all 0.2s;
  display: flex;
  align-items: center;
  gap: 6px;
}

.filter-btn:hover {
  color: #374151;
  background-color: #f3f4f6;
}

.filter-btn.active {
  color: #3b82f6;
  background-color: #eff6ff;
}

.filter-count {
  background-color: #e5e7eb;
  color: #374151;
  font-size: 12px;
  padding: 2px 6px;
  border-radius: 12px;
  min-width: 20px;
  text-align: center;
}

.filter-btn.active .filter-count {
  background-color: #3b82f6;
  color: white;
}

.loading-state {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  padding: 48px;
  color: #9ca3af;
}

.loading-spinner {
  width: 40px;
  height: 40px;
  border: 3px solid #e5e7eb;
  border-top-color: #3b82f6;
  border-radius: 50%;
  animation: spin 1s linear infinite;
  margin-bottom: 16px;
}

@keyframes spin {
  to { transform: rotate(360deg); }
}

.empty-state {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  padding: 48px;
  text-align: center;
  color: #9ca3af;
}

.empty-icon {
  width: 64px;
  height: 64px;
  margin-bottom: 16px;
  color: #d1d5db;
}

.empty-state h3 {
  margin: 0 0 8px 0;
  font-size: 18px;
  font-weight: 500;
  color: #374151;
}

.empty-state p {
  margin: 0;
  font-size: 14px;
}

.notifications-list {
  display: flex;
  flex-direction: column;
  gap: 12px;
}

.notification-item {
  display: flex;
  gap: 16px;
  padding: 16px;
  background: white;
  border: 1px solid #e5e7eb;
  border-radius: 8px;
  transition: all 0.2s;
  cursor: pointer;
}

.notification-item:hover {
  border-color: #d1d5db;
  box-shadow: 0 1px 3px rgba(0, 0, 0, 0.1);
}

.notification-item.unread {
  background-color: #eff6ff;
  border-color: #3b82f6;
}

.notification-icon {
  flex-shrink: 0;
  width: 40px;
  height: 40px;
  color: #3b82f6;
  background-color: #eff6ff;
  border-radius: 50%;
  display: flex;
  align-items: center;
  justify-content: center;
}

.notification-content {
  flex: 1;
  min-width: 0;
}

.notification-header {
  display: flex;
  justify-content: space-between;
  align-items: flex-start;
  margin-bottom: 8px;
}

.notification-title {
  margin: 0;
  font-size: 16px;
  font-weight: 500;
  color: #1f2937;
}

.notification-time {
  font-size: 12px;
  color: #9ca3af;
  white-space: nowrap;
}

.notification-text {
  margin: 0 0 12px 0;
  font-size: 14px;
  color: #6b7280;
  line-height: 1.5;
}

.notification-meta {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  margin-bottom: 12px;
}

.meta-tag {
  background-color: #f3f4f6;
  color: #374151;
  font-size: 12px;
  padding: 2px 8px;
  border-radius: 4px;
}

.notification-actions {
  display: flex;
  justify-content: flex-end;
}

.mark-read-btn {
  background: #10b981;
  color: white;
  border: none;
  padding: 6px 12px;
  border-radius: 4px;
  font-size: 12px;
  font-weight: 500;
  cursor: pointer;
  transition: background-color 0.2s;
}

.mark-read-btn:hover {
  background-color: #059669;
}

.load-more {
  display: flex;
  justify-content: center;
  margin-top: 24px;
}

.load-more-btn {
  background: white;
  color: #3b82f6;
  border: 1px solid #3b82f6;
  padding: 8px 16px;
  border-radius: 6px;
  font-size: 14px;
  font-weight: 500;
  cursor: pointer;
  transition: all 0.2s;
}

.load-more-btn:hover:not(:disabled) {
  background-color: #eff6ff;
}

.load-more-btn:disabled {
  opacity: 0.5;
  cursor: not-allowed;
}
</style>