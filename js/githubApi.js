/**
 * githubApi.js
 * 纯前端 GitHub REST API 客户端（面向私有仓库 Contents API）
 *
 * 特点：
 * 1. 安全的 UTF-8 Base64 编解码（完整支持中文与 Emoji，大文件不爆栈）
 * 2. 读取私有仓库图片时携带 PAT，通过 Raw Media Type 直接取二进制 Blob
 * 3. 更新 data/items.json 时自动拉取最新 sha 并支持 409 冲突重试，防止多端覆盖
 */

import { DATA_FILE_PATH, DEFAULT_BRANCH, normalizeItem } from './config.js';

const API_BASE = 'https://api.github.com';

/* ---------- UTF-8 安全 Base64 工具 ---------- */

function utf8ToBase64(str) {
  const bytes = new TextEncoder().encode(str);
  const chunkSize = 0x8000;
  let binary = '';
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
  }
  return btoa(binary);
}

function base64ToUtf8(b64) {
  const clean = String(b64 || '').replace(/\s/g, '');
  const binary = atob(clean);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return new TextDecoder('utf-8').decode(bytes);
}

function base64ToBlob(b64, mimeType = 'image/jpeg') {
  const clean = String(b64 || '').replace(/\s/g, '');
  const binary = atob(clean);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return new Blob([bytes], { type: mimeType });
}

/* ---------- 请求封装 ---------- */

function encodeRepoPath(path) {
  return path
    .split('/')
    .map((seg) => encodeURIComponent(seg))
    .join('/');
}

function buildHeaders(token, accept = 'application/vnd.github+json') {
  return {
    Authorization: `Bearer ${token}`,
    Accept: accept,
    'X-GitHub-Api-Version': '2022-11-28',
  };
}

async function parseErrorMessage(res) {
  let detail = '';
  try {
    const body = await res.json();
    detail = body.message || '';
  } catch {
    detail = res.statusText || '';
  }

  if (res.status === 401) {
    return 'Token 无效或已过期，请检查 Fine-grained PAT 是否粘贴完整。';
  }
  if (res.status === 403) {
    return `权限不足（403）：请确认 Token 已对该仓库授予 Contents: Read and write 权限。${detail ? ` (${detail})` : ''}`;
  }
  if (res.status === 404) {
    return `未找到目标仓库、分支或文件（404）。请核对用户名、仓库名和分支名。`;
  }
  if (res.status === 409) {
    return '云端文件版本已变更（409 冲突），正在重试或请刷新同步。';
  }
  if (res.status === 422) {
    return `参数校验失败（422）：${detail || '请确认目标分支已存在至少一次提交'}`;
  }
  return `GitHub API 请求失败（${res.status}）：${detail || '请检查网络连接'}`;
}

async function ghFetch(url, options) {
  let res;
  try {
    res = await fetch(url, {
      ...options,
      cache: 'no-store',
    });
  } catch {
    throw new Error('网络请求失败，请检查网络连接或是否能访问 api.github.com');
  }
  return res;
}

/* ---------- 核心业务方法 ---------- */

/**
 * 读取指定路径文件内容与 sha（文本文件）
 */
async function getFileMeta(config, path) {
  const branch = config.branch || DEFAULT_BRANCH;
  const url = `${API_BASE}/repos/${encodeURIComponent(config.owner)}/${encodeURIComponent(config.repo)}/contents/${encodeRepoPath(path)}?ref=${encodeURIComponent(branch)}`;
  const res = await ghFetch(url, {
    method: 'GET',
    headers: buildHeaders(config.token),
  });

  if (res.status === 404) {
    return null;
  }
  if (!res.ok) {
    throw new Error(await parseErrorMessage(res));
  }
  return await res.json();
}

/**
 * 写入或更新文件（contentBase64 为纯 Base64 字符串）
 */
