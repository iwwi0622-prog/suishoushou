/**
 * imageProcessor.js
 * 客户端图片缩放与压缩（Canvas -> JPEG），保证拍照上传轻快
 */

import { IMAGE_COMPRESS_OPTIONS } from './config.js';

/**
 * 将用户选择/拍摄的图片文件压缩为 JPEG Blob 与纯 Base64 字符串
 * @param {File} file
 * @returns {Promise<{ blob: Blob, base64: string, previewUrl: string, originalSize: number, compressedSize: number, width: number, height: number }>}
 */
export async function compressImageFile(file, options = IMAGE_COMPRESS_OPTIONS) {
  const { maxEdge, quality, mimeType } = { ...IMAGE_COMPRESS_OPTIONS, ...options };

  const source = await loadImageSource(file);
  const srcWidth = source.width;
  const srcHeight = source.height;

  let targetWidth = srcWidth;
  let targetHeight = srcHeight;

  if (Math.max(srcWidth, srcHeight) > maxEdge) {
    const ratio = maxEdge / Math.max(srcWidth, srcHeight);
    targetWidth = Math.round(srcWidth * ratio);
    targetHeight = Math.round(srcHeight * ratio);
  }

  const canvas = document.createElement('canvas');
  canvas.width = targetWidth;
  canvas.height = targetHeight;

  const ctx = canvas.getContext('2d');
  // 填充白底，防止透明 PNG 转 JPEG 变黑
  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, targetWidth, targetHeight);
  ctx.drawImage(source, 0, 0, targetWidth, targetHeight);

  if (typeof source.close === 'function') {
    source.close();
  }

  const blob = await new Promise((resolve, reject) => {
    canvas.toBlob(
      (b) => (b ? resolve(b) : reject(new Error('图片压缩失败'))),
      mimeType,
      quality
    );
  });

  // 主动释放 iOS Safari Canvas 内存，避免连拍多张高像素图触发内存上限
  canvas.width = 0;
  canvas.height = 0;

  const base64 = await blobToBase64(blob);
  const previewUrl = URL.createObjectURL(blob);

  return {
    blob,
    base64,
    previewUrl,
    originalSize: file.size,
    compressedSize: blob.size,
    width: targetWidth,
    height: targetHeight,
  };
}

async function loadImageSource(file) {
  if (typeof createImageBitmap === 'function') {
    try {
      return await createImageBitmap(file, { imageOrientation: 'from-image' });
    } catch {
      // 某些浏览器不支持 options，降级到普通 Image
    }
  }
  return await new Promise((resolve, reject) => {
    const img = new Image();
    const url = URL.createObjectURL(file);
    img.onload = () => {
      URL.revokeObjectURL(url);
      resolve(img);
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error('无法读取该图片文件'));
    };
    img.src = url;
  });
}

export function blobToBase64(blob) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => {
      const result = String(reader.result || '');
      const commaIdx = result.indexOf(',');
      resolve(commaIdx >= 0 ? result.slice(commaIdx + 1) : result);
    };
    reader.onerror = () => reject(new Error('图片编码失败'));
    reader.readAsDataURL(blob);
  });
}

export function formatFileSize(bytes) {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 KB';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}
