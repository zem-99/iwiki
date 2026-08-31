import { Server as SocketIOServer } from 'socket.io';
import { createServer } from 'http';
import { Server } from 'express';
import { authMiddleware } from '../middleware/auth.js';
import { getUserNotifications, getUnreadNotificationCount } from './notification-service.js';

interface ConnectedUser {
  userId: string;
  socketId: string;
}

// 存储连接的用户
const connectedUsers: ConnectedUser[] = [];

/**
 * WebSocket服务类
 */
export class WebSocketService {
  private io: SocketIOServer;
  private server: Server;

  constructor(app: Server) {
    this.server = createServer(app);
    this.io = new SocketIOServer(this.server, {
      cors: {
        origin: process.env.CORS_ORIGIN || "http://localhost:5173",
        methods: ["GET", "POST"]
      }
    });

    this.setupConnectionHandlers();
  }

  /**
   * 设置连接处理器
   */
  private setupConnectionHandlers() {
    this.io.use((socket, next) => {
      // 从认证token中获取用户信息
      const token = socket.handshake.auth.token;
      if (!token) {
        return next(new Error('Authentication error'));
      }

      // 这里可以添加JWT验证逻辑
      // 为了简化示例，我们假设token是有效的
      next();
    });

    this.io.on('connection', (socket) => {
      console.log(`User connected: ${socket.id}`);

      // 用户登录
      socket.on('login', (data: { userId: string }) => {
        if (data.userId) {
          // 添加到已连接用户列表
          connectedUsers.push({
            userId: data.userId,
            socketId: socket.id
          });

          // 加入用户房间
          socket.join(`user:${data.userId}`);

          console.log(`User ${data.userId} logged in with socket ${socket.id}`);
          
          // 发送初始通知数据
          this.sendUserNotifications(data.userId, socket);
        }
      });

      // 用户登出
      socket.on('logout', () => {
        // 从已连接用户列表中移除
        const index = connectedUsers.findIndex(u => u.socketId === socket.id);
        if (index !== -1) {
          const userId = connectedUsers[index].userId;
          connectedUsers.splice(index, 1);
          socket.leave(`user:${userId}`);
          console.log(`User ${userId} logged out`);
        }
      });

      // 标记通知为已读
      socket.on('mark-notification-read', (data: { notificationId: string }) => {
        // 这里应该验证用户权限
        // 简化处理，直接广播
        this.io.emit('notification-read', { notificationId: data.notificationId });
      });

      // 断开连接
      socket.on('disconnect', () => {
        console.log(`User disconnected: ${socket.id}`);
        
        // 从已连接用户列表中移除
        const index = connectedUsers.findIndex(u => u.socketId === socket.id);
        if (index !== -1) {
          const userId = connectedUsers[index].userId;
          connectedUsers.splice(index, 1);
          socket.leave(`user:${userId}`);
        }
      });
    });
  }

  /**
   * 发送用户通知数据
   */
  private async sendUserNotifications(userId: string, socket: any) {
    try {
      const notifications = getUserNotifications(userId, 10, 0, false);
      const unreadCount = getUnreadNotificationCount(userId);

      socket.emit('notifications-data', {
        notifications,
        unreadCount
      });
    } catch (error) {
      console.error('Error sending notifications:', error);
    }
  }

  /**
   * 发送通知给特定用户
   */
  public sendNotificationToUser(userId: string, notification: any) {
    this.io.to(`user:${userId}`).emit('new-notification', notification);
    
    // 更新未读计数
    this.io.to(`user:${userId}`).emit('unread-count-updated', {
      count: getUnreadNotificationCount(userId)
    });
  }

  /**
   * 批量发送通知给多个用户
   */
  public sendNotificationsToUsers(userIds: string[], notification: any) {
    userIds.forEach(userId => {
      this.io.to(`user:${userId}`).emit('new-notification', notification);
    });

    // 批量更新未读计数
    userIds.forEach(userId => {
      this.io.to(`user:${userId}`).emit('unread-count-updated', {
        count: getUnreadNotificationCount(userId)
      });
    });
  }

  /**
   * 发送权限变更通知
   */
  public sendPermissionChangeNotification(userId: string, data: any) {
    this.sendNotificationToUser(userId, {
      type: 'permission_change',
      title: '权限变更通知',
      content: data.content,
      relatedId: data.resourceId,
      relatedType: data.resourceType,
      metadata: data.metadata
    });
  }

  /**
   * 发送评论通知
   */
  public sendCommentNotification(userId: string, data: any) {
    this.sendNotificationToUser(userId, {
      type: 'comment',
      title: '新评论通知',
      content: data.content,
      relatedId: data.pageId,
      relatedType: 'page',
      metadata: data.metadata
    });
  }

  /**
   * 发送CodeWiki完成通知
   */
  public sendCodeWikiCompleteNotification(userId: string, data: any) {
    this.sendNotificationToUser(userId, {
      type: 'code_wiki_complete',
      title: data.title,
      content: data.content,
      relatedId: data.codeWikiId,
      relatedType: 'code_wiki',
      metadata: data.metadata
    });
  }

  /**
   * 发送页面编辑通知
   */
  public sendPageEditNotification(userId: string, data: any) {
    this.sendNotificationToUser(userId, {
      type: 'page_edit',
      title: data.title,
      content: data.content,
      relatedId: data.pageId,
      relatedType: 'page',
      metadata: data.metadata
    });
  }

  /**
   * 发送访问请求通知
   */
  public sendAccessRequestNotification(userId: string, data: any) {
    this.sendNotificationToUser(userId, {
      type: 'access_request',
      title: '访问请求',
      content: data.content,
      relatedId: data.pageId,
      relatedType: 'page',
      metadata: data.metadata
    });
  }

  /**
   * 启动WebSocket服务器
   */
  public start(port: number = 3002) {
    this.server.listen(port, () => {
      console.log(`WebSocket server running on port ${port}`);
    });
  }

  /**
   * 获取Socket.IO实例
   */
  public getIO() {
    return this.io;
  }
}

// 创建单例实例
let wsService: WebSocketService | null = null;

export function getWebSocketService(): WebSocketService {
  if (!wsService) {
    throw new Error('WebSocket service not initialized');
  }
  return wsService;
}

export function createWebSocketService(app: Server): WebSocketService {
  if (!wsService) {
    wsService = new WebSocketService(app);
  }
  return wsService;
}