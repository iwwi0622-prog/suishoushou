/**
 * ui/settingsModal.js
 * GitHub 私有仓库同步设置弹窗
 */

import { DEFAULT_BRANCH } from '../config.js';
import {
  clearGitHubConfig,
  getGitHubConfig,
  saveGitHubConfig,
  setDemoMode,
} from '../storage.js';
import { testAndInitConnection } from '../githubApi.js';
import { clearImageCache } from '../imageCache.js';
import { showToast } from './toast.js';

export function initSettingsModal({ onConfigSaved, onConfigCleared, onExportJson }) {
  const modal = document.getElementById('settingsModal');
  const form = document.getElementById('settingsForm');
  const ownerInput = document.getElementById('cfgOwner');
  const repoInput = document.getElementById('cfgRepo');
  const branchInput = document.getElementById('cfgBranch');
  const tokenInput = document.getElementById('cfgToken');
  const btnToggleToken = document.getElementById('btnToggleToken');
  const btnTest = document.getElementById('btnTestConnection');
  const btnSave = document.getElementById('btnSaveSettings');
  const statusBox = document.getElementById('connectionStatus');
  const btnClearCache = document.getElementById('btnClearCache');
  const btnExport = document.getElementById('btnExportJson');
  const btnClearCfg = document.getElementById('btnClearConfig');

  function setStatus(type, message) {
    if (!message) {
      statusBox.className = 'status-box hidden';
      statusBox.textContent = '';
      return;
    }
    statusBox.className = `status-box status-box--${type}`;
    statusBox.textContent = message;
  }

  function readFormConfig() {
    return {
      owner: ownerInput.value.trim(),
      repo: repoInput.value.trim(),
      branch: branchInput.value.trim() || DEFAULT_BRANCH,
      token: tokenInput.value.trim(),
    };
  }

  function validateForm(cfg) {
    if (!cfg.owner) return '请填写 GitHub 用户名 (owner)';
    if (!cfg.repo) return '请填写私有数据仓库名 (repo)';
    if (!cfg.token) return '请填写 Fine-grained PAT Token';
    return null;
  }

  function open() {
    const existing = getGitHubConfig();
    ownerInput.value = existing?.owner || '';
    repoInput.value = existing?.repo || '';
    branchInput.value = existing?.branch || DEFAULT_BRANCH;
    tokenInput.value = existing?.token || '';
    tokenInput.type = 'password';
    btnToggleToken.textContent = '显示';
    setStatus(null, '');
    modal.classList.remove('hidden');
  }

  function close() {
    modal.classList.add('hidden');
  }

  btnToggleToken.addEventListener('click', () => {
    const isHidden = tokenInput.type === 'password';
    tokenInput.type = isHidden ? 'text' : 'password';
    btnToggleToken.textContent = isHidden ? '隐藏' : '显示';
  });

  btnTest.addEventListener('click', async () => {
    const cfg = readFormConfig();
    const errMsg = validateForm(cfg);
    if (errMsg) {
      setStatus('error', errMsg);
      return;
    }

    btnTest.disabled = true;
    btnSave.disabled = true;
    btnTest.textContent = '测试中...';
    setStatus('info', '正在验证仓库权限并检查 data/items.json...');

    try {
      const result = await testAndInitConnection(cfg);
      const visibility = result.isPrivate ? '私有仓库' : '公开仓库';
      if (result.initialized) {
        setStatus(
          'success',
          `连接成功（${visibility}）！data/items.json 不存在，已自动初始化为 []。点击「保存配置」即可开始同步。`
        );
      } else {
        setStatus(
          'success',
          `连接成功（${visibility}）！已读取 data/items.json，当前共有 ${result.items.length} 条记录。`
        );
      }
    } catch (err) {
      setStatus('error', err.message || '连接测试失败');
    } finally {
      btnTest.disabled = false;
      btnSave.disabled = false;
      btnTest.textContent = '测试连接';
    }
  });

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const cfg = readFormConfig();
    const errMsg = validateForm(cfg);
    if (errMsg) {
      setStatus('error', errMsg);
      return;
    }

    btnSave.disabled = true;
    btnTest.disabled = true;
    btnSave.textContent = '保存并连接...';
    setStatus('info', '正在保存配置并同步数据...');

    try {
      const result = await testAndInitConnection(cfg);
      saveGitHubConfig(cfg);
      setDemoMode(false);
      close();
      await onConfigSaved(cfg, result.items);
      showToast(
        result.initialized
          ? '仓库已连接，并自动初始化 data/items.json'
          : `同步完成，共 ${result.items.length} 件物品`,
        'success'
      );
    } catch (err) {
      setStatus('error', err.message || '保存失败，请先检查仓库配置');
    } finally {
      btnSave.disabled = false;
      btnTest.disabled = false;
      btnSave.textContent = '保存配置';
    }
  });

  btnClearCache.addEventListener('click', async () => {
    await clearImageCache();
    showToast('已清空本地图片缓存', 'success');
  });

  btnExport.addEventListener('click', () => {
    onExportJson();
  });

  let clearConfirmTimer = null;
  let clearArmed = false;
  btnClearCfg.addEventListener('click', () => {
    if (!clearArmed) {
      clearArmed = true;
      btnClearCfg.textContent = '再点一次确认清除';
      clearConfirmTimer = setTimeout(() => {
        clearArmed = false;
        btnClearCfg.textContent = '清除配置';
      }, 3500);
      return;
    }
    clearTimeout(clearConfirmTimer);
    clearArmed = false;
    btnClearCfg.textContent = '清除配置';
    clearGitHubConfig();
    setDemoMode(false);
    close();
    onConfigCleared();
    showToast('已清除本地 GitHub 配置');
  });

  return { open, close };
}
