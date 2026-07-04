import type { Request, Response, NextFunction } from 'express';
import { getUserById } from '../services/permission.js';
import type { User } from '../types.js';

declare global {
  namespace Express {
    interface Request {
      user?: User;
    }
  }
}

export function authMiddleware(req: Request, res: Response, next: NextFunction) {
  const header = req.headers.authorization;
  if (!header?.startsWith('Bearer ')) {
    res.status(401).json({ error: '未登录' });
    return;
  }
  const userId = header.slice(7).trim();
  const user = getUserById(userId);
  if (!user) {
    res.status(401).json({ error: '用户不存在' });
    return;
  }
  req.user = user;
  next();
}

export function optionalAuth(req: Request, _res: Response, next: NextFunction) {
  const header = req.headers.authorization;
  if (header?.startsWith('Bearer ')) {
    const user = getUserById(header.slice(7).trim());
    if (user) req.user = user;
  }
  next();
}
