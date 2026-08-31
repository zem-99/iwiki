<template>
  <div class="notification-list-page">
    <div class="page-header">
      <h1>通知中心</h1>
      <div class="header-actions">
        <button 
          v-if="hasUnreadNotifications"
          @click="markAllAsRead"
          class="btn-primary"
        >
          全部标记已读
        </button>
        <button 
          @click="clearAllNotifications"
          class="btn-danger"
        >
          清空通知
        </button>
      </div>
    </div>

    <!-- 通知类型筛选 -->
    <div class="notification-filters">
      <el-radio-group v-model="selectedType" @change="handleTypeChange">
        <el-radio-button label="">全部</el-radio-button>
        <el-radio-button label="permission_change">权限变更</el-radio-button>
        <el-radio-button label="comment">评论</el-radio-button>
        <el-radio-button label="code_wiki_complete">CodeWiki完成</el-radio-button>
        <el-radio-button label="page_edit">页面编辑</el-radio-button>
        <el-radio-button label="space_invite">空间邀请</el-radio-button>
        <el-radio-button label="team_invite">团队邀请</el-radio-button>
        <el-radio-button label="access_request">访问请求</el-radio-button>
        <el-radio-button label="access_granted">访问授权</el-radio-button>
      </el-radio-group>
    </div>

    <!-- 通知列表 -->
    <div class="notification-container">
      <div v-if="loading" class="loading">
        <el-skeleton :rows="5" animated />
      </div>

      <div v-else-if="notifications.length === 0" class="empty">
        <div class="empty-icon">
          <svg 
            xmlns="http://www.w3.org/2000/svg" 
            width="64" 
            height="64" 
            viewBox="0 0 24 24" 
            fill="none" 
            stroke="currentColor" 
            stroke-width="2" 
            stroke-linecap="round" 
            stroke-linejoin="round"
          >
            <path d="M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9"></path>
            <path d="M13.73 21a2 2 0 0 1-3.46 0"></path>
          </svg>
        </div>
        <h3>暂无通知</h3>
        <p>当有新的通知时，会显示在这里</p>
      </div>

      <div v-else class="notification-items">
        <div 
          v-for="notification in notifications"
          :key="notification.id"
          class="notification-item"
          :class="{ 'unread': !notification.is_read }"
          @click="goToDetail(notification.id)"
        >
          <div class="notification-icon">
            <component 
              :is="getNotificationIcon(notification.type)"
              :class="{ 'unread': !notification.is_read }"
            />
          </div>
          
          <div class="notification-content">
            <div class="notification-title">{{ notification.title }}</div>
            <div class="notification-text">{{ notification.content }}</div>
            <div class="notification-meta">
              <span class="time">{{ formatTime(notification.created_at) }}</span>
              <span v-if="notification.type" class="type">
                {{ formatNotificationType(notification.type) }}
              </span>
            </div>
          </div>
          
          <div class="notification-actions">
            <button 
              v-if="!notification.is_read"
              @click.stop="markAsRead(notification.id)"
              class="btn-mark-read"
            >
              标记已读
            </button>
            <button 
              @click.stop="deleteNotification(notification.id)"
              class="btn-delete"
            >
              删除
            </button>
          </div>
        </div>
      </div>

      <!-- 加载更多 -->
      <div v-if="hasMoreNotifications && !loading" class="load-more">
        <button 
          @click="loadMore"
          class="btn-load-more"
        >
          加载更多
        </button>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { ref, onMounted, computed } from 'vue';
import { useRouter } from 'vue-router';
import { NotificationAPI } from '@/services/notification-api';
import { ElMessage, ElMessageBox } from 'element-plus';
import type { Notification } from '@/types/notification';

const router = useRouter();

// 响应式数据
const notifications = ref<Notification[]>([]);
const loading = ref(false);
const selectedType = ref('');
const pagination = ref({
  limit: 20,
  offset: 0,
  total: 0
});
const hasMoreNotifications = ref(false);

// 计算属性
const hasUnreadNotifications = computed(() => 
  notifications.value.some(n => !n.is_read)
);

// 方法
const loadNotifications = async () => {
  if (loading.value) return;
  
  loading.value = true;
  try {
    const response = await NotificationAPI.getNotifications({
      type: selectedType.value || undefined,
      limit: pagination.value.limit,
      offset: pagination.value.offset
    });
    
    if (response.code === 0) {
      if (pagination.value.offset === 0) {
        notifications.value = response.data;
      } else {
        notifications.value.push(...response.data);
      }
      
      pagination.value = {
        ...pagination.value,
        total: response.pagination?.total || 0
      };
      
      hasMoreNotifications.value = pagination.value.offset + pagination.value.limit < pagination.value.total;
    }
  } catch (error) {
    console.error('加载通知失败:', error);
    ElMessage.error('加载通知失败');
  } finally {
    loading.value = false;
  }
};

const loadMore = () => {
  pagination.value.offset += pagination.value.limit;
  loadNotifications();
};

