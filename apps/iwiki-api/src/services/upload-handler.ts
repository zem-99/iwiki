import { writeFileSync } from 'fs';
import { 
  getUploadDir, 
  makeUploadFilename, 
  normalizeFileExt, 
  uploadFilePath 
} from './upload-store.js';
import { validateFileUpload, isFileSizeExceeded, formatFileSize } from './upload-validation.js';

const MAX_BYTES = 50 * 1024 * 1024; // 50MB

/**
 * 处理文件上传的核心逻辑
 * @param buffer 文件缓冲区
 * @param filename 原始文件名
 * @param mimeType MIME类型
 * @returns 上传结果
 */
export async function handleFileUpload(
  buffer: Buffer, 
  filename: string, 
  mimeType?: string
): Promise<{
  success: boolean;
  data?: {
    url: string;
    filename: string;
    size: number;
    name: string;
    type: string;
  };
  error?: string;
}> {
  // 验证文件大小
  if (isFileSizeExceeded(buffer.length, MAX_BYTES)) {
    return {
      success: false,
      error: `文件过大（上限 ${formatFileSize(MAX_BYTES)}，请先压缩或换更小的文件）`
    };
  }

  // 验证文件类型
  const validation = validateFileUpload(filename, mimeType);
  if (!validation.isValid) {
    return {
      success: false,
      error: validation.error
    };
  }

  // 解码文件名
  let decodedName = filename;
  try {
    decodedName = decodeURIComponent(filename);
  } catch {
    // 保持原始文件名
  }

  // 规范化文件扩展名
  const ext = normalizeFileExt(decodedName, mimeType);
  if (!ext) {
    return {
      success: false,
      error: '不支持的文件类型'
    };
  }

  // 生成文件名并保存
  const uploadFilename = makeUploadFilename(ext);
  const filePath = uploadFilePath(uploadFilename);
  
  try {
    writeFileSync(filePath, buffer);
  } catch (error) {
    return {
      success: false,
      error: `文件保存失败: ${error instanceof Error ? error.message : '未知错误'}`
    };
  }

  // 返回上传结果
  const url = `/api/uploads/files/${uploadFilename}`;
  return {
    success: true,
    data: {
      url,
      filename: uploadFilename,
      size: buffer.length,
      name: decodedName,
      type: ext
    }
  };
}

/**
 * 处理图片上传的核心逻辑
 * @param buffer 图片缓冲区
 * @param filename 原始文件名
 * @param mimeType MIME类型
 * @returns 上传结果
 */
export async function handleImageUpload(
  buffer: Buffer, 
  filename: string, 
  mimeType?: string
): Promise<{
  success: boolean;
  data?: {
    url: string;
    filename: string;
    size: number;
    alt: string;
  };
  error?: string;
}> {
  // 验证文件大小
  if (isFileSizeExceeded(buffer.length, MAX_BYTES)) {
    return {
      success: false,
      error: `图片过大（上限 ${formatFileSize(MAX_BYTES)}，请先压缩或换更小的图）`
    };
  }

  // 验证文件类型
  const validation = validateFileUpload(filename, mimeType);
  if (!validation.isValid) {
    return {
      success: false,
      error: '仅支持 png / jpg / gif / webp / svg'
    };
  }

  // 解码文件名
  let decodedName = filename;
  try {
    decodedName = decodeURIComponent(filename);
  } catch {
    // 保持原始文件名
  }

  // 规范化文件扩展名
  const ext = normalizeFileExt(decodedName, mimeType);
  if (!ext) {
    return {
      success: false,
      error: '仅支持 png / jpg / gif / webp / svg'
    };
  }

  // 生成文件名并保存
  const uploadFilename = makeUploadFilename(ext);
  const filePath = uploadFilePath(uploadFilename);
  
  try {
    writeFileSync(filePath, buffer);
  } catch (error) {
    return {
      success: false,
      error: `图片保存失败: ${error instanceof Error ? error.message : '未知错误'}`
    };
  }

  // 返回上传结果
  const url = `/api/uploads/files/${uploadFilename}`;
  return {
    success: true,
    data: {
      url,
      filename: uploadFilename,
      size: buffer.length,
      alt: decodedName.replace(/\.[^.]+$/, '') || 'image'
    }
  };
}