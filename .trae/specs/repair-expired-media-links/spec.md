# 失效链接一键修复（本地链接回写）Spec

## Why
「我的作品」里的图片 / 视频链接由服务商临时签发（约 24 小时过期）。用户此前点过「下载」把文件存进了 `create-platform-backend/outputs/`，但作品记录里的 `url` 仍是已过期的云链接，卡片因此显示「链接可能已过期」或加载失败。现有「清理过期记录」按钮会先下载再把记录整体删除，既不符合「文件已在本机」的现实，也会丢掉作品历史。

## What Changes
- 后端新增本地文件索引与媒体读取能力：
  - `GET /api/files/index` 列出 `outputs/<kind>/` 下的本地文件（`kind`、`path`、`name`、`size`、`mtime`）。
  - `GET /api/files/media?path=outputs/video/xxx.mp4` 以流式返回本地文件，支持 `Range`，用于页面内播放视频 / 预览图片。
  - 路径严格限制在 `outputs/<白名单 kind>/` 内，拒绝 `..`、绝对路径、符号链接穿越。
- Next 代理转发 `Range` 请求头并回传 `Accept-Ranges` / `Content-Range`，保证视频可拖动进度条。
- `lib/download.ts`：`saveToProject` 改为返回「已保存的相对路径」（失败返回 `null`）；新增本地文件列表、本地媒体 URL 构造、记录与本地文件匹配等工具函数。
- `lib/validate.ts`：`safeMediaUrl` 除 `http(s)` 外，接受本地媒体地址 `/api/files/media?path=...`。
- 「我的作品」按钮由「清理过期记录（N）」改为「清理失效链接（N）」，一键执行：
  1. 记录已能匹配到本机已下载文件 → 直接把记录 `url` 改写成本地媒体链接（不删除、不重新下载）。
  2. 本机没有文件但远程链接可下载 → 下载落盘后同样把 `url` 改写成本地链接。
  3. 远程下载失败且本机无文件 → 视为无法恢复的失效链接，删除该记录。
- 卡片「下载」成功后立即把该记录的 `url` 回写成本地链接，避免再次过期。
- **非目标**：图层（`kind: "layers"`）记录不参与本次修复（一条记录包含多个图层链接，文件名无法与记录稳定对应），保持现状并沿用原有提示；音频、字幕不受影响。

