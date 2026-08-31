import { Server as HttpServer } from 'http';
import { Server as WebSocketServer, WebSocket } from 'ws';
import { jwtVerify } from 'jose';
import { NotificationService } from './services/notification-service.js';

interface ConnectedClient {
  id: string;
  userId: string;
  ws: WebSocket;
  subscriptions: Set<string>;
}

export class WebSocketManager {
  private wss: WebSocketServer;
  private clients: Map<string, ConnectedClient> = new Map();
  private userConnections: Map<string, Set<string>> = new Map();

  constructor(server: HttpServer) {
    this.wss = new WebSocketServer({ server, path: '/ws' });
    this.setupWebSocketServer();
  }

  private setupWebSocketServer() {
    this.wss.on('connection', async (ws, req) => {
      try {
        // 从查询参数中获取token
        const url = new URL(req.url!, `http://${req.headers.host}`);
        const token = url.searchParams.get('token');
        
        if (!token) {
          ws.close(1008, 'Missing token');
          return;
        }

        // 验证JWT token
        const secret = new TextEncoder().encode(process.env.JWT_SECRET || 'default-secret');
        const { payload } = await jwtVerify(token, secret);
        const userId = payload.sub as string;

        if (!userId) {
          ws.close(1008, 'Invalid token');
          return;
        }

        // 创建客户端连接
        const clientId = this.generateClientId();
        const client: ConnectedClient = {
          id: clientId,
          userId,
          ws,
          subscriptions: new Set()
        };

        this.clients.set(clientId, client);
        this.addUserConnection(userId, clientId);

        // 发送欢迎消息
        this.sendToClient(clientId, {
          type: 'connected',
          message: 'WebSocket连接成功',
          timestamp: new Date().toISOString()
        });

        // 监听客户端消息
        ws.on('message', (data) => {
          this.handleClientMessage(clientId, data);
        });

        // 监听客户端断开连接
        ws.on('close', () => {
          this.handleClientDisconnect(clientId);
        });

        // 监听错误
        ws.on('error', (error) => {
          console.error(`WebSocket error for client ${clientId}:`, error);
          this.handleClientDisconnect(clientId);
        });

      } catch (error) {
        console.error('WebSocket connection error:', error);
        ws.close(1008, 'Authentication failed');
      }
    });
  }

  private generateClientId(): string {
    return Math.random().toString(36).substr(2, 9);
  }

  private addUserConnection(userId: string, clientId: string) {
    if (!this.userConnections.has(userId)) {
      this.userConnections.set(userId, new Set());
    }
    this.userConnections.get(userId)!.add(clientId);
  }

  private removeUserConnection(userId: string, clientId: string) {
    const connections = this.userConnections.get(userId);
    if (connections) {
      connections.delete(clientId);
      if (connections.size === 0) {
        this.userConnections.delete(userId);
      }
    }
  }

  private handleClientMessage(clientId: string, data: WebSocket.Data) {
    try {
      const message = JSON.parse(data.toString());
      const client = this.clients.get(clientId);
      
      if (!client) return;

      switch (message.type) {
        case 'subscribe':
          this.handleSubscribe(clientId, message);
          break;
        case 'unsubscribe':
          this.handleUnsubscribe(clientId, message);
          break;
        case 'mark_read':
          this.handleMarkRead(clientId, message);
          break;
        case 'ping':
          this.sendToClient(clientId, {
            type: 'pong',
            timestamp: new Date().toISOString()
          });
          break;
        default:
          console.warn(`Unknown message type: ${message.type}`);
      }
    } catch (error) {
      console.error('Error handling client message:', error);
    }
  }

  private handleSubscribe(clientId: string, message: any) {
    const client = this.clients.get(clientId);
    if (!client) return;

    const { channels } = message;
    if (!Array.isArray(channels)) return;

    channels.forEach(channel => {
      client.subscriptions.add(channel);
    });

    this.sendToClient(clientId, {
      type: 'subscribed',
      channels,
      timestamp: new Date().toISOString()
    });
  }

