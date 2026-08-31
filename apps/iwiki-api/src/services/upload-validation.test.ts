import { validateFileUpload, extractExtension, mimeToExtension, isFileSizeExceeded, formatFileSize } from './upload-validation';

describe('upload-validation', () => {
  describe('validateFileUpload', () => {
    it('should allow safe file types', () => {
      const result = validateFileUpload('document.pdf', 'application/pdf');
      expect(result.isValid).toBe(true);
      expect(result.error).toBeUndefined();
    });

    it('should block executable files', () => {
      const result = validateFileUpload('malware.exe', 'application/octet-stream');
      expect(result.isValid).toBe(false);
      expect(result.error).toBe('不允许上传 .exe 格式的文件');
    });

    it('should block script files', () => {
      const result = validateFileUpload('script.js', 'application/javascript');
      expect(result.isValid).toBe(false);
      expect(result.error).toBe('不允许上传 .js 格式的文件');
    });

    it('should allow files without extension when MIME type is safe', () => {
      const result = validateFileUpload('document', 'text/plain');
      expect(result.isValid).toBe(true);
      expect(result.error).toBeUndefined();
    });

    it('should block files without extension when MIME type is unsafe', () => {
      const result = validateFileUpload('script', 'application/javascript');
      expect(result.isValid).toBe(false);
      expect(result.error).toBe('不允许上传 application/javascript 类型的文件');
    });
  });

  describe('extractExtension', () => {
    it('should extract extension correctly', () => {
      expect(extractExtension('document.pdf')).toBe('.pdf');
      expect(extractExtension('image.JPG')).toBe('.jpg');
      expect(extractExtension('archive.tar.gz')).toBe('.gz');
      expect(extractExtension('noextension')).toBe('');
      expect(extractExtension('dotatend.')).toBe('');
    });

    it('should handle empty filename', () => {
      expect(extractExtension('')).toBe('');
    });
  });

  describe('mimeToExtension', () => {
    it('should map MIME types to extensions', () => {
      expect(mimeToExtension('image/jpeg')).toBe('.jpg');
      expect(mimeToExtension('image/png')).toBe('.png');
      expect(mimeToExtension('application/pdf')).toBe('.pdf');
      expect(mimeToExtension('text/plain')).toBe('.txt');
    });

    it('should handle case insensitivity', () => {
      expect(mimeToExtension('IMAGE/JPEG')).toBe('.jpg');
      expect(mimeToExtension('Application/PDF')).toBe('.pdf');
    });

    it('should return null for unknown MIME types', () => {
      expect(mimeToExtension('unknown/type')).toBe(null);
    });
  });

  describe('isFileSizeExceeded', () => {
    it('should detect file size exceeded', () => {
      const maxSize = 8 * 1024 * 1024; // 8MB
      expect(isFileSizeExceeded(maxSize + 1, maxSize)).toBe(true);
      expect(isFileSizeExceeded(maxSize, maxSize)).toBe(false);
      expect(isFileSizeExceeded(maxSize - 1, maxSize)).toBe(false);
    });
  });

  describe('formatFileSize', () => {
    it('should format file sizes correctly', () => {
      expect(formatFileSize(0)).toBe('0 Bytes');
      expect(formatFileSize(1024)).toBe('1 KB');
      expect(formatFileSize(1024 * 1024)).toBe('1 MB');
      expect(formatFileSize(1024 * 1024 * 1024)).toBe('1 GB');
      expect(formatFileSize(1536)).toBe('1.5 KB');
    });
  });
});