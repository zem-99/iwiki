import { api } from './api';
import type { 
  Notification, 
  NotificationFilters, 
  NotificationResponse, 
  UnreadCountResponse 
} from '@/types/notification';

export class NotificationAPI {
  /**
   * 获取通知列表
   */
  static async getNotifications(filters: NotificationFilters = {}): Promise<NotificationResponse> {
    const params = new URLSearchParams();
    
    if (filters.type) {
      params.append('type', filters.type);
    }
    if (filters.limit) {
      params.append('limit', filters.limit.toString());
    }
    if (filters.offset) {
      params.append('offset', filters.offset.toString());
    }
    
    const queryString = params.toString();
    const url = queryString ? `/api/notifications?${queryString}` : '/api/notifications';
    
    const response = await api.get(url);
    return response.data;
  }

  /**
   * 获取未读通知数量
   */
  static async getUnreadCount(): Promise<UnreadCountResponse> {
    const response = await api.get('/api/notifications/unread-count');
    return response.data;
  }

  /**
   * 标记通知为已读
   */
  static async markAsRead(notificationId: string): Promise<void> {
    const response = await api.put(`/api/notifications/${notificationId}/read`);
    return response.data;
  }

  /**
   * 批量标记通知为已读
   */
  static async markAllAsRead(type?: string): Promise<void> {
    const params = type ? `?type=${type}` : '';
    const response = await api.put(`/api/notifications/read-all${params}`);
    return response.data;
  }

  /**
   * 删除通知
   */
  static async deleteNotification(notificationId: string): Promise<void> {
    const response = await api.delete(`/api/notifications/${notificationId}`);
    return response.data;
  }

  /**
   * 删除所有通知
   */
  static async deleteAllNotifications(type?: string): Promise<void> {
    const params = type ? `?type=${type}` : '';
    const response = await api.delete(`/api/notifications${params}`);
    return response.data;
  }

  /**
   * 获取通知详情
   */
  static async getNotificationById(notificationId: string): Promise<{ code: number; data: Notification }> {
    const response = await api.get(`/api/notifications/${notificationId}`);
    return response.data;
  }
}