import { Request, Response, NextFunction } from 'express';

/**
 * WebSocket中间件 - 为请求添加WebSocket服务实例
 */
export function websocketMiddleware(req: Request, res: Response, next: NextFunction) {
  // 这里可以添加WebSocket相关的中间件逻辑
  // 例如：验证WebSocket连接、处理认证等
  
  // 在实际使用中，可以从请求中获取WebSocket服务实例
  // 这里简化处理，直接调用next()
  next();
}