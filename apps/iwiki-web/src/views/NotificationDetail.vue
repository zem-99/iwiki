<template>
  <div class="notification-detail-page">
    <div class="page-header">
      <div class="header-left">
        <el-button 
          @click="goBack"
          :icon="ArrowLeft"
        >
          返回
        </el-button>
        <h1>通知详情</h1>
      </div>
      <div class="header-actions">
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

    <div v-if="loading" class="loading">
      <el-skeleton :rows="10" animated />
    </div>

    <NotificationDetailComponent 
      v-else
      :notification-id="notificationId"
    />
  </div>
</template>

<script setup lang="ts">
import { ref, onMounted, computed } from 'vue';
import { useRouter, useRoute } from 'vue-router';
import { ArrowLeft } from '@element-plus/icons-vue';
import { ElMessage } from 'element-plus';
import NotificationDetailComponent from '@/components/NotificationDetail.vue';

const router = useRouter();
const route = useRoute();

const notificationId = computed(() => route.params.id as string);
const loading = ref(false);

// 方法
const goBack = () => {
  router.back();
};

const markAsRead = async () => {
  try {
    // 这里可以调用API标记已读，也可以让NotificationDetail组件处理
    ElMessage.success('已标记为已读');
  } catch (error) {
    console.error('标记已读失败:', error);
    ElMessage.error('标记已读失败');
  }
};

const deleteNotification = async () => {
  try {
    await ElMessage.confirm('确定要删除这条通知吗？', '确认删除', {
      confirmButtonText: '确定',
      cancelButtonText: '取消',
      type: 'warning'
    });
    
    // 这里可以调用API删除通知，也可以让NotificationDetail组件处理
    ElMessage.success('删除成功');
    goBack();
  } catch (error) {
    if (error !== 'cancel') {
      console.error('删除通知失败:', error);
      ElMessage.error('删除通知失败');
    }
  }
};

// 生命周期
onMounted(() => {
  // 可以在这里加载通知数据
});
</script>

<style scoped>
.notification-detail-page {
  max-width: 1200px;
  margin: 0 auto;
  padding: 24px;
}

.page-header {
  display: flex;
  justify-content: space-between;
  align-items: center;
  margin-bottom: 24px;
  padding-bottom: 16px;
  border-bottom: 1px solid #e8e8e8;
}

.header-left {
  display: flex;
  align-items: center;
  gap: 16px;
}

.header-left h1 {
  margin: 0;
  font-size: 24px;
  font-weight: 600;
  color: #333;
}

.header-actions {
  display: flex;
  gap: 12px;
}

.loading {
  padding: 40px;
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