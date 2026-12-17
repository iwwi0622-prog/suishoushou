/**
 * app.js
 * 应用主入口：协调状态、GitHub 私有仓库同步与各个 UI 模块
 */

import {
  CATEGORIES,
  IMAGE_DIR_PATH,
  STATUSES,
  TYPE_FILTER_TABS,
  createItemRecord,
  normalizeItem,
} from './config.js';
import {
  getCachedItems,
  getDemoItems,
  getGitHubConfig,
  isDemoMode,
  saveCachedItems,
  saveDemoItems,
  setDemoMode,
} from './storage.js';
import {
  deleteImage,
  fetchItems,
  fetchPrivateImageBlob,
  mutateItemsJson,
  uploadImage,
} from './githubApi.js';
import {
  deleteCachedBlob,
  getCachedObjectUrl,
  setCachedBlob,
} from './imageCache.js';
import {
  getAllLocations,
  getFilteredItems,
  getState,
  getTypeCounts,
  hasSecondaryFilters,
  resetFilters,
  setFilter,
  setItems,
  setLoading,
  setMode,
  setSyncStatus,
  setViewMode,
  subscribe,
} from './store.js';
import { showToast } from './ui/toast.js';
import { initSettingsModal } from './ui/settingsModal.js';
import { initCaptureModal } from './ui/captureModal.js';
import { initDetailModal } from './ui/detailModal.js';
import { createItemListRenderer } from './ui/itemList.js';

/* ---------- DOM 引用 ---------- */
const syncStatusBadge = document.getElementById('syncStatusBadge');
const setupBanner = document.getElementById('setupBanner');
const btnBannerSetup = document.getElementById('btnBannerSetup');
const btnBannerDemo = document.getElementById('btnBannerDemo');
const btnSettings = document.getElementById('btnSettings');
const btnSync = document.getElementById('btnSync');
const btnViewToggle = document.getElementById('btnViewToggle');
const iconViewGrid = document.getElementById('iconViewGrid');
const iconViewList = document.getElementById('iconViewList');
const btnQuickCapture = document.getElementById('btnQuickCapture');
const btnDirectGallery = document.getElementById('btnDirectGallery');
const directCameraInput = document.getElementById('directCameraInput');
const directGalleryInput = document.getElementById('directGalleryInput');

const typeTabsEl = document.getElementById('typeTabs');
const categoryChipsEl = document.getElementById('categoryChips');
const statusFilterChipsEl = document.getElementById('statusFilterChips');
const locationFilterChipsEl = document.getElementById('locationFilterChips');
const searchInput = document.getElementById('searchInput');
const btnClearSearch = document.getElementById('btnClearSearch');
const btnFilterDrawer = document.getElementById('btnFilterDrawer');
const moreFiltersEl = document.getElementById('moreFilters');
const activeFilterDot = document.getElementById('activeFilterDot');
const filterSummaryText = document.getElementById('filterSummaryText');
const btnResetFilters = document.getElementById('btnResetFilters');
const itemsContainer = document.getElementById('itemsContainer');

/* ---------- 私有仓库图片加载队列（并发限流 + 去重 + IndexedDB 缓存） ---------- */
const inflightImageLoads = new Map();
const MAX_CONCURRENT_IMG = 4;
let activeImgRequests = 0;
const imgQueue = [];

function enqueueImageFetch(task) {
  return new Promise((resolve) => {
    imgQueue.push({ task, resolve });
    drainImageQueue();
  });
}

function drainImageQueue() {
  while (activeImgRequests < MAX_CONCURRENT_IMG && imgQueue.length > 0) {
    const { task, resolve } = imgQueue.shift();
    activeImgRequests += 1;
    task()
      .then(resolve)
      .catch(() => resolve(null))
      .finally(() => {
        activeImgRequests -= 1;
        drainImageQueue();
      });
  }
}

async function resolveImageUrl(imagePath) {
  if (!imagePath) return null;

  // 1. 优先命中本地 IndexedDB / 内存缓存
  const cached = await getCachedObjectUrl(imagePath);
  if (cached) return cached;

  // 2. 非 GitHub 模式没有远端图片可拉取
  const cfg = getGitHubConfig();
  if (!cfg || getState().mode !== 'github') return null;

  // 3. 去重并发请求
  if (inflightImageLoads.has(imagePath)) {
    return inflightImageLoads.get(imagePath);
  }

  const promise = enqueueImageFetch(async () => {
    const blob = await fetchPrivateImageBlob(cfg, imagePath);
    if (!blob) return null;
    return await setCachedBlob(imagePath, blob);
  }).finally(() => {
    inflightImageLoads.delete(imagePath);
  });

  inflightImageLoads.set(imagePath, promise);
  return promise;
}