## Impact
- 受影响能力：`move-storage-to-local-disk`（下载落盘与本地存储）、`refactor-nextjs-studio`（作品库展示）
- 受影响代码：
  - 后端：[file_store.py](file:///Users/bytedance/Downloads/seedance2.5/create-platform-backend/file_store.py)、[server.py](file:///Users/bytedance/Downloads/seedance2.5/create-platform-backend/server.py)
  - 代理：[route.ts](file:///Users/bytedance/Downloads/seedance2.5/create-platform-frontend/app/api/%5B...path%5D/route.ts)
  - 前端数据层：[download.ts](file:///Users/bytedance/Downloads/seedance2.5/create-platform-frontend/lib/download.ts)、[validate.ts](file:///Users/bytedance/Downloads/seedance2.5/create-platform-frontend/lib/validate.ts)
  - 作品库：[use-library-data.ts](file:///Users/bytedance/Downloads/seedance2.5/create-platform-frontend/components/library/use-library-data.ts)、[library-card.tsx](file:///Users/bytedance/Downloads/seedance2.5/create-platform-frontend/components/library/library-card.tsx)、[library-page.tsx](file:///Users/bytedance/Downloads/seedance2.5/create-platform-frontend/components/library/library-page.tsx)

## ADDED Requirements

### Requirement: 本地文件索引接口
后端 SHALL 提供 `GET /api/files/index`，返回 `outputs/` 下各白名单 kind 目录内的文件列表。

#### Scenario: 正常返回
- **WHEN** 请求 `GET /api/files/index`
- **THEN** 返回 `{ "files": [{ "kind": "video", "path": "outputs/video/20261118-120637-video-cgt-xxx.mp4", "name": "...", "size": 12345, "mtime": 1763... }] }`
- **AND** 按 `mtime` 倒序排列，空目录返回空数组而不是报错

#### Scenario: 文件过多
- **WHEN** `outputs/` 下文件数量超过 5000
- **THEN** 最多返回 5000 条，避免响应体过大

### Requirement: 本地媒体读取接口
后端 SHALL 提供 `GET /api/files/media?path=<相对路径>`，以正确的 `Content-Type` 返回 `outputs/` 内的文件，并支持 HTTP `Range`（返回 206 与 `Content-Range`）。

#### Scenario: 播放视频并拖动进度条
- **WHEN** 浏览器请求 `GET /api/files/media?path=outputs/video/a.mp4` 且携带 `Range: bytes=1000-`
- **THEN** 返回 206、`Content-Range` 与对应字节区间，`Content-Type` 为 `video/mp4`

#### Scenario: 非法路径
- **WHEN** `path` 含 `..`、为绝对路径、不属于白名单 kind 目录、或指向 `outputs/` 之外（含符号链接穿越）
- **THEN** 返回 400，不读取任何文件
- **WHEN** 文件不存在
- **THEN** 返回 404

### Requirement: 下载即回写本地链接
作品卡片的「下载」操作完成后，前端 SHALL 把该记录的 `url` 更新为本地媒体链接，并持久化到 `jobs` / `imageRecords`。

#### Scenario: 下载视频后不再过期
- **WHEN** 用户在视频卡片点「下载」且后端保存成功（`outputs/video/2026...-video-cgt-xxx.mp4`）
- **THEN** 该记录的 `url` 变为 `/api/files/media?path=outputs%2Fvideo%2F2026...-video-cgt-xxx.mp4`
- **AND** 卡片直接使用该地址播放，不再显示「链接可能已过期」

#### Scenario: 保存失败
- **WHEN** 后端保存失败
- **THEN** 保持原记录不变，沿用现有的失败提示与浏览器下载回退

### Requirement: 一键清理失效链接
「我的作品」MUST 提供一个按钮，对「远程链接且创建超过 24 小时」的视频 / 图片记录执行修复与清理，并给出可核对的处理结果。

#### Scenario: 已下载过 → 改为本地链接
- **WHEN** 记录的 `id` 能在本地索引中匹配到对应文件（如 `video-cgt-xxx` 命中 `...-video-cgt-xxx.mp4`，`image-179...` 命中 `...-image-179....png`）
- **THEN** 记录 `url` 改写为本地媒体链接，记录本身保留，不重新下载
- **AND** 若文件名未包含记录 id（图片表单下载使用下载时刻命名，与记录创建时间相差数秒），按「同类型 + 文件名时间戳在创建时间之后 180 秒内 + 时间差最小 + 文件不重复占用」就近匹配

#### Scenario: 未下载但链接仍可用 → 下载后改为本地链接
- **WHEN** 本机无匹配文件，但远程链接下载成功
- **THEN** 文件写入 `outputs/<kind>/`，记录 `url` 改写为本地媒体链接，记录保留

#### Scenario: 无法恢复 → 清理
- **WHEN** 本机无匹配文件且远程下载失败
- **THEN** 删除该记录（提示中有明确说明）

#### Scenario: 处理结果反馈
- **WHEN** 一键处理结束
- **THEN** 提示「已改为本地链接 X 条、重新下载并改为本地 Y 条、清理失效 Z 条、失败 N 条」，并刷新列表
- **AND** 没有任何符合条件的记录时提示「没有可清理的失效链接」且不修改数据

## MODIFIED Requirements

### Requirement: 过期徽章与链接判断
前端 SHALL 仅在记录地址仍为远程 `http(s)` 链接时依据创建时间显示「链接可能已过期」徽章；本地媒体链接永远不显示过期徽章。

#### Scenario: 本地链接
- **WHEN** 记录 `url` 为 `/api/files/media?path=...`
- **THEN** 卡片正常展示媒体，不显示过期徽章

## REMOVED Requirements

### Requirement: 清理过期记录（下载后删除记录）
**Reason**: 已下载的文件不应再删除作品记录；删除仅在真正无法恢复时执行。
**Migration**: 原按钮入口改为「清理失效链接」，处理逻辑改为「先改写本地链接，其次重新下载，最后才删除」；无需迁移现存数据。
