import { NotificationService } from './notification-service.js';
import { WebSocketManager } from '../websocket-server.js';

// 通知类型常量
export const NOTIFICATION_TYPES = {
  PERMISSION_CHANGE: 'permission_change',
  COMMENT: 'comment',
  CODE_WIKI_COMPLETE: 'code_wiki_complete',
  PAGE_EDIT: 'page_edit',
  SPACE_INVITE: 'space_invite',
  TEAM_INVITE: 'team_invite',
  ACCESS_REQUEST: 'access_request',
  ACCESS_GRANTED: 'access_granted'
} as const;

export type NotificationType = keyof typeof NOTIFICATION_TYPES;

/**
 * 通知集成服务
 * 用于在现有功能中集成通知系统
 */
export class NotificationIntegration {
  private static wsManager: WebSocketManager;

  /**
   * 设置WebSocket管理器
   */
  static setWebSocketManager(wsManager: WebSocketManager) {
    this.wsManager = wsManager;
  }

  /**
   * 发送权限变更通知
   */
  static async sendPermissionChangeNotification(
    userId: string,
    spaceId: string,
    spaceName: string,
    permission: string,
    grantedBy?: string
  ) {
    try {
      await NotificationService.createPermissionChangeNotification(
        userId,
        spaceId,
        spaceName,
        permission,
        grantedBy
      );

      // 如果WebSocket管理器可用，实时推送通知
      if (this.wsManager) {
        await this.wsManager.sendPermissionChangeNotification(userId, {
          spaceId,
          spaceName,
          permission,
          grantedBy
        });
      }
    } catch (error) {
      console.error('Error sending permission change notification:', error);
    }
  }

  /**
   * 发送评论通知
   */
  static async sendCommentNotification(
    userId: string,
    commenterId: string,
    commenterName: string,
    pageId: string,
    pageTitle: string,
    commentContent: string
  ) {
    try {
      await NotificationService.createCommentNotification(
        userId,
        commenterId,
        commenterName,
        pageId,
        pageTitle,
        commentContent
      );

      // 如果WebSocket管理器可用，实时推送通知
      if (this.wsManager) {
        await this.wsManager.sendCommentNotification(userId, {
          commenterId,
          commenterName,
          pageId,
          pageTitle,
          commentContent
        });
      }
    } catch (error) {
      console.error('Error sending comment notification:', error);
    }
  }

  /**
   * 发送CodeWiki完成通知
   */
  static async sendCodeWikiCompleteNotification(
    userId: string,
    codeWikiId: string,
    repoName: string,
    spaceId: string,
    spaceName: string
  ) {
    try {
      await NotificationService.createCodeWikiCompleteNotification(
        userId,
        codeWikiId,
        repoName,
        spaceId,
        spaceName
      );

      // 如果WebSocket管理器可用，实时推送通知
      if (this.wsManager) {
        await this.wsManager.sendCodeWikiCompleteNotification(userId, {
          codeWikiId,
          repoName,
          spaceId,
          spaceName
        });
      }
    } catch (error) {
      console.error('Error sending CodeWiki complete notification:', error);
    }
  }

  /**
   * 发送页面编辑通知
   */
  static async sendPageEditNotification(
    userId: string,
    editorId: string,
    editorName: string,
    pageId: string,
    pageTitle: string,
    editType: 'create' | 'update' | 'delete'
  ) {
    try {
      await NotificationService.createPageEditNotification(
        userId,
        editorId,
        editorName,
        pageId,
        pageTitle,
        editType
      );

      // 如果WebSocket管理器可用，实时推送通知
      if (this.wsManager) {
        await this.wsManager.sendPageEditNotification(userId, {
          editorId,
          editorName,
          pageId,
          pageTitle,
          editType
        });
      }
    } catch (error) {
      console.error('Error sending page edit notification:', error);
    }
  }

