/**
 * store.js
 * 轻量响应式状态管理与筛选/分组计算（与 DOM 完全解耦）
 */

import { getTypeBadgeInfo } from './config.js';
import { getViewMode, saveViewMode } from './storage.js';

const listeners = new Set();

const state = {
  mode: 'unconfigured', // 'unconfigured' | 'github' | 'demo'
  syncState: 'idle',    // 'idle' | 'syncing' | 'synced' | 'error'
  syncMessage: '未连接仓库',
  loading: false,
  items: [],
  viewMode: getViewMode(), // 'grid' | 'list'
  filters: {
    typeFilter: '全部', // '全部' | '实用型' | '高频' | '低频' | '装饰型'
    category: '全部',
    status: '全部',
    location: '全部',
    query: '',
  },
};

export function getState() {
  return state;
}

export function subscribe(fn) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

function emit() {
  for (const fn of listeners) {
    fn(state);
  }
}

export function setMode(mode) {
  state.mode = mode;
  emit();
}

export function setSyncStatus(syncState, syncMessage) {
  state.syncState = syncState;
  state.syncMessage = syncMessage;
  emit();
}

export function setLoading(loading) {
  state.loading = loading;
  emit();
}

export function setItems(items) {
  // 默认按创建时间倒序（最新录入排在最前）
  state.items = [...items].sort((a, b) => {
    return String(b.createdAt || '').localeCompare(String(a.createdAt || ''));
  });
  emit();
}

export function setViewMode(mode) {
  state.viewMode = mode === 'list' ? 'list' : 'grid';
  saveViewMode(state.viewMode);
  emit();
}

export function setFilter(patch) {
  state.filters = { ...state.filters, ...patch };
  emit();
}

export function resetFilters() {
  state.filters = {
    typeFilter: '全部',
    category: '全部',
    status: '全部',
    location: '全部',
    query: '',
  };
  emit();
}

/* ---------- 派生选择器 ---------- */

export function hasSecondaryFilters() {
  const { status, location } = state.filters;
  return status !== '全部' || location !== '全部';
}

export function getAllLocations() {
  const set = new Set();
  for (const item of state.items) {
    if (item.location) set.add(item.location);
  }
  return [...set];
}

export function getTypeCounts() {
  const counts = {
    全部: state.items.length,
    实用型: 0,
    高频: 0,
    低频: 0,
    装饰型: 0,
  };
  for (const item of state.items) {
    if (item.itemType === '装饰型') {
      counts.装饰型 += 1;
    } else {
      counts.实用型 += 1;
      if (item.frequency === '低频') {
        counts.低频 += 1;
      } else {
        counts.高频 += 1;
      }
    }
  }
  return counts;
}

export function getFilteredItems() {
  const { typeFilter, category, status, location, query } = state.filters;
  const q = query.trim().toLowerCase();

  return state.items.filter((item) => {
    if (typeFilter === '实用型' && item.itemType !== '实用型') return false;
    if (typeFilter === '装饰型' && item.itemType !== '装饰型') return false;
    if (typeFilter === '高频' && !(item.itemType === '实用型' && item.frequency === '高频')) {
      return false;
    }
    if (typeFilter === '低频' && !(item.itemType === '实用型' && item.frequency === '低频')) {
      return false;
    }

    if (category !== '全部' && item.category !== category) return false;
    if (status !== '全部' && item.status !== status) return false;
    if (location !== '全部' && item.location !== location) return false;

    if (q) {
      const haystack = [
        item.name,
        item.note,
        item.location,
        item.category,
        item.itemType,
        item.frequency,
        item.status,
        ...(item.tags || []),
      ]
        .join(' ')
        .toLowerCase();
      if (!haystack.includes(q)) return false;
    }
    return true;
  });
}

export function getGroupedByType(items) {
  const order = [
    { key: 'practical-high', label: '实用 · 高频' },
    { key: 'practical-low', label: '实用 · 低频' },
    { key: 'decorative', label: '装饰型' },
  ];
  const buckets = new Map(order.map((g) => [g.key, { ...g, items: [] }]));

  for (const item of items) {
    const { variant } = getTypeBadgeInfo(item);
    buckets.get(variant)?.items.push(item);
  }
  return [...buckets.values()].filter((g) => g.items.length > 0);
}
