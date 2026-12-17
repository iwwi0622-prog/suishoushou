# 随手收 · 物品拍照归档与打包工具

移动端优先、极简设计的纯前端轻量级 Web 应用。无需后端服务器，直接将物品照片与结构化数据读写到你的 **GitHub 私有仓库**，可零构建直接部署到 GitHub Pages。

## 目录结构（模块化解耦，便于二次开发）

```text
suishoushou/
├── index.html               # 语义化单页壳 + 移动端安全区与 PWA 配置
├── manifest.json            # 支持 iOS/Android 添加到主屏幕
├── css/
│   ├── tokens.css           # 设计令牌（色板、字号、圆角、语义标签色）
│   ├── base.css             # 基础重置与无障碍焦点样式
│   └── components.css       # 顶部栏、照片网格、打包清单、底部抽屉样式
└── js/
    ├── config.js            # 枚举配置（分类/去向/状态）、ID 生成与数据 Schema
    ├── storage.js           # localStorage 配置、所在地记忆、本地试用存储
    ├── imageCache.js        # IndexedDB 私有仓库图片缓存（减少 API 请求）
    ├── imageProcessor.js    # 客户端 Canvas 图片缩放压缩（转轻量 JPG）
    ├── githubApi.js         # 纯前端 GitHub REST API 客户端（UTF-8 Base64、冲突重试、私有图直取）
    ├── store.js             # 轻量响应式状态与多维筛选/分组逻辑
    ├── app.js               # 主入口协调器
    └── ui/
        ├── toast.js         # 轻提示组件
        ├── pills.js         # 通用单选胶囊组件
        ├── settingsModal.js # GitHub 同步配置与测试连接弹窗
        ├── captureModal.js  # 快速拍照与批量录入底部抽屉
        ├── detailModal.js   # 物品详情、编辑、使用打卡与删除弹窗
        └── itemList.js      # 照片网格视图 / 按去向分组清单视图 + 懒加载
```

## 快速上手

### 1. 准备 GitHub 私有数据仓库
1. 在 GitHub 新建一个 **Private（私有）** 仓库（例如 `my-packing-data`）。
2. 勾选 **Add a README file**（确保默认分支 `main` 已有初始提交）。

### 2. 创建最小权限 Fine-grained PAT
1. 打开 GitHub → **Settings** → **Developer settings** → **Personal access tokens** → **Fine-grained tokens** → **Generate new token**。
2. **Repository access** 选择 **Only select repositories**，仅勾选你刚建的数据仓库。
3. **Permissions → Repository permissions** 中仅需将 **Contents** 设为 **Read and write**。
4. 生成并复制 Token（格式通常为 `github_pat_...`）。

### 3. 部署到 GitHub Pages（或本地预览）
- **部署到 GitHub Pages**：将本目录推送到一个 GitHub 仓库，在仓库 **Settings → Pages** 中选择对应分支的根目录即可访问。源码不包含任何 Token，页面仓库公开也完全安全。
- **本地预览**：由于采用原生 ES Modules，请通过任意本地静态服务器打开（不要直接双击 `file://`）：
  ```bash
  python -m http.server 8080
  # 或
  npx serve .
  ```
  然后在浏览器打开 `http://localhost:8080`。

### 4. 在应用内连接仓库
1. 打开应用后点击右上角 **设置图标**。
2. 填入 `GitHub 用户名 (owner)`、`私有数据仓库名 (repo)`、`分支 (默认 main)`、`Fine-grained PAT Token`。
3. 点击 **测试连接**：自动验证仓库与 `data/items.json`，若文件不存在将自动初始化为 `[]`。
4. 点击 **保存配置** 即可开始拍照归档。

## 数据结构（`data/items.json`）

```json
{
  "id": "20261217-a7k3m9",
  "imagePath": "data/images/20261217-a7k3m9.jpg",
  "category": "护肤品",
  "action": "托运",
  "location": "上海出租屋",
  "status": "在用/在读",
  "name": "",
  "note": "",
  "tags": [],
  "comboIds": [],
  "useCount": 0,
  "createdAt": "2026-12-17T13:42:17.000Z"
}
```

## 后续扩展指引
- **修改分类 / 去向 / 状态枚举**：直接编辑 `js/config.js` 中的 `CATEGORIES`、`ACTIONS`、`STATUSES`。
- **扩展穿搭组合（`comboIds`）或保质期字段**：在 `js/config.js` 的 `createItemRecord()` 与 `normalizeItem()` 中添加默认字段，现有未知字段默认会自动保留不会被覆盖。
- **调整压缩尺寸与画质**：修改 `js/config.js` 中的 `IMAGE_COMPRESS_OPTIONS`。
