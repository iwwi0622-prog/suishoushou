/**
 * store.js
 * 轻量响应式状态管理与筛选/分组计算（与 DOM 完全解耦）
 */

import { ACTIONS } from './config.js';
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
    action: '全部',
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
    action: '全部',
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

export function getActionCounts() {
  const counts = { 全部: state.items.length };
  for (const act of ACTIONS) counts[act] = 0;
  for (const item of state.items) {
    if (counts[item.action] !== undefined) {
      counts[item.action] += 1;
    } else {
      counts[item.action] = 1;
    }
  }
  return counts;
}

export function getFilteredItems() {
  const { action, category, status, location, query } = state.filters;
  const q = query.trim().toLowerCase();

  return state.items.filter((item) => {
    if (action !== '全部' && item.action !== action) return false;
    if (category !== '全部' && item.category !== category) return false;
    if (status !== '全部' && item.status !== status) return false;
    if (location !== '全部' && item.location !== location) return false;

    if (q) {
      const haystack = [
        item.name,
        item.note,
        item.location,
        item.category,
        item.action,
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

export function getGroupedByAction(items) {
  const groups = new Map();
  for (const act of ACTIONS) {
    groups.set(act, []);
  }
  for (const item of items) {
    const key = item.action || '其他';
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(item);
  }
  return [...groups.entries()].filter(([, list]) => list.length > 0);
}
