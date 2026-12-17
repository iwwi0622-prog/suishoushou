/**
 * imageCache.js
 * 基于 IndexedDB 的私有仓库图片本地缓存
 * 减少 GitHub API 重复请求，提升移动端二次打开速度。
 */

const DB_NAME = 'suishoushou-image-cache';
const DB_VERSION = 1;
const STORE_NAME = 'images';

let dbPromise = null;
const memoryUrlMap = new Map();

function openDb() {
  if (dbPromise) return dbPromise;
  dbPromise = new Promise((resolve, reject) => {
    if (!globalThis.indexedDB) {
      reject(new Error('IndexedDB unavailable'));
      return;
    }
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME);
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
  return dbPromise;
}

export async function getCachedBlob(key) {
  if (!key) return null;
  try {
    const db = await openDb();
    return await new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const req = tx.objectStore(STORE_NAME).get(key);
      req.onsuccess = () => resolve(req.result || null);
      req.onerror = () => reject(req.error);
    });
  } catch {
    return null;
  }
}

export async function setCachedBlob(key, blob) {
  if (!key || !blob) return;
  // 先更新内存 URL，立即生效
  const oldUrl = memoryUrlMap.get(key);
  if (oldUrl) URL.revokeObjectURL(oldUrl);
  const newUrl = URL.createObjectURL(blob);
  memoryUrlMap.set(key, newUrl);

  try {
    const db = await openDb();
    await new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      const req = tx.objectStore(STORE_NAME).put(blob, key);
      req.onsuccess = () => resolve();
      req.onerror = () => reject(req.error);
    });
  } catch {
    // 忽略隐私模式下 IndexedDB 写入限制，内存 URL 依然有效
  }
  return newUrl;
}

export async function getCachedObjectUrl(key) {
  if (!key) return null;
  if (memoryUrlMap.has(key)) {
    return memoryUrlMap.get(key);
  }
  const blob = await getCachedBlob(key);
  if (!blob) return null;
  const url = URL.createObjectURL(blob);
  memoryUrlMap.set(key, url);
  return url;
}

export async function deleteCachedBlob(key) {
  if (!key) return;
  const oldUrl = memoryUrlMap.get(key);
  if (oldUrl) {
    URL.revokeObjectURL(oldUrl);
    memoryUrlMap.delete(key);
  }
  try {
    const db = await openDb();
    await new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      const req = tx.objectStore(STORE_NAME).delete(key);
      req.onsuccess = () => resolve();
      req.onerror = () => reject(req.error);
    });
  } catch {
    // ignore
  }
}

export async function clearImageCache() {
  for (const url of memoryUrlMap.values()) {
    URL.revokeObjectURL(url);
  }
  memoryUrlMap.clear();
  try {
    const db = await openDb();
    await new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      const req = tx.objectStore(STORE_NAME).clear();
      req.onsuccess = () => resolve();
      req.onerror = () => reject(req.error);
    });
  } catch {
    // ignore
  }
}
