import { Router, raw } from 'express';
import { authMiddleware } from '../middleware/auth.js';
import { handleFileUpload, handleImageUpload } from '../services/upload-handler.js';

const MAX_BYTES = 50 * 1024 * 1024; // 50MB

const router = Router();

/** 确保目录存在（路由加载时） */
const { getUploadDir } = await import('../services/upload-store.js');
getUploadDir();

/**
 * POST /api/uploads/file
 * Body: 任意文件二进制（Content-Type: application/octet-stream 或其他）
 * Header: X-Filename（原始文件名，可选）
 */
router.post(
  '/file',
  authMiddleware,
  (req, res, next) => {
    raw({
      // 任意文件类型：不按 Content-Type 过滤
      type: () => true,
      limit: MAX_BYTES,
    })(req, res, (err) => {
      if (err && (err as { type?: string; status?: number }).type === 'entity.too.large') {
        res.status(413).json({ error: '文件过大（上限 50MB，请先压缩或换更小的文件）' });
        return;
      }
      next(err);
    });
  },
  async (req, res) => {
    const buf = req.body as Buffer | undefined;
    if (!Buffer.isBuffer(buf) || buf.length === 0) {
      res.status(400).json({ error: '请上传文件二进制内容' });
      return;
    }

    const rawName = String(req.headers['x-filename'] || 'file.bin');
    const mimeType = req.headers['content-type'] as string;

    const result = await handleFileUpload(buf, rawName, mimeType);
    
    if (!result.success) {
      res.status(400).json({ error: result.error });
      return;
    }

    res.status(201).json(result.data);
  }
);

/**
 * POST /api/uploads/image
 * Body: 原始图片二进制（Content-Type: image/* 或 application/octet-stream）
 * Header: X-Filename（原始文件名，可选）
 */
router.post(
  '/image',
  authMiddleware,
  (req, res, next) => {
    raw({
      type: (r) => {
        const ct = (r.headers['content-type'] || '').toLowerCase();
        return ct.startsWith('image/') || ct === 'application/octet-stream';
      },
      limit: MAX_BYTES,
    })(req, res, (err) => {
      if (err && (err as { type?: string; status?: number }).type === 'entity.too.large') {
        res.status(413).json({ error: '图片过大（上限 50MB，请先压缩或换更小的图）' });
        return;
      }
      next(err);
    });
  },
  async (req, res) => {
    const buf = req.body as Buffer | undefined;
    if (!Buffer.isBuffer(buf) || buf.length === 0) {
      res.status(400).json({ error: '请上传图片二进制内容' });
      return;
    }

    const rawName = String(req.headers['x-filename'] || 'image.png');
    const mimeType = req.headers['content-type'] as string;

    const result = await handleImageUpload(buf, rawName, mimeType);
    
    if (!result.success) {
      const status = result.error?.startsWith('图床未配置') ? 503 : 400;
      res.status(status).json({ error: result.error });
      return;
    }

    res.status(201).json(result.data);
  }
);

export default router;