/* ---------- 数据读写适配层（GitHub 私有仓库 / 本地试用模式） ---------- */

async function syncFromGitHub(showFeedback = false) {
  const cfg = getGitHubConfig();
  if (!cfg) return;

  btnSync.classList.add('is-spinning');
  setSyncStatus('syncing', '正在同步...');
  if (getState().items.length === 0) setLoading(true);

  try {
    const { items } = await fetchItems(cfg);
    setItems(items);
    saveCachedItems(items);
    setSyncStatus('synced', `${cfg.repo} · ${items.length} 件`);
    if (showFeedback) {
      showToast(`已同步最新数据（${items.length} 件）`, 'success');
    }
  } catch (err) {
    setSyncStatus('error', '同步失败');
    showToast(err.message || '同步失败', 'error', 3600);
  } finally {
    setLoading(false);
    btnSync.classList.remove('is-spinning');
  }
}

async function createItem({ payload, photo, onProgress }) {
  const mode = getState().mode;
  if (mode === 'unconfigured') {
    throw new Error('请先在右上角配置 GitHub 仓库，或开启「本地试用」');
  }

  const record = createItemRecord({
    ...payload,
    imagePath: photo ? undefined : '',
  });

  if (mode === 'demo') {
    if (photo && record.imagePath) {
      await setCachedBlob(record.imagePath, photo.blob);
    }
    const next = [record, ...getState().items];
    saveDemoItems(next);
    setItems(next);
    setSyncStatus('demo', `本地试用 · ${next.length} 件`);
    return record;
  }

  const cfg = getGitHubConfig();
  setSyncStatus('syncing', '正在上传...');

  try {
    // 1. 先上传图片文件并写入本地缓存
    if (photo && record.imagePath) {
      onProgress?.('上传照片...');
      await uploadImage(
        cfg,
        record.imagePath,
        photo.base64,
        `feat(item): add photo ${record.id}`,
        false
      );
      await setCachedBlob(record.imagePath, photo.blob);
    }

    // 2. 冲突安全写入 data/items.json
    onProgress?.('写入清单...');
    const { items: nextItems } = await mutateItemsJson(
      cfg,
      (latest) => [record, ...latest],
      `feat(item): add ${record.name || record.category} (${record.id})`
    );
    setItems(nextItems);
    saveCachedItems(nextItems);
    setSyncStatus('synced', `${cfg.repo} · ${nextItems.length} 件`);
    return record;
  } catch (err) {
    setSyncStatus('error', '上传中断');
    throw err;
  }
}

async function updateItem({ item, updates, newPhoto }) {
  const mode = getState().mode;
  const nextImagePath = newPhoto
    ? item.imagePath || `${IMAGE_DIR_PATH}/${item.id}.jpg`
    : item.imagePath;

  const merged = normalizeItem({
    ...item,
    ...updates,
    imagePath: nextImagePath,
  });

  if (mode === 'demo') {
    if (newPhoto && nextImagePath) {
      await setCachedBlob(nextImagePath, newPhoto.blob);
    }
    const next = getState().items.map((it) => (it.id === item.id ? merged : it));
    saveDemoItems(next);
    setItems(next);
    return merged;
  }

  const cfg = getGitHubConfig();
  setSyncStatus('syncing', '正在保存...');

  try {
    if (newPhoto && nextImagePath) {
      await uploadImage(
        cfg,
        nextImagePath,
        newPhoto.base64,
        `chore(item): update photo ${item.id}`,
        true
      );
      await setCachedBlob(nextImagePath, newPhoto.blob);
    }

    const { items: nextItems } = await mutateItemsJson(
      cfg,
      (latest) => latest.map((it) => (it.id === item.id ? merged : it)),
      `chore(item): update ${merged.name || merged.category} (${merged.id})`
    );
    setItems(nextItems);
    saveCachedItems(nextItems);
    setSyncStatus('synced', `${cfg.repo} · ${nextItems.length} 件`);
    return merged;
  } catch (err) {
    setSyncStatus('error', '保存失败');
    throw err;
  }
}

