/**
 * storage.js
 * 本地 localStorage 配置、输入记忆与离线试用数据管理
 * 所有敏感配置（PAT）仅存于用户本地浏览器。
 */

import { DEFAULT_BRANCH } from './config.js';

const KEYS = {
  GITHUB_CONFIG: 'suishoushou:github_config',
  LAST_LOCATION: 'suishoushou:last_location',
  RECENT_LOCATIONS: 'suishoushou:recent_locations',
  LAST_DEFAULTS: 'suishoushou:last_defaults',
  VIEW_MODE: 'suishoushou:view_mode',
  DEMO_MODE: 'suishoushou:demo_mode',
  DEMO_ITEMS: 'suishoushou:demo_items',
  CACHED_ITEMS: 'suishoushou:cached_items',
};

function readJson(key, fallback) {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw);
  } catch {
    return fallback;
  }
}

function writeJson(key, value) {
  localStorage.setItem(key, JSON.stringify(value));
}

/* ---------- GitHub 配置 ---------- */

export function getGitHubConfig() {
  const cfg = readJson(KEYS.GITHUB_CONFIG, null);
  if (!cfg || !cfg.owner || !cfg.repo || !cfg.token) return null;
  return {
    owner: String(cfg.owner).trim(),
    repo: String(cfg.repo).trim(),
    branch: String(cfg.branch || DEFAULT_BRANCH).trim() || DEFAULT_BRANCH,
    token: String(cfg.token).trim(),
  };
}

export function saveGitHubConfig(cfg) {
  const clean = {
    owner: String(cfg.owner || '').trim(),
    repo: String(cfg.repo || '').trim(),
    branch: String(cfg.branch || DEFAULT_BRANCH).trim() || DEFAULT_BRANCH,
    token: String(cfg.token || '').trim(),
  };
  writeJson(KEYS.GITHUB_CONFIG, clean);
  return clean;
}

export function clearGitHubConfig() {
  localStorage.removeItem(KEYS.GITHUB_CONFIG);
  localStorage.removeItem(KEYS.CACHED_ITEMS);
}

/* ---------- 批量录入记忆（所在地 & 默认选项） ---------- */

export function getLastLocation() {
  return localStorage.getItem(KEYS.LAST_LOCATION) || '';
}

export function saveLastLocation(location) {
  const trimmed = String(location || '').trim();
  if (!trimmed) return;
  localStorage.setItem(KEYS.LAST_LOCATION, trimmed);

  const recent = getRecentLocations().filter((loc) => loc !== trimmed);
  recent.unshift(trimmed);
  writeJson(KEYS.RECENT_LOCATIONS, recent.slice(0, 6));
}

export function getRecentLocations() {
  const list = readJson(KEYS.RECENT_LOCATIONS, []);
  return Array.isArray(list) ? list : [];
}

export function getLastCaptureDefaults() {
  return readJson(KEYS.LAST_DEFAULTS, {});
}

export function saveLastCaptureDefaults(partial) {
  const current = getLastCaptureDefaults();
  writeJson(KEYS.LAST_DEFAULTS, { ...current, ...partial });
}

/* ---------- 视图偏好 ---------- */

export function getViewMode() {
  const v = localStorage.getItem(KEYS.VIEW_MODE);
  return v === 'list' ? 'list' : 'grid';
}

export function saveViewMode(mode) {
  localStorage.setItem(KEYS.VIEW_MODE, mode === 'list' ? 'list' : 'grid');
}

/* ---------- 列表快速缓存（提升首屏速度） ---------- */

export function getCachedItems() {
  const items = readJson(KEYS.CACHED_ITEMS, null);
  return Array.isArray(items) ? items : null;
}

export function saveCachedItems(items) {
  writeJson(KEYS.CACHED_ITEMS, items);
}

/* ---------- 本地试用模式 ---------- */

export function isDemoMode() {
  return localStorage.getItem(KEYS.DEMO_MODE) === '1';
}

export function setDemoMode(enabled) {
  if (enabled) {
    localStorage.setItem(KEYS.DEMO_MODE, '1');
  } else {
    localStorage.removeItem(KEYS.DEMO_MODE);
  }
}

export function getDemoItems() {
  const items = readJson(KEYS.DEMO_ITEMS, []);
  return Array.isArray(items) ? items : [];
}

export function saveDemoItems(items) {
  writeJson(KEYS.DEMO_ITEMS, items);
}