const markAsRead = async (notificationId: string) => {
  try {
    await NotificationAPI.markAsRead(notificationId);
    const notification = notifications.value.find(n => n.id === notificationId);
    if (notification) {
      notification.is_read = 1;
    }
    ElMessage.success('已标记为已读');
  } catch (error) {
    console.error('标记已读失败:', error);
    ElMessage.error('标记已读失败');
  }
};

const markAllAsRead = async () => {
  try {
    await NotificationAPI.markAllAsRead(selectedType.value || undefined);
    notifications.value.forEach(n => n.is_read = 1);
    ElMessage.success('全部已标记为已读');
  } catch (error) {
    console.error('批量标记已读失败:', error);
    ElMessage.error('批量标记已读失败');
  }
};

const deleteNotification = async (notificationId: string) => {
  try {
    await ElMessageBox.confirm('确定要删除这条通知吗？', '确认删除', {
      confirmButtonText: '确定',
      cancelButtonText: '取消',
      type: 'warning'
    });
    
    await NotificationAPI.deleteNotification(notificationId);
    notifications.value = notifications.value.filter(n => n.id !== notificationId);
    ElMessage.success('删除成功');
  } catch (error) {
    if (error !== 'cancel') {
      console.error('删除通知失败:', error);
      ElMessage.error('删除通知失败');
    }
  }
};

const clearAllNotifications = async () => {
  try {
    await ElMessageBox.confirm('确定要清空所有通知吗？', '确认清空', {
      confirmButtonText: '确定',
      cancelButtonText: '取消',
      type: 'warning'
    });
    
    await NotificationAPI.deleteAllNotifications(selectedType.value || undefined);
    notifications.value = [];
    pagination.value.total = 0;
    hasMoreNotifications.value = false;
    ElMessage.success('清空成功');
  } catch (error) {
    if (error !== 'cancel') {
      console.error('清空通知失败:', error);
      ElMessage.error('清空通知失败');
    }
  }
};

const handleTypeChange = () => {
  pagination.value.offset = 0;
  loadNotifications();
};

const goToDetail = (notificationId: string) => {
  router.push(`/notifications/${notificationId}`);
};

const formatTime = (timeString: string) => {
  const date = new Date(timeString);
  const now = new Date();
  const diff = now.getTime() - date.getTime();
  
  if (diff < 60000) {
    return '刚刚';
  }
  
  if (diff < 3600000) {
    const minutes = Math.floor(diff / 60000);
    return `${minutes}分钟前`;
  }
  
  if (diff < 86400000) {
    const hours = Math.floor(diff / 3600000);
    return `${hours}小时前`;
  }
  
  return date.toLocaleDateString();
};

const formatNotificationType = (type: string) => {
  const typeMap: Record<string, string> = {
    'permission_change': '权限变更',
    'comment': '评论',
    'code_wiki_complete': 'CodeWiki完成',
    'page_edit': '页面编辑',
    'space_invite': '空间邀请',
    'team_invite': '团队邀请',
    'access_request': '访问请求',
    'access_granted': '访问授权'
  };
  
  return typeMap[type] || type;
};

const getNotificationIcon = (type: string) => {
  const iconMap: Record<string, any> = {
    'permission_change': {
      template: `
        <svg xmlns="http://www.w3.org/2000/svg" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
          <path d="M12 2L2 7v10c0 5.55 3.84 10.74 9 12 5.16-1.26 9-6.45 9-12V7l-10-5z"></path>
          <polyline points="9 12 12 15 22 6"></polyline>
        </svg>
      `
    },
    'comment': {
      template: `
        <svg xmlns="http://www.w3.org/2000/svg" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
          <path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"></path>
        </svg>
      `
    },
    'code_wiki_complete': {
      template: `
        <svg xmlns="http://www.w3.org/2000/svg" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
          <polyline points="16 18 22 12 16 6"></polyline>
          <polyline points="8 6 2 12 8 18"></polyline>
        </svg>
      `
    },
    'page_edit': {
      template: `
        <svg xmlns="http://www.w3.org/2000/svg" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
          <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"></path>
          <polyline points="14 2 14 8 20 8"></polyline>
          <line x1="16" y1="13" x2="8" y2="13"></line>
          <line x1="16" y1="17" x2="8" y2="17"></line>
          <polyline points="10 9 9 9 8 9"></polyline>
        </svg>
      `
    },
    'space_invite': {
      template: `
        <svg xmlns="http://www.w3.org/2000/svg" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
          <path d="M16 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"></path>
          <circle cx="8.5" cy="7" r="4"></circle>
          <line x1="20" y1="8" x2="20" y2="14"></line>
          <line x1="23" y1="11" x2="17" y2="11"></line>
        </svg>
      `
    },
    'team_invite': {
      template: `
        <svg xmlns="http://www.w3.org/2000/svg" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
          <path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"></path>
          <circle cx="9" cy="7" r="4"></circle>
          <path d="M23 21v-2a4 4 0 0 0-3-3.87"></path>
          <path d="M16 3.13a4 4 0 0 1 0 7.75"></path>
        </svg>
      `
    },
    'access_request': {
      template: `
        <svg xmlns="http://www.w3.org/2000/svg" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
          <path d="M12 2L2 7v10c0 5.55 3.84 10.74 9 12 5.16-1.26 9-6.45 9-12V7l-10-5z"></path>
        </svg>
      `
    },
    'access_granted': {
      template: `
        <svg xmlns="http://www.w3.org/2000/svg" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
          <path d="M12 2L2 7v10c0 5.55 3.84 10.74 9 12 5.16-1.26 9-6.45 9-12V7l-10-5z"></path>
          <polyline points="9 12 12 15 22 6"></polyline>
        </svg>
      `
    }
  };
  
  return iconMap[type] || {
    template: `
      <svg xmlns="http://www.w3.org/2000/svg" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
        <path d="M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9"></path>
        <path d="M13.73 21a2 2 0 0 1-3.46 0"></path>
      </svg>
    `
  };
};