async function deleteItem(item) {
  const mode = getState().mode;

  if (mode === 'demo') {
    if (item.imagePath) await deleteCachedBlob(item.imagePath);
    const next = getState().items.filter((it) => it.id !== item.id);
    saveDemoItems(next);
    setItems(next);
    setSyncStatus('demo', `本地试用 · ${next.length} 件`);
    return;
  }

  const cfg = getGitHubConfig();
  setSyncStatus('syncing', '正在删除...');

  try {
    const { items: nextItems } = await mutateItemsJson(
      cfg,
      (latest) => latest.filter((it) => it.id !== item.id),
      `chore(item): delete ${item.name || item.category} (${item.id})`
    );

    if (item.imagePath) {
      try {
        await deleteImage(cfg, item.imagePath, `chore(item): remove photo ${item.id}`);
      } catch {
        // 图片清理失败不阻断记录删除
      }
      await deleteCachedBlob(item.imagePath);
    }

    setItems(nextItems);
    saveCachedItems(nextItems);
    setSyncStatus('synced', `${cfg.repo} · ${nextItems.length} 件`);
  } catch (err) {
    setSyncStatus('error', '删除失败');
    throw err;
  }
}

function exportItemsJson() {
  const data = JSON.stringify(getState().items, null, 2);
  const blob = new Blob([data], { type: 'application/json;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  const today = new Date().toISOString().slice(0, 10).replace(/-/g, '');
  a.href = url;
  a.download = `suishoushou-items-${today}.json`;
  a.click();
  URL.revokeObjectURL(url);
  showToast('已导出 JSON 备份文件');
}

/* ---------- 初始化各 UI 模块 ---------- */

const settingsModal = initSettingsModal({
  onConfigSaved: async (cfg, initialItems) => {
    setMode('github');
    setItems(initialItems);
    saveCachedItems(initialItems);
    setSyncStatus('synced', `${cfg.repo} · ${initialItems.length} 件`);
  },
  onConfigCleared: () => {
    setMode('unconfigured');
    setItems([]);
    setSyncStatus('idle', '未连接仓库');
  },
  onExportJson: exportItemsJson,
});

const captureModal = initCaptureModal({
  onCreateItem: createItem,
});

const detailModal = initDetailModal({
  resolveImageUrl,
  onUpdateItem: updateItem,
  onDeleteItem: deleteItem,
});

const listRenderer = createItemListRenderer({
  container: itemsContainer,
  resolveImageUrl,
  onOpenItem: (item) => detailModal.open(item),
  onQuickCapture: () => openCaptureOrPrompt(),
  onResetFilters: () => {
    searchInput.value = '';
    resetFilters();
  },
});

function openCaptureOrPrompt() {
  if (getState().mode === 'unconfigured') {
    showToast('请先配置 GitHub 仓库，或点上方「本地试用」');
    settingsModal.open();
    return;
  }
  directCameraInput.click();
}

/* ---------- 筛选栏与头部状态渲染 ---------- */

function renderFilterChips(container, options, activeValue, onSelect) {
  container.innerHTML = '';
  for (const opt of options) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = `chip${opt === activeValue ? ' is-active' : ''}`;
    btn.textContent = opt;
    btn.addEventListener('click', () => onSelect(opt));
    container.appendChild(btn);
  }
}

function renderApp(state) {
  // 1. 同步状态徽标
  const badgeVariant =
    state.mode === 'demo' ? 'demo' : state.syncState;
  syncStatusBadge.className = `sync-badge sync-badge--${badgeVariant}`;
  syncStatusBadge.textContent = state.syncMessage;

  // 2. 未配置横幅
  setupBanner.classList.toggle('hidden', state.mode !== 'unconfigured');

  // 3. 视图切换图标
  iconViewGrid.classList.toggle('hidden', state.viewMode === 'list');
  iconViewList.classList.toggle('hidden', state.viewMode === 'grid');

  // 4. 属性与使用频率 Tab（带实时统计数字）
  const counts = getTypeCounts();
  typeTabsEl.innerHTML = '';
  for (const tab of TYPE_FILTER_TABS) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.role = 'tab';
    const isActive = state.filters.typeFilter === tab;
    btn.className = `action-tab${isActive ? ' is-active' : ''}`;
    btn.setAttribute('aria-selected', isActive ? 'true' : 'false');
    btn.innerHTML = `<span>${tab}</span><span class="tab-count">${counts[tab] || 0}</span>`;
    btn.addEventListener('click', () => setFilter({ typeFilter: tab }));
    typeTabsEl.appendChild(btn);
  }

  // 5. 分类横向标签
  renderFilterChips(
    categoryChipsEl,
    ['全部', ...CATEGORIES],
    state.filters.category,
    (val) => setFilter({ category: val })
  );

  // 6. 进阶筛选（状态 + 所在地）
  renderFilterChips(
    statusFilterChipsEl,
    ['全部', ...STATUSES],
    state.filters.status,
    (val) => setFilter({ status: val })
  );

  const locations = ['全部', ...getAllLocations()];
  renderFilterChips(
    locationFilterChipsEl,
    locations,
    locations.includes(state.filters.location) ? state.filters.location : '全部',
    (val) => setFilter({ location: val })
  );

  activeFilterDot.classList.toggle('hidden', !hasSecondaryFilters());
  btnClearSearch.classList.toggle('hidden', !state.filters.query);

  // 7. 主列表渲染
  const filteredItems = getFilteredItems();
  filterSummaryText.textContent = `显示 ${filteredItems.length} / ${state.items.length} 件`;

  listRenderer.render({
    loading: state.loading,
    items: state.items,
    filteredItems,
    viewMode: state.viewMode,
    mode: state.mode,
  });
}