  /**
   * 发送空间邀请通知
   */
  static async sendSpaceInviteNotification(
    userId: string,
    spaceId: string,
    spaceName: string,
    inviterName: string,
    invitedRole: string
  ) {
    try {
      const title = '空间邀请';
      const content = `${inviterName} 邀请您加入空间 "${spaceName}" 并担任 ${invitedRole} 角色`;
      
      const notification = await NotificationService.createNotification({
        user_id: userId,
        type: NOTIFICATION_TYPES.SPACE_INVITE,
        title,
        content,
        related_id: spaceId,
        related_type: 'space',
        metadata: {
          space_id: spaceId,
          space_name: spaceName,
          inviter_name: inviterName,
          invited_role: invitedRole
        }
      });

      // 如果WebSocket管理器可用，实时推送通知
      if (this.wsManager) {
        this.wsManager.sendNotificationToUser(userId, notification);
      }
    } catch (error) {
      console.error('Error sending space invite notification:', error);
    }
  }

  /**
   * 发送团队邀请通知
   */
  static async sendTeamInviteNotification(
    userId: string,
    teamId: string,
    teamName: string,
    inviterName: string,
    invitedRole: string
  ) {
    try {
      const title = '团队邀请';
      const content = `${inviterName} 邀请您加入团队 "${teamName}" 并担任 ${invitedRole} 角色`;
      
      const notification = await NotificationService.createNotification({
        user_id: userId,
        type: NOTIFICATION_TYPES.TEAM_INVITE,
        title,
        content,
        related_id: teamId,
        related_type: 'team',
        metadata: {
          team_id: teamId,
          team_name: teamName,
          inviter_name: inviterName,
          invited_role: invitedRole
        }
      });

      // 如果WebSocket管理器可用，实时推送通知
      if (this.wsManager) {
        this.wsManager.sendNotificationToUser(userId, notification);
      }
    } catch (error) {
      console.error('Error sending team invite notification:', error);
    }
  }

  /**
   * 发送访问请求通知
   */
  static async sendAccessRequestNotification(
    userId: string,
    requesterId: string,
    requesterName: string,
    pageId: string,
    pageTitle: string,
    requestMessage: string
  ) {
    try {
      const title = '访问请求';
      const content = `${requesterName} 请求访问页面 "${pageTitle}"`;
      
      const notification = await NotificationService.createNotification({
        user_id: userId,
        type: NOTIFICATION_TYPES.ACCESS_REQUEST,
        title,
        content,
        related_id: pageId,
        related_type: 'page',
        metadata: {
          requester_id: requesterId,
          requester_name: requesterName,
          page_id: pageId,
          page_title: pageTitle,
          request_message: requestMessage
        }
      });

      // 如果WebSocket管理器可用，实时推送通知
      if (this.wsManager) {
        this.wsManager.sendNotificationToUser(userId, notification);
      }
    } catch (error) {
      console.error('Error sending access request notification:', error);
    }
  }

  /**
   * 发送访问授权通知
   */
  static async sendAccessGrantedNotification(
    userId: string,
    pageId: string,
    pageTitle: string,
    grantedBy: string
  ) {
    try {
      const title = '访问授权';
      const content = `您已被授权访问页面 "${pageTitle}"`;
      
      const notification = await NotificationService.createNotification({
        user_id: userId,
        type: NOTIFICATION_TYPES.ACCESS_GRANTED,
        title,
        content,
        related_id: pageId,
        related_type: 'page',
        metadata: {
          page_id: pageId,
          page_title: pageTitle,
          granted_by: grantedBy
        }
      });

      // 如果WebSocket管理器可用，实时推送通知
      if (this.wsManager) {
        this.wsManager.sendNotificationToUser(userId, notification);
      }
    } catch (error) {
      console.error('Error sending access granted notification:', error);
    }
  }

  /**
   * 批量发送通知（例如：空间成员变更）
   */
  static async sendBulkNotifications(
    userIds: string[],
    type: string,
    title: string,
    content: string,
    relatedId?: string,
    relatedType?: string,
    metadata?: any
  ) {
    try {
      const notifications = userIds.map(userId => ({
        user_id: userId,
        type,
        title,
        content,
        related_id: relatedId,
        related_type: relatedType,
        metadata
      }));

      const notificationIds = await NotificationService.createNotifications(notifications);

      // 如果WebSocket管理器可用，实时推送通知
      if (this.wsManager) {
        for (let i = 0; i < userIds.length; i++) {
          const userId = userIds[i];
          const notification = notifications[i];
          this.wsManager.sendNotificationToUser(userId, {
            ...notification,
            id: notificationIds[i]
          });
        }
      }

      return notificationIds;
    } catch (error) {
      console.error('Error sending bulk notifications:', error);
      throw error;
    }
  }
}