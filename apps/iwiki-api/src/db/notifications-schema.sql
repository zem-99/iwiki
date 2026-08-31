/**
 * 通知表初始化脚本（增强版）
 * 包含完整的通知系统功能字段
 */

-- 通知表
CREATE TABLE IF NOT EXISTS notifications (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL,
    type TEXT NOT NULL,
    title TEXT NOT NULL,
    content TEXT NOT NULL,
    related_id TEXT,
    related_type TEXT,
    is_read INTEGER DEFAULT 0,
    created_at TEXT NOT NULL,
    read_at TEXT,
    updated_at TEXT,
    metadata TEXT, -- JSON格式的元数据
    priority INTEGER DEFAULT 1, -- 0=low, 1=normal, 2=high, 3=urgent
    status TEXT DEFAULT 'created', -- created, sending, sent, failed, expired
    expires_at TEXT, -- 通知过期时间
    error_message TEXT -- 发送失败时的错误信息
);

-- 创建索引以提高查询性能
CREATE INDEX IF NOT EXISTS idx_notifications_user_id ON notifications(user_id);
CREATE INDEX IF NOT EXISTS idx_notifications_type ON notifications(type);
CREATE INDEX IF NOT EXISTS idx_notifications_is_read ON notifications(is_read);
CREATE INDEX IF NOT EXISTS idx_notifications_created_at ON notifications(created_at);
CREATE INDEX IF NOT EXISTS idx_notifications_priority ON notifications(priority);
CREATE INDEX IF NOT EXISTS idx_notifications_status ON notifications(status);
CREATE INDEX IF NOT EXISTS idx_notifications_user_type ON notifications(user_id, type);
CREATE INDEX IF NOT EXISTS idx_notifications_user_created ON notifications(user_id, created_at);
CREATE INDEX IF NOT EXISTS idx_notifications_related ON notifications(related_type, related_id);

-- 创建复合索引用于常见查询
CREATE INDEX IF NOT EXISTS idx_notifications_user_unread ON notifications(user_id, is_read, created_at);
CREATE INDEX IF NOT EXISTS idx_notifications_user_type_unread ON notifications(user_id, type, is_read);

-- 用户通知偏好表
CREATE TABLE IF NOT EXISTS user_notification_preferences (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL UNIQUE,
    enabled_types TEXT, -- JSON数组，启用的通知类型
    disabled_types TEXT, -- JSON数组，禁用的通知类型
    quiet_hours_enabled INTEGER DEFAULT 0,
    quiet_hours_start TEXT, -- 格式: "HH:mm"
    quiet_hours_end TEXT, -- 格式: "HH:mm"
    notification_methods TEXT, -- JSON对象，键为通知类型，值为通知方式数组
    daily_limit INTEGER DEFAULT 100,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_user_notification_preferences_user_id ON user_notification_preferences(user_id);

-- 通知统计表（可选，用于缓存统计数据）
CREATE TABLE IF NOT EXISTS notification_stats_cache (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL UNIQUE,
    stats TEXT NOT NULL, -- JSON格式的统计数据
    updated_at TEXT NOT NULL,
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_notification_stats_cache_user_id ON notification_stats_cache(user_id);
CREATE INDEX IF NOT EXISTS idx_notification_stats_cache_updated ON notification_stats_cache(updated_at);

-- 通知钩子表（可选，用于存储插件钩子配置）
CREATE TABLE IF NOT EXISTS notification_hooks (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    type TEXT NOT NULL, -- beforeCreate, afterCreate, beforeSend, afterSend, onError
    handler TEXT NOT NULL, -- 钩子处理函数路径
    enabled INTEGER DEFAULT 1,
    priority INTEGER DEFAULT 0,
    config TEXT, -- JSON格式的钩子配置
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_notification_hooks_type ON notification_hooks(type);
CREATE INDEX IF NOT EXISTS idx_notification_hooks_enabled ON notification_hooks(enabled);

-- 通知模板表（可选，用于自定义通知模板）
CREATE TABLE IF NOT EXISTS notification_templates (
    id TEXT PRIMARY KEY,
    type TEXT NOT NULL UNIQUE,
    title_template TEXT NOT NULL,
    content_template TEXT NOT NULL,
    enabled INTEGER DEFAULT 1,
    locale TEXT DEFAULT 'zh-CN',
    config TEXT, -- JSON格式的模板配置
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_notification_templates_type ON notification_templates(type);
CREATE INDEX IF NOT EXISTS idx_notification_templates_locale ON notification_templates(locale);

-- 插入默认通知偏好模板（当用户首次使用时）
-- 这可以通过应用逻辑在用户创建时处理，不需要在这里插入