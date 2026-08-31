import { ref, onUnmounted } from 'vue';

interface WebSocketOptions {
  url: string;
  token?: string;
  autoReconnect?: boolean;
  maxReconnectAttempts?: number;
  reconnectInterval?: number;
}

interface NotificationData {
  id: string;
  type: 'permission_change' | 'comment' | 'code_wiki_complete' | 'page_edit' | 'access_request';
  title: string;
  content: string;
  relatedId?: string;
  relatedType?: string;
  isRead: number;
  createdAt: string;
  readAt?: string;
  metadata?: Record<string, any>;
}

interface WebSocketMessage {
  type: string;
  data: any;
}

export class WebSocketService {
  private socket: WebSocket | null = null;
  private reconnectAttempts = 0;
  private reconnectTimer: number | null = null;
  private listeners: Map<string, Function[]> = new Map();
  
  public isConnected = ref(false);
  public notifications = ref<NotificationData[]>([]);
  public unreadCount = ref(0);

  constructor(private options: WebSocketOptions) {
    this.options = {
      autoReconnect: true,
      maxReconnectAttempts: 5,
      reconnectInterval: 3000,
      ...options
    };
  }

  /**
   * 连接WebSocket
   */
  connect() {
    try {
      const url = this.options.url;
      const token = this.options.token;
      
      // 构建WebSocket URL
      const wsUrl = token ? `${url}?token=${token}` : url;
      
      this.socket = new WebSocket(wsUrl);
      
      this.socket.onopen = () => {
        console.log('WebSocket connected');
        this.isConnected.value = true;
        this.reconnectAttempts = 0;
        
        // 发送登录消息
        this.send('login', { userId: this.getCurrentUserId() });
        
        // 请求通知数据
        this.send('get-notifications');
      };

      this.socket.onmessage = (event) => {
        try {
          const message: WebSocketMessage = JSON.parse(event.data);
          this.handleMessage(message);
        } catch (error) {
          console.error('Error parsing WebSocket message:', error);
        }
      };

      this.socket.onclose = () => {
        console.log('WebSocket disconnected');
        this.isConnected.value = false;
        
        // 尝试重连
        if (this.options.autoReconnect && this.reconnectAttempts < this.options.maxReconnectAttempts!) {
          this.reconnectTimer = window.setTimeout(() => {
            this.reconnectAttempts++;
            console.log(`Attempting to reconnect... (${this.reconnectAttempts}/${this.options.maxReconnectAttempts})`);
            this.connect();
          }, this.options.reconnectInterval);
        }
      };

      this.socket.onerror = (error) => {
        console.error('WebSocket error:', error);
      };
    } catch (error) {
      console.error('Failed to connect to WebSocket:', error);
    }
  }

  /**
   * 断开连接
   */
  disconnect() {
    if (this.reconnectTimer) {
      clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
    
    if (this.socket) {
      this.socket.close();
      this.socket = null;
    }
    
    this.isConnected.value = false;
  }

  /**
   * 发送消息
   */
  send(type: string, data?: any) {
    if (this.socket && this.socket.readyState === WebSocket.OPEN) {
      this.socket.send(JSON.stringify({ type, data }));
    } else {
      console.warn('WebSocket is not connected');
    }
  }

  /**
   * 处理接收到的消息
   */
  private handleMessage(message: WebSocketMessage) {
    const { type, data } = message;
    
    // 调用对应类型的监听器
    const listeners = this.listeners.get(type);
    if (listeners) {
      listeners.forEach(listener => listener(data));
    }
    
    // 处理特定类型的消息
    switch (type) {
      case 'notifications-data':
        this.handleNotificationsData(data);
        break;
      case 'new-notification':
        this.handleNewNotification(data);
        break;
      case 'notification-read':
        this.handleNotificationRead(data);
        break;
      case 'unread-count-updated':
        this.handleUnreadCountUpdated(data);
        break;
    }
  }

  /**
   * 处理通知数据
   */
  private handleNotificationsData(data: { notifications: NotificationData[]; count: number }) {
    this.notifications.value = data.notifications;
    this.unreadCount.value = data.count;
  }

  /**
   * 处理新通知
   */
  private handleNewNotification(notification: NotificationData) {
    this.notifications.value.unshift(notification);
    this.unreadCount.value++;
    
    // 显示通知（浏览器通知）
    this.showBrowserNotification(notification);
  }

  /**
   * 处理通知已读
   */
  private handleNotificationRead(data: { notificationId: string }) {
    const notification = this.notifications.value.find(n => n.id === data.notificationId);
    if (notification && notification.isRead === 0) {
      notification.isRead = 1;
      notification.readAt = new Date().toISOString();
      this.unreadCount.value = Math.max(0, this.unreadCount.value - 1);
    }
  }

  /**
   * 处理未读计数更新
   */
  private handleUnreadCountUpdated(data: { count: number }) {
    this.unreadCount.value = data.count;
  }

  /**
   * 显示浏览器通知
   */
  private showBrowserNotification(notification: NotificationData) {
    // 检查浏览器通知权限
    if (Notification.permission === 'granted') {
      new Notification(notification.title, {
        body: notification.content,
        icon: '/favicon.ico',
        tag: notification.id
      });
    } else if (Notification.permission !== 'denied') {
      // 请求通知权限
      Notification.requestPermission().then(permission => {
        if (permission === 'granted') {
          new Notification(notification.title, {
            body: notification.content,
            icon: '/favicon.ico',
            tag: notification.id
          });
        }
      });
    }
  }

  /**
   * 添加消息监听器
   */
  on(type: string, callback: Function) {
    if (!this.listeners.has(type)) {
      this.listeners.set(type, []);
    }
    this.listeners.get(type)!.push(callback);
  }

  /**
   * 移除消息监听器
   */
  off(type: string, callback: Function) {
    const listeners = this.listeners.get(type);
    if (listeners) {
      const index = listeners.indexOf(callback);
      if (index > -1) {
        listeners.splice(index, 1);
      }
    }
  }

  /**
   * 获取当前用户ID（从localStorage或token中获取）
   */
  private getCurrentUserId(): string {
    // 这里可以从localStorage或JWT token中获取用户ID
    // 简化处理，返回一个固定值
    return localStorage.getItem('userId') || '';
  }

  /**
   * 标记通知为已读
   */
  markNotificationAsRead(notificationId: string) {
    this.send('mark-notification-read', { notificationId });
  }

  /**
   * 标记所有通知为已读
   */
  markAllNotificationsAsRead() {
    this.send('mark-all-notifications-read');
  }
}

// 创建WebSocket服务实例
let wsService: WebSocketService | null = null;

export function getWebSocketService(): WebSocketService {
  if (!wsService) {
    // 从环境变量获取WebSocket URL
    const wsUrl = import.meta.env.VITE_WS_URL || `ws://${window.location.hostname}:3002`;
    const token = localStorage.getItem('token');
    
    wsService = new WebSocketService({
      url: wsUrl,
      token: token || undefined
    });
  }
  
  return wsService;
}

// Vue组合式API
export function useWebSocket() {
  const service = getWebSocketService();
  
  // 组件挂载时连接
  onUnmounted(() => {
    // 组件卸载时断开连接
    service.disconnect();
  });
  
  return {
    isConnected: service.isConnected,
    notifications: service.notifications,
    unreadCount: service.unreadCount,
    markNotificationAsRead: service.markNotificationAsRead.bind(service),
    markAllNotificationsAsRead: service.markAllNotificationsAsRead.bind(service)
  };
}