/* ---------- 事件绑定 ---------- */

btnSettings.addEventListener('click', () => settingsModal.open());
btnBannerSetup.addEventListener('click', () => settingsModal.open());

btnBannerDemo.addEventListener('click', () => {
  setDemoMode(true);
  setMode('demo');
  const demoItems = getDemoItems().map(normalizeItem).filter(Boolean);
  setItems(demoItems);
  setSyncStatus('demo', `本地试用 · ${demoItems.length} 件`);
  showToast('已进入本地试用模式，随时可在右上角绑定 GitHub 仓库');
});

btnSync.addEventListener('click', () => {
  if (getState().mode === 'github') {
    syncFromGitHub(true);
  } else if (getState().mode === 'demo') {
    showToast('当前为本地试用模式，配置 GitHub 仓库后可云端同步');
  } else {
    settingsModal.open();
  }
});

btnViewToggle.addEventListener('click', () => {
  const next = getState().viewMode === 'grid' ? 'list' : 'grid';
  setViewMode(next);
  showToast(next === 'list' ? '已切换为属性分组清单视图' : '已切换为照片网格视图');
});

function guardDirectPicker(e) {
  if (getState().mode === 'unconfigured') {
    e.preventDefault();
    showToast('请先配置 GitHub 仓库，或点上方「本地试用」');
    settingsModal.open();
  }
}

btnQuickCapture.addEventListener('click', guardDirectPicker);
btnDirectGallery.addEventListener('click', guardDirectPicker);

async function handleDirectFile(inputEl) {
  const file = inputEl.files?.[0];
  inputEl.value = '';
  if (!file) return;
  await captureModal.openWithFile(file);
}

directCameraInput.addEventListener('change', () => handleDirectFile(directCameraInput));
directGalleryInput.addEventListener('change', () => handleDirectFile(directGalleryInput));

searchInput.addEventListener('input', (e) => {
  setFilter({ query: e.target.value });
});

btnClearSearch.addEventListener('click', () => {
  searchInput.value = '';
  setFilter({ query: '' });
  searchInput.focus();
});

btnFilterDrawer.addEventListener('click', () => {
  const expanded = btnFilterDrawer.getAttribute('aria-expanded') === 'true';
  btnFilterDrawer.setAttribute('aria-expanded', expanded ? 'false' : 'true');
  moreFiltersEl.classList.toggle('hidden', expanded);
});

btnResetFilters.addEventListener('click', () => {
  searchInput.value = '';
  resetFilters();
});

// 统一弹窗关闭（关闭按钮、点击遮罩、ESC 键）
document.querySelectorAll('[data-close-modal]').forEach((btn) => {
  btn.addEventListener('click', () => {
    const id = btn.dataset.closeModal;
    if (id === 'settingsModal') settingsModal.close();
    if (id === 'captureModal') captureModal.close();
    if (id === 'detailModal') detailModal.close();
  });
});

for (const [id, controller] of [
  ['settingsModal', settingsModal],
  ['captureModal', captureModal],
  ['detailModal', detailModal],
]) {
  const el = document.getElementById(id);
  el.addEventListener('click', (e) => {
    if (e.target === el) controller.close();
  });
}

document.addEventListener('keydown', (e) => {
  if (e.key !== 'Escape') return;
  settingsModal.close();
  captureModal.close();
  detailModal.close();
});

/* ---------- 启动引导 ---------- */

subscribe(renderApp);

function bootstrap() {
  const cfg = getGitHubConfig();
  if (cfg) {
    setMode('github');
    const cached = getCachedItems();
    if (cached && cached.length > 0) {
      setItems(cached.map(normalizeItem).filter(Boolean));
    }
    syncFromGitHub(false);
    return;
  }

  if (isDemoMode()) {
    setMode('demo');
    const demoItems = getDemoItems().map(normalizeItem).filter(Boolean);
    setItems(demoItems);
    setSyncStatus('demo', `本地试用 · ${demoItems.length} 件`);
    return;
  }

  setMode('unconfigured');
  setSyncStatus('idle', '未连接仓库');
}

bootstrap();
