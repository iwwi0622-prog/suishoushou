/**
 * ui/itemList.js
 * 网格视图与按去向分组的打包清单视图 + 私有仓库图片懒加载
 */

import { getTypeBadgeInfo } from '../config.js';
import { getGroupedByType } from '../store.js';

export function createItemListRenderer({ container, resolveImageUrl, onOpenItem, onQuickCapture, onResetFilters }) {
  const observer =
    typeof IntersectionObserver === 'function'
      ? new IntersectionObserver(
          (entries) => {
            for (const entry of entries) {
              if (!entry.isIntersecting) continue;
              const img = entry.target;
              observer.unobserve(img);
              hydrateImage(img);
            }
          },
          { rootMargin: '220px 0px' }
        )
      : null;

  async function hydrateImage(img) {
    const path = img.dataset.imagePath;
    if (!path) return;
    const url = await resolveImageUrl(path);
    if (!url) return;
    // 确保节点仍在文档中且对应同一路径
    if (!img.isConnected || img.dataset.imagePath !== path) return;
    img.src = url;
    img.onload = () => {
      img.classList.add('is-loaded');
      const placeholder = img.parentElement?.querySelector('.item-card-placeholder');
      if (placeholder) placeholder.classList.add('hidden');
    };
  }

  function attachLazyImage(img, imagePath) {
    if (!imagePath) return;
    img.dataset.imagePath = imagePath;
    if (observer) {
      observer.observe(img);
    } else {
      hydrateImage(img);
    }
  }

  function renderSkeleton() {
    const grid = document.createElement('div');
    grid.className = 'skeleton-grid';
    for (let i = 0; i < 6; i++) {
      const card = document.createElement('div');
      card.className = 'skeleton-card';
      card.innerHTML = `
        <div class="skeleton-box"></div>
        <div class="skeleton-lines">
          <div class="skeleton-line"></div>
          <div class="skeleton-line skeleton-line--short"></div>
        </div>
      `;
      grid.appendChild(card);
    }
    container.innerHTML = '';
    container.appendChild(grid);
  }

  function renderEmpty(totalCount, mode) {
    container.innerHTML = '';
    const empty = document.createElement('div');
    empty.className = 'empty-state';

    if (totalCount === 0) {
      const desc =
        mode === 'unconfigured'
          ? '先在右上角配置 GitHub 私有仓库，或点击上方「本地试用」立即体验拍照归档。'
          : '点击底部「拍照上传」，拍下物品并标好实用/装饰属性，名称和备注可以慢慢补。';

      empty.innerHTML = `
        <div class="empty-state-icon" aria-hidden="true">
          <svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">
            <rect x="3" y="7" width="18" height="13" rx="2.5"></rect>
            <path d="M8 7V5a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"></path>
            <circle cx="12" cy="13.5" r="2.5"></circle>
          </svg>
        </div>
        <p class="empty-state-title">还没有归档任何物品</p>
        <p class="empty-state-desc">${desc}</p>
      `;

      if (mode !== 'unconfigured') {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'btn btn--primary btn--sm';
        btn.textContent = '拍第一件物品';
        btn.addEventListener('click', onQuickCapture);
        empty.appendChild(btn);
      }
    } else {
      empty.innerHTML = `
        <p class="empty-state-title">当前筛选条件下没有物品</p>
        <p class="empty-state-desc">共有 ${totalCount} 件已归档物品，尝试切换筛选条件或清空搜索关键词。</p>
      `;
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'btn btn--secondary btn--sm';
      btn.textContent = '重置筛选';
      btn.addEventListener('click', onResetFilters);
      empty.appendChild(btn);
    }

    container.appendChild(empty);
  }

  function renderGrid(items) {
    const grid = document.createElement('div');
    grid.className = 'items-grid';

    for (const item of items) {
      const card = document.createElement('button');
      card.type = 'button';
      card.className = 'item-card';
      card.addEventListener('click', () => onOpenItem(item));

      const media = document.createElement('div');
      media.className = 'item-card-media';

      const badgeInfo = getTypeBadgeInfo(item);
      const badge = document.createElement('span');
      badge.className = `item-card-badge type-pill type-pill--${badgeInfo.variant}`;
      badge.textContent = badgeInfo.label;
      media.appendChild(badge);

      const placeholder = document.createElement('div');
      placeholder.className = 'item-card-placeholder';
      placeholder.textContent = item.imagePath ? '加载中...' : item.category;
      media.appendChild(placeholder);

      if (item.imagePath) {
        const img = document.createElement('img');
        img.alt = item.name || item.category;
        img.decoding = 'async';
        media.appendChild(img);
        attachLazyImage(img, item.imagePath);
      }

      const body = document.createElement('div');
      body.className = 'item-card-body';

      const title = document.createElement('div');
      title.className = `item-card-title${item.name ? '' : ' item-card-title--empty'}`;
      title.textContent = item.name || `${item.category} · 待补名称`;

      const meta = document.createElement('div');
      meta.className = 'item-card-meta';

      const cat = document.createElement('span');
      cat.textContent = item.category;

      const loc = document.createElement('span');
      loc.className = 'item-card-loc';
      loc.textContent = item.location || item.status;

      meta.append(cat, loc);
      body.append(title, meta);
      card.append(media, body);
      grid.appendChild(card);
    }

    container.innerHTML = '';
    container.appendChild(grid);
  }

  function renderChecklist(items) {
    const groups = getGroupedByType(items);
    const wrap = document.createElement('div');
    wrap.className = 'checklist-groups';

    for (const group of groups) {
      const section = document.createElement('section');
      section.className = 'checklist-group';

      const header = document.createElement('div');
      header.className = 'checklist-group-header';
      header.innerHTML = `
        <div class="checklist-group-title">
          <span class="type-pill type-pill--${group.key}">${group.label}</span>
        </div>
        <span class="checklist-group-count">${group.items.length} 件</span>
      `;
      section.appendChild(header);

      for (const item of group.items) {
        const row = document.createElement('button');
        row.type = 'button';
        row.className = 'checklist-row';
        row.addEventListener('click', () => onOpenItem(item));

        const thumb = document.createElement('div');
        thumb.className = 'checklist-thumb';
        if (item.imagePath) {
          const img = document.createElement('img');
          img.alt = item.name || item.category;
          img.decoding = 'async';
          thumb.appendChild(img);
          attachLazyImage(img, item.imagePath);
        }

        const info = document.createElement('div');
        info.className = 'checklist-info';

        const nameEl = document.createElement('div');
        nameEl.className = 'checklist-name';
        nameEl.textContent = item.name || `${item.category}（未命名）`;

        const subParts = [item.category, item.location, item.note].filter(Boolean);
        const subEl = document.createElement('div');
        subEl.className = 'checklist-sub';
        subEl.textContent = subParts.join(' · ') || '暂无备注';

        info.append(nameEl, subEl);

        const statusEl = document.createElement('span');
        statusEl.className = 'checklist-status';
        statusEl.textContent = item.status;

        row.append(thumb, info, statusEl);
        section.appendChild(row);
      }

      wrap.appendChild(section);
    }

    container.innerHTML = '';
    container.appendChild(wrap);
  }

  function render({ loading, items, filteredItems, viewMode, mode }) {
    if (loading && items.length === 0) {
      renderSkeleton();
      return;
    }
    if (filteredItems.length === 0) {
      renderEmpty(items.length, mode);
      return;
    }
    if (viewMode === 'list') {
      renderChecklist(filteredItems);
    } else {
      renderGrid(filteredItems);
    }
  }

  return { render };
}
