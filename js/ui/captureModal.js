/**
 * ui/captureModal.js
 * 快速拍照与批量录入底部抽屉
 */

import { CATEGORIES, FREQUENCIES, ITEM_TYPES, STATUSES, parseTags } from '../config.js';
import { compressImageFile, formatFileSize } from '../imageProcessor.js';
import {
  getLastCaptureDefaults,
  getLastLocation,
  getRecentLocations,
  saveLastCaptureDefaults,
  saveLastLocation,
} from '../storage.js';
import { renderPillSelector } from './pills.js';
import { showToast } from './toast.js';

export function initCaptureModal({ onCreateItem }) {
  const modal = document.getElementById('captureModal');
  const form = document.getElementById('captureForm');

  const inputCamera = document.getElementById('inputCamera');
  const inputGallery = document.getElementById('inputGallery');
  const photoPreviewWrap = document.getElementById('photoPreviewWrap');
  const photoPreviewImg = document.getElementById('photoPreviewImg');
  const photoSizeInfo = document.getElementById('photoSizeInfo');
  const photoDropEmpty = document.getElementById('photoDropEmpty');
  const btnRetakePhoto = document.getElementById('btnRetakePhoto');

  const categoryContainer = document.getElementById('captureCategoryPills');
  const typeContainer = document.getElementById('captureTypePills');
  const freqField = document.getElementById('captureFreqField');
  const freqContainer = document.getElementById('captureFreqPills');
  const statusContainer = document.getElementById('captureStatusPills');
  const locationInput = document.getElementById('captureLocation');
  const recentLocationChips = document.getElementById('recentLocationChips');

  const optionalDetails = document.getElementById('optionalDetails');
  const nameInput = document.getElementById('captureName');
  const noteInput = document.getElementById('captureNote');
  const tagsInput = document.getElementById('captureTags');

  const btnSaveItem = document.getElementById('btnSaveItem');
  const btnSaveAndNext = document.getElementById('btnSaveAndNext');

  let selectedCategory = CATEGORIES[0];
  let selectedType = ITEM_TYPES[0];
  let selectedFrequency = FREQUENCIES[0];
  let selectedStatus = STATUSES[1];
  let processedPhoto = null; // { blob, base64, previewUrl, originalSize, compressedSize }
  let isSubmitting = false;

  function syncFrequencyVisibility() {
    freqField.classList.toggle('hidden', selectedType !== '实用型');
  }

  function clearPhoto() {
    if (processedPhoto?.previewUrl) {
      URL.revokeObjectURL(processedPhoto.previewUrl);
    }
    processedPhoto = null;
    inputCamera.value = '';
    inputGallery.value = '';
    photoPreviewImg.removeAttribute('src');
    photoPreviewWrap.classList.add('hidden');
    photoDropEmpty.classList.remove('hidden');
  }

  function renderRecentLocations() {
    const recents = getRecentLocations();
    recentLocationChips.innerHTML = '';
    for (const loc of recents) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'recent-chip';
      btn.textContent = loc;
      btn.addEventListener('click', () => {
        locationInput.value = loc;
      });
      recentLocationChips.appendChild(btn);
    }
  }

  function resetFormForBatch(keepSelections = false) {
    clearPhoto();
    nameInput.value = '';
    noteInput.value = '';
    tagsInput.value = '';
    optionalDetails.open = false;

    if (!keepSelections) {
      const savedDefaults = getLastCaptureDefaults();
      selectedCategory = CATEGORIES.includes(savedDefaults.category)
        ? savedDefaults.category
        : CATEGORIES[0];
      selectedType = ITEM_TYPES.includes(savedDefaults.itemType)
        ? savedDefaults.itemType
        : ITEM_TYPES[0];
      selectedFrequency = FREQUENCIES.includes(savedDefaults.frequency)
        ? savedDefaults.frequency
        : FREQUENCIES[0];
      selectedStatus = STATUSES.includes(savedDefaults.status)
        ? savedDefaults.status
        : STATUSES[1];
      locationInput.value = getLastLocation();
    }

    renderPillSelector(categoryContainer, CATEGORIES, selectedCategory, (val) => {
      selectedCategory = val;
    });
    renderPillSelector(typeContainer, ITEM_TYPES, selectedType, (val) => {
      selectedType = val;
      syncFrequencyVisibility();
    });
    renderPillSelector(freqContainer, FREQUENCIES, selectedFrequency, (val) => {
      selectedFrequency = val;
    });
    syncFrequencyVisibility();
    renderPillSelector(statusContainer, STATUSES, selectedStatus, (val) => {
      selectedStatus = val;
    });
    renderRecentLocations();
  }

  function open() {
    resetFormForBatch(false);
    modal.classList.remove('hidden');
  }

  async function openWithFile(file) {
    resetFormForBatch(false);
    modal.classList.remove('hidden');
    if (file) {
      await handleFileSelected(file);
    }
  }

  function close() {
    clearPhoto();
    modal.classList.add('hidden');
  }

  async function handleFileSelected(file) {
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      showToast('请选择图片文件', 'error');
      return;
    }

    try {
      photoSizeInfo.textContent = '压缩处理中...';
      const result = await compressImageFile(file);
      if (processedPhoto?.previewUrl) {
        URL.revokeObjectURL(processedPhoto.previewUrl);
      }
      processedPhoto = result;
      photoPreviewImg.src = result.previewUrl;
      photoSizeInfo.textContent = `压缩后 ${formatFileSize(result.compressedSize)}（原图 ${formatFileSize(result.originalSize)}）`;
      photoDropEmpty.classList.add('hidden');
      photoPreviewWrap.classList.remove('hidden');
    } catch (err) {
      showToast(err.message || '图片处理失败', 'error');
    }
  }

  inputCamera.addEventListener('change', (e) => {
    handleFileSelected(e.target.files?.[0]);
  });

  inputGallery.addEventListener('change', (e) => {
    handleFileSelected(e.target.files?.[0]);
  });

  btnRetakePhoto.addEventListener('click', () => {
    clearPhoto();
  });

  async function submitItem(keepOpenForNext) {
    if (isSubmitting) return;
    const location = locationInput.value.trim();

    isSubmitting = true;
    btnSaveItem.disabled = true;
    btnSaveAndNext.disabled = true;
    const activeBtn = keepOpenForNext ? btnSaveAndNext : btnSaveItem;
    const origText = activeBtn.textContent;
    activeBtn.textContent = processedPhoto ? '上传照片中...' : '保存中...';

    try {
      if (location) saveLastLocation(location);
      saveLastCaptureDefaults({
        category: selectedCategory,
        itemType: selectedType,
        frequency: selectedFrequency,
        status: selectedStatus,
      });

      await onCreateItem({
        payload: {
          category: selectedCategory,
          itemType: selectedType,
          frequency: selectedType === '实用型' ? selectedFrequency : '',
          location,
          status: selectedStatus,
          name: nameInput.value.trim(),
          note: noteInput.value.trim(),
          tags: parseTags(tagsInput.value),
        },
        photo: processedPhoto,
        onProgress: (stageText) => {
          activeBtn.textContent = stageText;
        },
      });

      showToast(keepOpenForNext ? '上传成功，可继续拍下一件' : '照片已上传并归档', 'success');
      if (keepOpenForNext) {
        resetFormForBatch(true);
      } else {
        close();
      }
    } catch (err) {
      showToast(err.message || '上传失败', 'error', 3600);
    } finally {
      isSubmitting = false;
      btnSaveItem.disabled = false;
      btnSaveAndNext.disabled = false;
      activeBtn.textContent = origText;
    }
  }

  form.addEventListener('submit', (e) => {
    e.preventDefault();
    submitItem(false);
  });

  btnSaveAndNext.addEventListener('click', () => {
    submitItem(true);
  });

  return { open, openWithFile, close };
}