async function putFile(config, path, contentBase64, message, sha = undefined) {
  const branch = config.branch || DEFAULT_BRANCH;
  const url = `${API_BASE}/repos/${encodeURIComponent(config.owner)}/${encodeURIComponent(config.repo)}/contents/${encodeRepoPath(path)}`;
  const payload = {
    message,
    content: contentBase64,
    branch,
  };
  if (sha) payload.sha = sha;

  const res = await ghFetch(url, {
    method: 'PUT',
    headers: {
      ...buildHeaders(config.token),
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(payload),
  });

  if (!res.ok) {
    const err = new Error(await parseErrorMessage(res));
    err.status = res.status;
    throw err;
  }
  return await res.json();
}

/**
 * 测试连接：
 * 1. 验证仓库及分支可访问
 * 2. 验证读取 data/items.json；若不存在则自动初始化为 []
 */
export async function testAndInitConnection(config) {
  const branch = config.branch || DEFAULT_BRANCH;

  // 先验证仓库存在且可访问
  const repoUrl = `${API_BASE}/repos/${encodeURIComponent(config.owner)}/${encodeURIComponent(config.repo)}`;
  const repoRes = await ghFetch(repoUrl, {
    method: 'GET',
    headers: buildHeaders(config.token),
  });
  if (!repoRes.ok) {
    throw new Error(await parseErrorMessage(repoRes));
  }
  const repoInfo = await repoRes.json();

  // 检查分支是否存在
  const branchUrl = `${API_BASE}/repos/${encodeURIComponent(config.owner)}/${encodeURIComponent(config.repo)}/branches/${encodeURIComponent(branch)}`;
  const branchRes = await ghFetch(branchUrl, {
    method: 'GET',
    headers: buildHeaders(config.token),
  });
  if (branchRes.status === 404) {
    throw new Error(`分支 "${branch}" 不存在（该仓库默认分支为 "${repoInfo.default_branch || 'main'}"，请确认分支名或先在仓库初始化一个 README）。`);
  }
  if (!branchRes.ok) {
    throw new Error(await parseErrorMessage(branchRes));
  }

  // 尝试读取 data/items.json
  const file = await getFileMeta(config, DATA_FILE_PATH);
  if (!file) {
    const initJson = '[]\n';
    const created = await putFile(
      config,
      DATA_FILE_PATH,
      utf8ToBase64(initJson),
      'chore(suishoushou): initialize data/items.json'
    );
    return {
      ok: true,
      initialized: true,
      isPrivate: Boolean(repoInfo.private),
      items: [],
      sha: created.content?.sha || null,
    };
  }

  const items = await decodeItemsFile(config, file);
  return {
    ok: true,
    initialized: false,
    isPrivate: Boolean(repoInfo.private),
    items,
    sha: file.sha,
  };
}

/**
 * 拉取全部物品列表（若 data/items.json 不存在则自动初始化为 []）
 */
export async function fetchItems(config) {
  const file = await getFileMeta(config, DATA_FILE_PATH);
  if (!file) {
    const created = await putFile(
      config,
      DATA_FILE_PATH,
      utf8ToBase64('[]\n'),
      'chore(suishoushou): initialize data/items.json'
    );
    return { items: [], sha: created.content?.sha || null };
  }
  const items = await decodeItemsFile(config, file);
  return { items, sha: file.sha };
}

async function decodeItemsFile(config, fileMeta) {
  let rawText = '';
  if (fileMeta.content) {
    rawText = base64ToUtf8(fileMeta.content);
  } else if (fileMeta.sha) {
    // 大于 1MB 时通过 Git Blob API 读取
    const blobUrl = `${API_BASE}/repos/${encodeURIComponent(config.owner)}/${encodeURIComponent(config.repo)}/git/blobs/${encodeURIComponent(fileMeta.sha)}`;
    const res = await ghFetch(blobUrl, {
      method: 'GET',
      headers: buildHeaders(config.token),
    });
    if (!res.ok) {
      throw new Error(await parseErrorMessage(res));
    }
    const blobData = await res.json();
    rawText = base64ToUtf8(blobData.content || '');
  }

  const trimmed = rawText.trim();
  if (!trimmed) return [];

  let parsed;
  try {
    parsed = JSON.parse(trimmed);
  } catch {
    throw new Error('data/items.json 格式损坏，无法解析为 JSON，请先在仓库中检查该文件。');
  }
  if (!Array.isArray(parsed)) {
    throw new Error('data/items.json 根节点应为数组 []。');
  }
  return parsed.map(normalizeItem).filter(Boolean);
}

/**
 * 冲突安全的读取-修改-写回 data/items.json
 * @param {object} config
 * @param {(currentItems: Array) => Array} mutator
 * @param {string} commitMessage
 */
export async function mutateItemsJson(config, mutator, commitMessage, maxRetries = 2) {
  let attempt = 0;
  while (attempt <= maxRetries) {
    const { items: latestItems, sha } = await fetchItems(config);
    const nextItems = mutator([...latestItems]);
    const serialized = `${JSON.stringify(nextItems, null, 2)}\n`;

    try {
      const result = await putFile(
        config,
        DATA_FILE_PATH,
        utf8ToBase64(serialized),
        commitMessage,
        sha || undefined
      );
      return {
        items: nextItems,
        sha: result.content?.sha || null,
      };
    } catch (err) {
      if (err.status === 409 && attempt < maxRetries) {
        attempt += 1;
        continue;
      }
      throw err;
    }
  }
}

/**
 * 上传或替换图片文件到仓库 data/images/
 */
export async function uploadImage(config, imagePath, base64Content, commitMessage, allowReplace = false) {
  let sha;
  if (allowReplace) {
    const existing = await getFileMeta(config, imagePath);
    sha = existing?.sha;
  }
  return await putFile(config, imagePath, base64Content, commitMessage, sha);
}

/**
 * 删除仓库中的图片文件（若已不存在则忽略）
 */
export async function deleteImage(config, imagePath, commitMessage) {
  if (!imagePath) return;
  const existing = await getFileMeta(config, imagePath);
  if (!existing || !existing.sha) return;

  const branch = config.branch || DEFAULT_BRANCH;
  const url = `${API_BASE}/repos/${encodeURIComponent(config.owner)}/${encodeURIComponent(config.repo)}/contents/${encodeRepoPath(imagePath)}`;
  const res = await ghFetch(url, {
    method: 'DELETE',
    headers: {
      ...buildHeaders(config.token),
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      message: commitMessage,
      sha: existing.sha,
      branch,
    }),
  });
  if (!res.ok && res.status !== 404) {
    throw new Error(await parseErrorMessage(res));
  }
}

