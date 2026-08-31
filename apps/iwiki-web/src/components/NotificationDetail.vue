<template>
  <div class="notification-detail">
    <div class="detail-header">
      <h2>{{ notification.title }}</h2>
      <div class="detail-actions">
        <button 
          v-if="!notification.is_read"
          @click="markAsRead"
          class="btn-primary"
        >
          标记已读
        </button>
        <button 
          @click="deleteNotification"
          class="btn-danger"
        >
          删除
        </button>
      </div>
    </div>

    <div class="detail-content">
      <div class="notification-meta">
        <span class="meta-item">
          <svg 
            xmlns="http://www.w3.org/2000/svg" 
            width="16" 
            height="16" 
            viewBox="0 0 24 24" 
            fill="none" 
            stroke="currentColor" 
            stroke-width="2" 
            stroke-linecap="round" 
            stroke-linejoin="round"
          >
            <circle cx="12" cy="12" r="10"></circle>
            <polyline points="12 6 12 12 16 14"></polyline>
          </svg>
          {{ formatTime(notification.created_at) }}
        </span>
        
        <span v-if="notification.read_at" class="meta-item">
          <svg 
            xmlns="http://www.w3.org/2000/svg" 
            width="16" 
            height="16" 
            viewBox="0 0 24 24" 
            fill="none" 
            stroke="currentColor" 
            stroke-width="2" 
            stroke-linecap="round" 
            stroke-linejoin="round"
          >
            <path d="M22 11.08V12a10 10 0 1 1-5.93-9.14"></path>
            <polyline points="22 4 12 14.01 9 11.01"></polyline>
          </svg>
          已读于 {{ formatTime(notification.read_at) }}
        </span>
        
        <span v-if="notification.type" class="meta-item type-badge">
          {{ formatNotificationType(notification.type) }}
        </span>
      </div>

      <div class="notification-body">
        <p>{{ notification.content }}</p>
      </div>

      <!-- 相关信息展示 -->
      <div v-if="notification.metadata" class="related-info">
        <h3>相关信息</h3>
        <div class="info-grid">
          <div v-if="notification.metadata.space_name" class="info-item">
            <label>空间名称:</label>
            <span>{{ notification.metadata.space_name }}</span>
          </div>
          <div v-if="notification.metadata.page_title" class="info-item">
            <label>页面标题:</label>
            <span>{{ notification.metadata.page_title }}</span>
          </div>
          <div v-if="notification.metadata.repo_name" class="info-item">
            <label>仓库名称:</label>
            <span>{{ notification.metadata.repo_name }}</span>
          </div>
          <div v-if="notification.metadata.inviter_name" class="info-item">
            <label>邀请人:</label>
            <span>{{ notification.metadata.inviter_name }}</span>
          </div>
          <div v-if="notification.metadata.commenter_name" class="info-item">
            <label>评论人:</label>
            <span>{{ notification.metadata.commenter_name }}</span>
          </div>
          <div v-if="notification.metadata.permission" class="info-item">
            <label>权限:</label>
            <span>{{ notification.metadata.permission }}</span>
          </div>
          <div v-if="notification.metadata.editor_name" class="info-item">
            <label>编辑人:</label>
            <span>{{ notification.metadata.editor_name }}</span>
          </div>
          <div v-if="notification.metadata.requester_name" class="info-item">
            <label>申请人:</label>
            <span>{{ notification.metadata.requester_name }}</span>
          </div>
        </div>

        <!-- 操作按钮 -->
        <div v-if="notification.metadata && hasRelatedAction" class="action-buttons">
          <button 
            v-if="notification.related_type === 'page' && notification.metadata.page_id"
            @click="goToPage"
            class="btn-primary"
          >
            查看页面
          </button>
          <button 
            v-if="notification.related_type === 'space' && notification.metadata.space_id"
            @click="goToSpace"
            class="btn-primary"
          >
            访问空间
          </button>
          <button 
            v-if="notification.type === 'space_invite' || notification.type === 'team_invite'"
            @click="acceptInvitation"
            class="btn-success"
          >
            接受邀请
          </button>
          <button 
            v-if="notification.type === 'access_request'"
            @click="handleAccessRequest"
            class="btn-primary"
          >
            处理请求
          </button>
        </div>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { ref, onMounted, computed } from 'vue';
import { useRouter, useRoute } from 'vue-router';
import { NotificationAPI } from '@/services/notification-api';
import { ElMessage, ElMessageBox } from 'element-plus';
import type { Notification } from '@/types/notification';

const props = defineProps<{
  notificationId: string;
}>();

const router = useRouter();
const route = useRoute();

const notification = ref<Notification>({
  id: '',
  user_id: '',
  type: '',
  title: '',
  content: '',
  is_read: 0,
  created_at: '',
  metadata: null
});

const loading = ref(false);

