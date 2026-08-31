import { db } from '../db/init.js';
import { nanoid } from 'nanoid';

export interface NotificationData {
  id?: string;
  user_id: string;
  type: string;
  title: string;
  content: string;
  related_id?: string;
  related_type?: string;
  metadata?: any;
}

export interface NotificationFilters {
  user_id?: string;
  type?: string;
  is_read?: boolean;
  limit?: number;
  offset?: number;
}

export interface NotificationUpdateData {
  is_read?: boolean;
  read_at?: string;
}

export class NotificationService {
  /**
   * 创建通知
   */
  static async createNotification(data: NotificationData): Promise<string> {
    const id = data.id || nanoid();
    const now = new Date().toISOString();
    
    const stmt = db.prepare(`
      INSERT INTO notifications (
        id, user_id, type, title, content, 
        related_id, related_type, created_at, metadata
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);
    
    stmt.run(
      id,
      data.user_id,
      data.type,
      data.title,
      data.content,
      data.related_id || null,
      data.related_type || null,
      now,
      data.metadata ? JSON.stringify(data.metadata) : null
    );
    
    return id;
  }

  /**
   * 批量创建通知
   */
  static async createNotifications(dataArray: NotificationData[]): Promise<string[]> {
    const ids = dataArray.map(data => data.id || nanoid());
    const now = new Date().toISOString();
    
    const stmt = db.prepare(`
      INSERT INTO notifications (
        id, user_id, type, title, content, 
        related_id, related_type, created_at, metadata
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);
    
    const tx = db.transaction(() => {
      for (let i = 0; i < dataArray.length; i++) {
        const data = dataArray[i];
        stmt.run(
          ids[i],
          data.user_id,
          data.type,
          data.title,
          data.content,
          data.related_id || null,
          data.related_type || null,
          now,
          data.metadata ? JSON.stringify(data.metadata) : null
        );
      }
    });
    
    tx();
    return ids;
  }

  /**
   * 获取通知列表
   */
  static async getNotifications(filters: NotificationFilters = {}): Promise<any[]> {
    let query = 'SELECT * FROM notifications WHERE 1=1';
    const params: any[] = [];
    
    if (filters.user_id) {
      query += ' AND user_id = ?';
      params.push(filters.user_id);
    }
    
    if (filters.type) {
      query += ' AND type = ?';
      params.push(filters.type);
    }
    
    if (filters.is_read !== undefined) {
      query += ' AND is_read = ?';
      params.push(filters.is_read ? 1 : 0);
    }
    
    query += ' ORDER BY created_at DESC';
    
    if (filters.limit) {
      query += ' LIMIT ?';
      params.push(filters.limit);
      
      if (filters.offset) {
        query += ' OFFSET ?';
        params.push(filters.offset);
      }
    }
    
    return db.prepare(query).all(...params);
  }

  /**
   * 获取未读通知数量
   */
  static async getUnreadCount(userId: string): Promise<number> {
    const row = db.prepare(
      'SELECT COUNT(*) as count FROM notifications WHERE user_id = ? AND is_read = 0'
    ).get(userId) as { count: number };
    
    return row.count;
  }

  /**
   * 标记通知为已读
   */
  static async markAsRead(notificationId: string, userId?: string): Promise<void> {
    const now = new Date().toISOString();
    
    let query = 'UPDATE notifications SET is_read = 1, read_at = ? WHERE id = ?';
    const params: any[] = [now, notificationId];
    
    if (userId) {
      query += ' AND user_id = ?';
      params.push(userId);
    }
    
    db.prepare(query).run(...params);
  }

  /**
   * 批量标记通知为已读
   */
  static async markAllAsRead(userId: string, type?: string): Promise<void> {
    const now = new Date().toISOString();
    
    let query = 'UPDATE notifications SET is_read = 1, read_at = ? WHERE user_id = ?';
    const params: any[] = [now, userId];
    
    if (type) {
      query += ' AND type = ?';
      params.push(type);
    }
    
    db.prepare(query).run(...params);
  }

  /**
   * 删除通知
   */
  static async deleteNotification(notificationId: string, userId?: string): Promise<void> {
    let query = 'DELETE FROM notifications WHERE id = ?';
    const params: any[] = [notificationId];
    
    if (userId) {
      query += ' AND user_id = ?';
      params.push(userId);
    }
    
    db.prepare(query).run(...params);
  }

  /**
   * 删除用户的所有通知
   */
  static async deleteAllNotifications(userId: string, type?: string): Promise<void> {
    let query = 'DELETE FROM notifications WHERE user_id = ?';
    const params: any[] = [userId];
    
    if (type) {
      query += ' AND type = ?';
      params.push(type);
    }
    
    db.prepare(query).run(...params);
  }

  /**
   * 获取通知详情
   */
  static async getNotificationById(notificationId: string, userId?: string): Promise<any | null> {
    let query = 'SELECT * FROM notifications WHERE id = ?';
    const params: any[] = [notificationId];
    
    if (userId) {
      query += ' AND user_id = ?';
      params.push(userId);
    }
    
    return db.prepare(query).get(...params) || null;
  }

  /**
   * 创建权限变更通知
   */
  static async createPermissionChangeNotification(
    userId: string,
    spaceId: string,
    spaceName: string,
    permission: string,
    grantedBy?: string
  ): Promise<string> {
    const title = `权限变更通知`;
    const content = `您在空间 "${spaceName}" 的权限已变更为 ${permission}`;
    
    const metadata = {
      space_id: spaceId,
      space_name: spaceName,
      permission,
      granted_by: grantedBy
    };
    
    return this.createNotification({
      user_id: userId,
      type: 'permission_change',
      title,
      content,
      related_id: spaceId,
      related_type: 'space',
      metadata
    });
  }

  /**
   * 创建评论通知
   */
  static async createCommentNotification(
    userId: string,
    commenterId: string,
    commenterName: string,
    pageId: string,
    pageTitle: string,
    commentContent: string
  ): Promise<string> {
    const title = `${commenterName} 评论了页面 "${pageTitle}"`;
    const content = commentContent.substring(0, 100) + (commentContent.length > 100 ? '...' : '');
    
    const metadata = {
      commenter_id: commenterId,
      commenter_name: commenterName,
      page_id: pageId,
      page_title: pageTitle,
      comment_content: commentContent
    };
    
    return this.createNotification({
      user_id: userId,
      type: 'comment',
      title,
      content,
      related_id: pageId,
      related_type: 'page',
      metadata
    });
  }

  /**
   * 创建CodeWiki完成通知
   */
  static async createCodeWikiCompleteNotification(
    userId: string,
    codeWikiId: string,
    repoName: string,
    spaceId: string,
    spaceName: string
  ): Promise<string> {
    const title = `CodeWiki 处理完成`;
    const content = `仓库 "${repoName}" 的 CodeWiki 处理已完成，您可以在空间 "${spaceName}" 中查看`;
    
    const metadata = {
      code_wiki_id: codeWikiId,
      repo_name: repoName,
      space_id: spaceId,
      space_name: spaceName
    };
    
    return this.createNotification({
      user_id: userId,
      type: 'code_wiki_complete',
      title,
      content,
      related_id: codeWikiId,
      related_type: 'code_wiki',
      metadata
    });
  }

  /**
   * 创建页面编辑通知
   */
  static async createPageEditNotification(
    userId: string,
    editorId: string,
    editorName: string,
    pageId: string,
    pageTitle: string,
    editType: 'create' | 'update' | 'delete'
  ): Promise<string> {
    const actionMap = {
      create: '创建了',
      update: '更新了',
      delete: '删除了'
    };
    
    const title = `${editorName} ${actionMap[editType]}了页面 "${pageTitle}"`;
    const content = `您关注的页面 "${pageTitle}" 被 ${editorName} ${actionMap[editType]}了`;
    
    const metadata = {
      editor_id: editorId,
      editor_name: editorName,
      page_id: pageId,
      page_title: pageTitle,
      edit_type: editType
    };
    
    return this.createNotification({
      user_id: userId,
      type: 'page_edit',
      title,
      content,
      related_id: pageId,
      related_type: 'page',
      metadata
    });
  }
}