/**
 * 从私有仓库下载图片为 Blob
 * 优先使用 Raw Media Type 直出二进制；若返回 JSON 则自动降级解码 Base64
 */
export async function fetchPrivateImageBlob(config, imagePath) {
  if (!imagePath) return null;
  const branch = config.branch || DEFAULT_BRANCH;
  const url = `${API_BASE}/repos/${encodeURIComponent(config.owner)}/${encodeURIComponent(config.repo)}/contents/${encodeRepoPath(imagePath)}?ref=${encodeURIComponent(branch)}`;

  const res = await ghFetch(url, {
    method: 'GET',
    headers: buildHeaders(config.token, 'application/vnd.github.raw+json'),
  });

  if (res.status === 404) {
    return null;
  }
  if (!res.ok) {
    throw new Error(await parseErrorMessage(res));
  }

  const contentType = res.headers.get('content-type') || '';
  if (contentType.includes('application/json')) {
    const data = await res.json();
    if (data.content) {
      return base64ToBlob(data.content, 'image/jpeg');
    }
    if (data.sha) {
      const blobUrl = `${API_BASE}/repos/${encodeURIComponent(config.owner)}/${encodeURIComponent(config.repo)}/git/blobs/${encodeURIComponent(data.sha)}`;
      const blobRes = await ghFetch(blobUrl, {
        method: 'GET',
        headers: buildHeaders(config.token),
      });
      if (blobRes.ok) {
        const blobData = await blobRes.json();
        return base64ToBlob(blobData.content || '', 'image/jpeg');
      }
    }
    return null;
  }

  return await res.blob();
}