// 计算属性
const hasRelatedAction = computed(() => {
  const metadata = notification.value.metadata;
  if (!metadata) return false;
  
  return (
    metadata.page_id || 
    metadata.space_id || 
    notification.value.type === 'space_invite' || 
    notification.value.type === 'team_invite' ||
    notification.value.type === 'access_request'
  );
});

// 方法
const loadNotification = async () => {
  if (loading.value) return;
  
  loading.value = true;
  try {
    const response = await NotificationAPI.getNotificationById(props.notificationId);
    if (response.code === 0) {
      notification.value = response.data;
    }
  } catch (error) {
    console.error('加载通知详情失败:', error);
    ElMessage.error('加载通知详情失败');
  } finally {
    loading.value = false;
  }
};

const markAsRead = async () => {
  try {
    await NotificationAPI.markAsRead(notification.value.id);
    notification.value.is_read = 1;
    ElMessage.success('已标记为已读');
  } catch (error) {
    console.error('标记已读失败:', error);
    ElMessage.error('标记已读失败');
  }
};

const deleteNotification = async () => {
  try {
    await ElMessageBox.confirm('确定要删除这条通知吗？', '确认删除', {
      confirmButtonText: '确定',
      cancelButtonText: '取消',
      type: 'warning'
    });
    
    await NotificationAPI.deleteNotification(notification.value.id);
    ElMessage.success('删除成功');
    
    // 返回通知列表
    router.push('/notifications');
  } catch (error) {
    if (error !== 'cancel') {
      console.error('删除通知失败:', error);
      ElMessage.error('删除通知失败');
    }
  }
};

const formatTime = (timeString: string) => {
  const date = new Date(timeString);
  return date.toLocaleString();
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

const goToPage = () => {
  if (notification.value.metadata?.page_id) {
    router.push(`/page/${notification.value.metadata.page_id}`);
  }
};

const goToSpace = () => {
  if (notification.value.metadata?.space_id) {
    router.push(`/space/${notification.value.metadata.space_id}`);
  }
};

const acceptInvitation = async () => {
  try {
    // 这里调用接受邀请的API
    // await API.acceptInvitation(notification.value.metadata.invitation_id);
    
    ElMessage.success('已接受邀请');
    
    // 刷新通知状态
    await loadNotification();
  } catch (error) {
    console.error('接受邀请失败:', error);
    ElMessage.error('接受邀请失败');
  }
};

const handleAccessRequest = () => {
  // 跳转到访问请求处理页面
  router.push(`/access-requests?notificationId=${notification.value.id}`);
};

// 生命周期
onMounted(() => {
  loadNotification();
});
</script>

<style scoped>
.notification-detail {
  max-width: 800px;
  margin: 0 auto;
  padding: 24px;
  background: white;
  border-radius: 8px;
  box-shadow: 0 2px 8px rgba(0, 0, 0, 0.1);
}

.detail-header {
  display: flex;
  justify-content: space-between;
  align-items: center;
  margin-bottom: 24px;
  padding-bottom: 16px;
  border-bottom: 1px solid #e8e8e8;
}

.detail-header h2 {
  margin: 0;
  font-size: 24px;
  font-weight: 600;
  color: #333;
}

.detail-actions {
  display: flex;
  gap: 12px;
}

.notification-meta {
  display: flex;
  gap: 16px;
  margin-bottom: 20px;
  flex-wrap: wrap;
}

.meta-item {
  display: flex;
  align-items: center;
  gap: 4px;
  color: #666;
  font-size: 14px;
}

.meta-item svg {
  flex-shrink: 0;
}

.type-badge {
  background: #e6f7ff;
  color: #1890ff;
  padding: 2px 8px;
  border-radius: 4px;
  font-size: 12px;
  font-weight: 500;
}

.notification-body {
  margin-bottom: 24px;
  line-height: 1.6;
  color: #333;
}

.related-info {
  border-top: 1px solid #e8e8e8;
  padding-top: 20px;
}

.related-info h3 {
  margin: 0 0 16px 0;
  font-size: 18px;
  font-weight: 600;
  color: #333;
}

.info-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(200px, 1fr));
  gap: 16px;
  margin-bottom: 20px;
}

.info-item {
  display: flex;
  flex-direction: column;
  gap: 4px;
}

.info-item label {
  font-size: 12px;
  color: #999;
  font-weight: 500;
}

.info-item span {
  font-size: 14px;
  color: #333;
}

.action-buttons {
  display: flex;
  gap: 12px;
  flex-wrap: wrap;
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

.btn-success {
  background: #52c41a;
  color: white;
  border: none;
  padding: 8px 16px;
  border-radius: 4px;
  cursor: pointer;
  font-size: 14px;
  transition: all 0.2s;
}

.btn-success:hover {
  background: #73d13d;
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