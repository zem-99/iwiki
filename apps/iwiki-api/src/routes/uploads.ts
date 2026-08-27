import { Router, raw } from 'express';
import { writeFileSync } from 'fs';
import { authMiddleware } from '../middleware/auth.js';
import {
  getUploadDir,
  makeUploadFilename,
  normalizeImageExt,
  uploadFilePath,
} from '../services/upload-store.js';

const MAX_BYTES = 8 * 1024 * 1024;

const router = Router();

/** 确保目录存在（路由加载时） */
getUploadDir();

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
        res.status(413).json({ error: '图片过大（上限 8MB，请先压缩或换更小的图）' });
        return;
      }
      next(err);
    });
  },
  (req, res) => {
    const buf = req.body as Buffer | undefined;
    if (!Buffer.isBuffer(buf) || buf.length === 0) {
      res.status(400).json({ error: '请上传图片二进制内容' });
      return;
    }
    if (buf.length > MAX_BYTES) {
      res.status(413).json({ error: '图片过大（上限 8MB）' });
      return;
    }

    const rawName = String(req.headers['x-filename'] || 'image.png');
    let decoded = rawName;
    try {
      decoded = decodeURIComponent(rawName);
    } catch {
      /* keep raw */
    }
    const ext = normalizeImageExt(decoded, req.headers['content-type']);
    if (!ext) {
      res.status(400).json({ error: '仅支持 png / jpg / gif / webp / svg' });
      return;
    }

    const filename = makeUploadFilename(ext);
    writeFileSync(uploadFilePath(filename), buf);

    const url = `/api/uploads/files/${filename}`;
    res.status(201).json({
      url,
      filename,
      size: buf.length,
      alt: decoded.replace(/\.[^.]+$/, '') || 'image',
    });
  }
);

export default router;
