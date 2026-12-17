/**
 * ui/detailModal.js
 * 物品详情查看、编辑、使用打卡与删除弹窗
 */

import {
  CATEGORIES,
  FREQUENCIES,
  ITEM_TYPES,
  STATUSES,
  formatDateTime,
  parseTags,
} from '../config.js';
import { compressImageFile } from '../imageProcessor.js';
import { saveLastLocation } from '../storage.js';
import { renderPillSelector } from './pills.js';
import { showToast } from './toast.js';

export function initDetailModal({ resolveImageUrl, onUpdateItem, onDeleteItem }) {
  const modal = document.getElementById('detailModal');
  const form = document.getElementById('detailForm');
  const titleEl = document.getElementById('detailTitle');
  const metaEl = document.getElementById('detailMeta');
  const photoWrap = modal.querySelector('.detail-photo-wrap');
  const photoPlaceholder = document.getElementById('detailPhotoPlaceholder');
  const photoImg = document.getElementById('detailPhotoImg');
  const replacePhotoInput = document.getElementById('detailReplacePhoto');

  const useCountEl = document.getElementById('detailUseCount');
  const btnCheckin = document.getElementById('btnUseCheckin');

  const nameInput = document.getElementById('detailName');
  const categoryContainer = document.getElementById('detailCategoryPills');
  const typeContainer = document.getElementById('detailTypePills');
  const freqField = document.getElementById('detailFreqField');
  const freqContainer = document.getElementById('detailFreqPills');
  const statusContainer = document.getElementById('detailStatusPills');
  const locationInput = document.getElementById('detailLocation');
  const noteInput = document.getElementById('detailNote');
  const tagsInput = document.getElementById('detailTags');

  const btnDelete = document.getElementById('btnDeleteItem');
  const btnUpdate = document.getElementById('btnUpdateItem');

  let currentItem = null;
  let editCategory = CATEGORIES[0];
  let editType = ITEM_TYPES[0];
  let editFrequency = FREQUENCIES[0];
  let editStatus = STATUSES[1];
  let editUseCount = 0;
  let replacementPhoto = null;
  let deleteArmed = false;
  let deleteTimer = null;
  let isBusy = false;

  function syncFrequencyVisibility() {
    freqField.classList.toggle('hidden', editType !== '实用型');
  }

  function resetDeleteArm() {
    deleteArmed = false;
    clearTimeout(deleteTimer);
    btnDelete.textContent = '删除';
  }

  function clearReplacement() {
    if (replacementPhoto?.previewUrl) {
      URL.revokeObjectURL(replacementPhoto.previewUrl);
    }
    replacementPhoto = null;
    replacePhotoInput.value = '';
  }

  async function open(item) {
    currentItem = item;
    clearReplacement();
    resetDeleteArm();

    editCategory = item.category || CATEGORIES[0];
    editType = ITEM_TYPES.includes(item.itemType) ? item.itemType : ITEM_TYPES[0];
    editFrequency = FREQUENCIES.includes(item.frequency) ? item.frequency : FREQUENCIES[0];
    editStatus = item.status || STATUSES[1];
    editUseCount = Number(item.useCount || 0);

    titleEl.textContent = item.name || `${item.category}（未命名）`;
    metaEl.textContent = `${formatDateTime(item.createdAt)} · ${item.id}`;
    useCountEl.textContent = `${editUseCount} 次`;

    nameInput.value = item.name || '';
    locationInput.value = item.location || '';
    noteInput.value = item.note || '';
    tagsInput.value = (item.tags || []).join(' ');

    renderPillSelector(categoryContainer, CATEGORIES, editCategory, (val) => {
      editCategory = val;
    });
    renderPillSelector(typeContainer, ITEM_TYPES, editType, (val) => {
      editType = val;
      syncFrequencyVisibility();
    });
    renderPillSelector(freqContainer, FREQUENCIES, editFrequency, (val) => {
      editFrequency = val;
    });
    syncFrequencyVisibility();
    renderPillSelector(statusContainer, STATUSES, editStatus, (val) => {
      editStatus = val;
    });

    photoImg.removeAttribute('src');
    photoImg.classList.add('hidden');
    photoWrap.classList.remove('has-photo');
    photoPlaceholder.classList.remove('hidden');
    photoPlaceholder.textContent = item.imagePath ? '正在从仓库加载照片...' : '暂无照片，点击右下角补充';
    photoImg.alt = item.name || item.category || '物品照片';
    modal.classList.remove('hidden');

    if (item.imagePath) {
      const url = await resolveImageUrl(item.imagePath);
      if (url && currentItem?.id === item.id) {
        photoImg.src = url;
        photoImg.classList.remove('hidden');
        photoWrap.classList.add('has-photo');
        photoPlaceholder.classList.add('hidden');
      } else if (currentItem?.id === item.id) {
        photoPlaceholder.textContent = '照片暂不可用，可点击右下角重新上传';
      }
    }
  }

  function close() {
    clearReplacement();
    resetDeleteArm();
    currentItem = null;
    modal.classList.add('hidden');
  }

  btnCheckin.addEventListener('click', () => {
    editUseCount += 1;
    useCountEl.textContent = `${editUseCount} 次`;
  });

  replacePhotoInput.addEventListener('change', async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const result = await compressImageFile(file);
      clearReplacement();
      replacementPhoto = result;
      photoImg.src = result.previewUrl;
      photoImg.classList.remove('hidden');
      photoWrap.classList.add('has-photo');
      photoPlaceholder.classList.add('hidden');
      showToast('已准备新照片，点击「保存修改」生效');
    } catch (err) {
      showToast(err.message || '图片处理失败', 'error');
    }
  });

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    if (!currentItem || isBusy) return;

    isBusy = true;
    btnUpdate.disabled = true;
    btnDelete.disabled = true;
    btnUpdate.textContent = '保存中...';

    try {
      const nextLocation = locationInput.value.trim();
      if (nextLocation) saveLastLocation(nextLocation);

      const updatedFields = {
        name: nameInput.value.trim(),
        category: editCategory,
        itemType: editType,
        frequency: editType === '实用型' ? editFrequency : '',
        location: nextLocation,
        status: editStatus,
        note: noteInput.value.trim(),
        tags: parseTags(tagsInput.value),
        useCount: editUseCount,
      };

      await onUpdateItem({
        item: currentItem,
        updates: updatedFields,
        newPhoto: replacementPhoto,
      });

      showToast('已保存修改', 'success');
      close();
    } catch (err) {
      showToast(err.message || '更新失败', 'error', 3600);
    } finally {
      isBusy = false;
      btnUpdate.disabled = false;
      btnDelete.disabled = false;
      btnUpdate.textContent = '保存修改';
    }
  });

  btnDelete.addEventListener('click', async () => {
    if (!currentItem || isBusy) return;
    if (!deleteArmed) {
      deleteArmed = true;
      btnDelete.textContent = '确认删除？';
      deleteTimer = setTimeout(resetDeleteArm, 4000);
      return;
    }

    isBusy = true;
    btnDelete.disabled = true;
    btnUpdate.disabled = true;
    btnDelete.textContent = '删除中...';

    try {
      await onDeleteItem(currentItem);
      showToast('物品已删除');
      close();
    } catch (err) {
      showToast(err.message || '删除失败', 'error', 3600);
      resetDeleteArm();
    } finally {
      isBusy = false;
      btnDelete.disabled = false;
      btnUpdate.disabled = false;
    }
  });

  return { open, close };
}
