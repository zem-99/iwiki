import { BLOCKED_EXT } from './upload-store.js';

/**
 * 验证文件是否允许上传
 * @param filename 文件名
 * @param mimeType 文件MIME类型
 * @returns 验证结果和错误信息
 */
export function validateFileUpload(filename: string, mimeType?: string): { isValid: boolean; error?: string } {
  // 检查文件扩展名
  const ext = extractExtension(filename);
  
  if (BLOCKED_EXT.has(ext)) {
    return {
      isValid: false,
      error: `不允许上传 ${ext} 格式的文件`
    };
  }
  
  // 如果没有扩展名，尝试从MIME类型推断
  if (!ext && mimeType) {
    const inferredExt = mimeToExtension(mimeType);
    if (inferredExt && BLOCKED_EXT.has(inferredExt)) {
      return {
        isValid: false,
        error: `不允许上传 ${mimeType} 类型的文件`
      };
    }
  }
  
  return { isValid: true };
}

/**
 * 从文件名中提取扩展名
 * @param filename 文件名
 * @returns 扩展名（包含点）
 */
export function extractExtension(filename: string): string {
  const lastDotIndex = filename.lastIndexOf('.');
  if (lastDotIndex === -1 || lastDotIndex === filename.length - 1) {
    return '';
  }
  return filename.slice(lastDotIndex).toLowerCase();
}

/**
 * 从MIME类型推断文件扩展名
 * @param mimeType MIME类型
 * @returns 扩展名（包含点）
 */
export function mimeToExtension(mimeType: string): string | null {
  const mimeMap: Record<string, string> = {
    'image/jpeg': '.jpg',
    'image/png': '.png',
    'image/gif': '.gif',
    'image/webp': '.webp',
    'image/svg+xml': '.svg',
    'text/plain': '.txt',
    'application/pdf': '.pdf',
    'application/msword': '.doc',
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document': '.docx',
    'application/vnd.ms-excel': '.xls',
    'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet': '.xlsx',
    'application/vnd.ms-powerpoint': '.ppt',
    'application/vnd.openxmlformats-officedocument.presentationml.presentation': '.pptx',
    'application/zip': '.zip',
    'application/x-rar-compressed': '.rar',
    'application/x-tar': '.tar',
    'application/gzip': '.gz',
    'video/mp4': '.mp4',
    'video/mpeg': '.mpeg',
    'video/quicktime': '.mov',
    'audio/mpeg': '.mp3',
    'audio/wav': '.wav',
    'audio/ogg': '.ogg',
    'audio/flac': '.flac'
  };
  
  return mimeMap[mimeType.toLowerCase()] || null;
}

/**
 * 检查文件大小是否超出限制
 * @param fileSize 文件大小（字节）
 * @param maxSize 最大大小（字节）
 * @returns 是否超出限制
 */
export function isFileSizeExceeded(fileSize: number, maxSize: number): boolean {
  return fileSize > maxSize;
}

/**
 * 格式化文件大小为可读字符串
 * @param bytes 字节数
 * @returns 格式化后的字符串
 */
export function formatFileSize(bytes: number): string {
  if (bytes === 0) return '0 Bytes';
  
  const k = 1024;
  const sizes = ['Bytes', 'KB', 'MB', 'GB'];
  const i = Math.floor(Math.log(bytes) / Math.log(k));
  
  return parseFloat((bytes / Math.pow(k, i)).toFixed(2)) + ' ' + sizes[i];
}