// 生命周期
onMounted(() => {
  loadNotifications();
});
</script>

<style scoped>
.notification-list-page {
  max-width: 1200px;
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
  color: #333;
}

.header-actions {
  display: flex;
  gap: 12px;
}

.notification-filters {
  margin-bottom: 24px;
  padding: 16px;
  background: #f5f5f5;
  border-radius: 8px;
}

.notification-container {
  background: white;
  border-radius: 8px;
  box-shadow: 0 2px 8px rgba(0, 0, 0, 0.1);
  overflow: hidden;
}

.loading {
  padding: 40px;
}

.empty {
  padding: 60px 40px;
  text-align: center;
  color: #999;
}

.empty-icon {
  margin-bottom: 16px;
  opacity: 0.5;
}

.empty h3 {
  margin: 0 0 8px 0;
  font-size: 20px;
  font-weight: 500;
  color: #666;
}

.empty p {
  margin: 0;
  font-size: 14px;
}

.notification-items {
  max-height: 600px;
  overflow-y: auto;
}

.notification-item {
  display: flex;
  align-items: flex-start;
  padding: 16px;
  border-bottom: 1px solid #f0f0f0;
  cursor: pointer;
  transition: background-color 0.2s;
}

.notification-item:hover {
  background-color: #f8f8f8;
}

.notification-item.unread {
  background-color: #f0f9ff;
  border-left: 3px solid #1890ff;
}

.notification-icon {
  margin-right: 16px;
  flex-shrink: 0;
  color: #999;
}

.notification-icon.unread {
  color: #1890ff;
}

.notification-content {
  flex: 1;
  min-width: 0;
}

.notification-title {
  font-weight: 500;
  color: #333;
  margin-bottom: 4px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.notification-text {
  font-size: 14px;
  color: #666;
  line-height: 1.4;
  margin-bottom: 8px;
  overflow: hidden;
  text-overflow: ellipsis;
  display: -webkit-box;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
}

.notification-meta {
  display: flex;
  gap: 12px;
  align-items: center;
  font-size: 12px;
  color: #999;
}

.type {
  background: #e6f7ff;
  color: #1890ff;
  padding: 2px 6px;
  border-radius: 3px;
  font-size: 11px;
}

.notification-actions {
  display: flex;
  gap: 8px;
  flex-shrink: 0;
}

.btn-mark-read {
  background: #1890ff;
  color: white;
  border: none;
  padding: 4px 12px;
  border-radius: 4px;
  cursor: pointer;
  font-size: 12px;
  transition: all 0.2s;
}

.btn-mark-read:hover {
  background: #40a9ff;
}

.btn-delete {
  background: #ff4d4f;
  color: white;
  border: none;
  padding: 4px 12px;
  border-radius: 4px;
  cursor: pointer;
  font-size: 12px;
  transition: all 0.2s;
}

.btn-delete:hover {
  background: #ff7875;
}

.load-more {
  padding: 16px;
  text-align: center;
  border-top: 1px solid #f0f0f0;
}

.btn-load-more {
  background: #f0f0f0;
  color: #666;
  border: none;
  padding: 8px 24px;
  border-radius: 4px;
  cursor: pointer;
  font-size: 14px;
  transition: all 0.2s;
}

.btn-load-more:hover {
  background: #e0e0e0;
  color: #333;
}

.btn-primary {
  background: #1890ff;
  color: white;
  border: none;
  padding: 8px 16px;
  border-radius: 4px;
  cursor: pointer;
  font-size: 14px;
  transition: all 0.2s;
}

.btn-primary:hover {
  background: #40a9ff;
}

.btn-danger {
  background: #ff4d4f;
  color: white;
  border: none;
  padding: 8px 16px;
  border-radius: 4px;
  cursor: pointer;
  font-size: 14px;
  transition: all 0.2s;
}

.btn-danger:hover {
  background: #ff7875;
}
</style>