/**
 * config.js
 * 全局常量、枚举定义与数据结构工厂
 * 如需扩展分类/去向/状态或字段，优先在此文件修改。
 */

export const DATA_FILE_PATH = 'data/items.json';
export const IMAGE_DIR_PATH = 'data/images';
export const DEFAULT_BRANCH = 'main';

export const CATEGORIES = ['护肤品', '保健品', '衣服', '饰品', '书', '毛绒摆件', '其他'];

export const ITEM_TYPES = ['实用型', '装饰型'];

export const FREQUENCIES = ['高频', '低频'];

export const TYPE_FILTER_TABS = ['全部', '实用型', '高频', '低频', '装饰型'];

export const STATUSES = ['未拆/未读', '在用/在读', '闲置', '已空瓶/已出'];

export const IMAGE_COMPRESS_OPTIONS = {
  maxEdge: 1200,
  quality: 0.82,
  mimeType: 'image/jpeg',
};

/**
 * 生成格式为 "YYYYMMDD-随机6位" 的唯一 ID
 */
export function generateItemId(date = new Date()) {
  const y = String(date.getFullYear());
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  const alphabet = 'abcdefghjkmnpqrstuvwxyz23456789';
  let rand = '';
  const bytes = new Uint8Array(6);
  if (globalThis.crypto && globalThis.crypto.getRandomValues) {
    globalThis.crypto.getRandomValues(bytes);
    for (let i = 0; i < 6; i++) {
      rand += alphabet[bytes[i] % alphabet.length];
    }
  } else {
    for (let i = 0; i < 6; i++) {
      rand += alphabet[Math.floor(Math.random() * alphabet.length)];
    }
  }
  return `${y}${m}${d}-${rand}`;
}

/**
 * 构建标准物品记录（含预留扩展字段）
 */
export function createItemRecord(input = {}) {
  const id = input.id || generateItemId();
  const itemType = ITEM_TYPES.includes(input.itemType) ? input.itemType : ITEM_TYPES[0];
  const frequency =
    itemType === '实用型'
      ? FREQUENCIES.includes(input.frequency)
        ? input.frequency
        : FREQUENCIES[0]
      : '';

  return {
    id,
    imagePath: input.imagePath ?? `${IMAGE_DIR_PATH}/${id}.jpg`,
    category: input.category || CATEGORIES[0],
    itemType,
    frequency,
    location: (input.location ?? '').trim(),
    status: input.status || STATUSES[1],
    name: (input.name ?? '').trim(),
    note: (input.note ?? '').trim(),
    tags: Array.isArray(input.tags) ? input.tags : parseTags(input.tags),
    comboIds: Array.isArray(input.comboIds) ? input.comboIds : [],
    useCount: Number.isFinite(Number(input.useCount)) ? Number(input.useCount) : 0,
    createdAt: input.createdAt || new Date().toISOString(),
  };
}

/**
 * 兼容历史或扩展字段的读取归一化
 * 保留 raw 中可能新增的自定义字段，避免覆盖丢失
 */
export function normalizeItem(raw) {
  if (!raw || typeof raw !== 'object') return null;

  // 兼容简写状态如 "在用" -> "在用/在读"
  let status = raw.status || STATUSES[1];
  if (status === '在用' || status === '在读') status = '在用/在读';
  if (status === '未拆' || status === '未读') status = '未拆/未读';
  if (status === '已空瓶' || status === '已出') status = '已空瓶/已出';

  const itemType = ITEM_TYPES.includes(raw.itemType) ? raw.itemType : '实用型';
  const frequency =
    itemType === '实用型'
      ? FREQUENCIES.includes(raw.frequency)
        ? raw.frequency
        : '高频'
      : '';

  return {
    ...raw,
    id: String(raw.id || generateItemId()),
    imagePath: raw.imagePath || '',
    category: raw.category || '其他',
    itemType,
    frequency,
    location: String(raw.location || ''),
    status,
    name: String(raw.name || ''),
    note: String(raw.note || ''),
    tags: Array.isArray(raw.tags) ? raw.tags.map(String) : [],
    comboIds: Array.isArray(raw.comboIds) ? raw.comboIds : [],
    useCount: Number.isFinite(Number(raw.useCount)) ? Number(raw.useCount) : 0,
    createdAt: raw.createdAt || new Date().toISOString(),
  };
}

/**
 * 生成物品属性+频率徽章显示文本与样式类
 */
export function getTypeBadgeInfo(item) {
  if (item.itemType === '装饰型') {
    return { label: '装饰型', variant: 'decorative' };
  }
  if (item.frequency === '低频') {
    return { label: '实用 · 低频', variant: 'practical-low' };
  }
  return { label: '实用 · 高频', variant: 'practical-high' };
}

/**
 * 解析逗号/空格分隔的标签字符串
 */
export function parseTags(raw) {
  if (!raw) return [];
  if (Array.isArray(raw)) {
    return [...new Set(raw.map((t) => String(t).trim()).filter(Boolean))];
  }
  const parts = String(raw)
    .split(/[\s,，、#]+/)
    .map((t) => t.trim())
    .filter(Boolean);
  return [...new Set(parts)];
}

/**
 * 格式化创建时间（紧凑易读）
 */
export function formatDateTime(iso) {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  const hh = String(d.getHours()).padStart(2, '0');
  const mm = String(d.getMinutes()).padStart(2, '0');
  return `${y}-${m}-${day} ${hh}:${mm}`;
}
