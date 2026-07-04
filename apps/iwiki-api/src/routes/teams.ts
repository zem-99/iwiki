import { Router } from 'express';
import { db } from '../db/init.js';
import { authMiddleware } from '../middleware/auth.js';

const router = Router();

router.get('/', authMiddleware, (_req, res) => {
  const teams = db.prepare('SELECT id, name, description FROM teams ORDER BY name').all();
  res.json({ teams });
});

export default router;