  private handleUnsubscribe(clientId: string, message: any) {
    const client = this.clients.get(clientId);
    if (!client) return;

    const { channels } = message;
    if (!Array.isArray(channels)) return;

    channels.forEach(channel => {
      client.subscriptions.delete(channel);
    });

    this.sendToClient(clientId, {
      type: 'unsubscribed',
      channels,
      timestamp: new Date().toISOString()
    });
  }

  private async handleMarkRead(clientId: string, message: any) {
    const client = this.clients.get(clientId);
    if (!client) return;

    const { notificationId } = message;
    if (!notificationId) return;

    try {
      await NotificationService.markAsRead(notificationId, client.userId);
      
      this.sendToClient(clientId, {
        type: 'marked_read',
        notificationId,
        timestamp: new Date().toISOString()
      });
    } catch (error) {
      console.error('Error marking notification as read:', error);
    }
  }

  private handleClientDisconnect(clientId: string) {
    const client = this.clients.get(clientId);
    if (client) {
      this.removeUserConnection(client.userId, clientId);
      this.clients.delete(clientId);
    }
  }

  /**
   * 发送消息给指定客户端
   */
  private sendToClient(clientId: string, message: any) {
    const client = this.clients.get(clientId);
    if (client && client.ws.readyState === WebSocket.OPEN) {
      try {
        client.ws.send(JSON.stringify(message));
      } catch (error) {
        console.error(`Error sending message to client ${clientId}:`, error);
      }
    }
  }

  /**
   * 发送消息给指定用户的所有连接
   */
  private sendToUser(userId: string, message: any) {
    const connections = this.userConnections.get(userId);
    if (connections) {
      connections.forEach(clientId => {
        this.sendToClient(clientId, message);
      });
    }
  }

  /**
   * 广播消息给所有用户
   */
  private broadcast(message: any) {
    this.clients.forEach((client, clientId) => {
      this.sendToClient(clientId, message);
    });
  }

  /**
   * 发送通知给指定用户
   */
  async sendNotificationToUser(userId: string, notification: any) {
    // 发送WebSocket消息
    this.sendToUser(userId, {
      type: 'notification',
      notification,
      timestamp: new Date().toISOString()
    });

    // 获取未读数量并发送
    const unreadCount = await NotificationService.getUnreadCount(userId);
    this.sendToUser(userId, {
      type: 'unread_count',
      count: unreadCount,
      timestamp: new Date().toISOString()
    });
  }

  /**
   * 发送权限变更通知
   */
  async sendPermissionChangeNotification(userId: string, data: any) {
    const notification = await NotificationService.createPermissionChangeNotification(
      userId,
      data.spaceId,
      data.spaceName,
      data.permission,
      data.grantedBy
    );
    
    await this.sendNotificationToUser(userId, notification);
  }

  /**
   * 发送评论通知
   */
  async sendCommentNotification(userId: string, data: any) {
    const notification = await NotificationService.createCommentNotification(
      userId,
      data.commenterId,
      data.commenterName,
      data.pageId,
      data.pageTitle,
      data.commentContent
    );
    
    await this.sendNotificationToUser(userId, notification);
  }

  /**
   * 发送CodeWiki完成通知
   */
  async sendCodeWikiCompleteNotification(userId: string, data: any) {
    const notification = await NotificationService.createCodeWikiCompleteNotification(
      userId,
      data.codeWikiId,
      data.repoName,
      data.spaceId,
      data.spaceName
    );
    
    await this.sendNotificationToUser(userId, notification);
  }

  /**
   * 发送页面编辑通知
   */
  async sendPageEditNotification(userId: string, data: any) {
    const notification = await NotificationService.createPageEditNotification(
      userId,
      data.editorId,
      data.editorName,
      data.pageId,
      data.pageTitle,
      data.editType
    );
    
    await this.sendNotificationToUser(userId, notification);
  }

  /**
   * 获取连接统计
   */
  getConnectionStats() {
    return {
      totalClients: this.clients.size,
      totalUsers: this.userConnections.size,
      userConnections: Object.fromEntries(
        Array.from(this.userConnections.entries()).map(([userId, connections]) => [
          userId,
          connections.size
        ])
      )
    };
  }
}