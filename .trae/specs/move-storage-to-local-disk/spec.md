# 本地磁盘持久化与下载落盘 Spec

## Why
当前「下载」按钮走的是浏览器原生下载，文件进入系统下载目录而不是项目目录；配置、作品记录与草稿也都存在 localStorage/sessionStorage，清理浏览器数据即丢失。项目已自带本地 FastAPI 后端，复用它把文件和数据统一落到项目目录，是最小成本方案。

## What Changes

### A. 下载落盘
- 后端新增文件保存能力，统一落到 `create-platform-backend/outputs/`：
  - 远程文件（视频/图片/图层）：`POST /api/files/save`，请求 `{ kind, url, filename? }`，由后端流式下载并写盘
  - 浏览器 blob（音频）：`POST /api/files/upload?kind=audio&filename=...`，直接写入请求体字节
  - 文本（SRT）：`POST /api/files/save`，请求 `{ kind: "subtitle", text, filename? }`
- 目录按类型划分：`outputs/video`、`outputs/image`、`outputs/layers`、`outputs/audio`、`outputs/subtitle`。
- 文件名格式 `${yyyyMMdd-HHmmss}-${slug}.${ext}`，服务端清洗非法字符并做路径穿越校验。
- 前端新增 `lib/download.ts` 的 `saveToProject(...)`，替换 6 处下载入口；成功后 toast 显示保存的相对路径，失败时回退浏览器原生下载并提示原因。
- **BREAKING**：点击「下载」后文件不再出现在系统下载目录（后端不可用时除外）。

### B. 记录与配置本地化
- 后端新增 `GET/PUT/DELETE /api/storage/{key}`，JSON 原子写入 `create-platform-backend/data/`，仅接受白名单 key：`config`、`storage`、`jobs`、`imageRecords`、`draft`、`audioDraft`。
- 前端 `lib/storage.ts` 改为异步后端客户端，函数名保持不变；读取失败返回安全默认值。
- `remember=false` 的配置/TOS 仅保存在内存，不写后端、不写浏览器。
- 一次性迁移：把浏览器遗留的 `seedance.studio.*` 上传后端，成功后删除；后端已有数据则不覆盖。
- 更新 7 处调用方为异步读取 + 即发即忘写入。
- **BREAKING**：业务数据不再写入 localStorage/sessionStorage（迁移代码除外）。

## Impact
- Affected specs: `refactor-nextjs-studio`、`add-api-config-categories`
- Affected code:
  - 后端：`server.py`、新增 `file_store.py`、新增 `studio_store.py`
  - 前端存储：`lib/storage.ts`、新增 `lib/download.ts`
  - 调用方：`hooks/use-studio-config.tsx`、`components/library/use-library-data.ts`、`components/home/recent-works.tsx`、`components/image/image-studio.tsx`、`components/image/image-form.tsx`、`components/video/video-studio.tsx`、`components/audio/audio-studio.tsx`
  - 下载入口：`components/video/preview-panel.tsx`、`components/library/library-card.tsx`、`components/image/image-form.tsx`、`components/layers/layer-studio.tsx`、`components/layers/layer-detail.tsx`、`components/asr/asr-studio.tsx`、`components/audio/audio-studio.tsx`
  - 文案：`components/settings/settings-dialog.tsx`
  - `.gitignore`：新增 `create-platform-backend/data/`

## ADDED Requirements

### Requirement: 远程文件保存到项目目录
后端 SHALL 提供 `POST /api/files/save`，接收 `{ kind, url, filename? }` 或 `{ kind, text, filename? }`，把内容写入 `outputs/<kind>/` 并返回相对路径。

#### Scenario: 保存视频
- **WHEN** 前端提交 `{ "kind": "video", "url": "https://.../result.mp4" }`
- **THEN** 后端流式下载并写入 `outputs/video/20261118-153012-result.mp4`
- **AND** 返回 `{ "path": "outputs/video/20261118-153012-result.mp4", "size": <字节数> }`

#### Scenario: 保存 SRT 文本
- **WHEN** 前端提交 `{ "kind": "subtitle", "text": "1\n00:00:00,000 --> ...", "filename": "subtitle-xxx.srt" }`
- **THEN** 文本写入 `outputs/subtitle/subtitle-xxx.srt` 并返回相对路径

#### Scenario: 非法输入
- **WHEN** `url` 不是 http/https、`kind` 不在白名单、`filename` 含 `..` 或路径分隔符
- **THEN** 返回 400，且不产生任何文件
- **WHEN** 远程文件超过 512MB 或下载超时
- **THEN** 返回 413 / 504，并清理未完成的临时文件

### Requirement: blob 上传保存
后端 SHALL 提供 `POST /api/files/upload?kind=audio&filename=xxx.mp3`，将请求体原始字节写入 `outputs/audio/`，返回与 `/api/files/save` 相同的结构。

#### Scenario: 保存合成语音
- **WHEN** 前端把 `URL.createObjectURL(blob)` 对应的 blob 以原始字节 POST 到该接口
- **THEN** `outputs/audio/` 下生成可播放的 mp3 文件并返回相对路径

### Requirement: 下载入口统一落盘
前端所有下载按钮 SHALL 调用 `saveToProject`，后端不可用或保存失败时回退浏览器原生下载。

#### Scenario: 成功
- **WHEN** 用户点击「下载视频」
- **THEN** toast 提示「已保存到 outputs/video/xxx.mp4」，页面不触发浏览器下载

#### Scenario: 后端不可用
- **WHEN** 保存请求失败
- **THEN** 回退为原生 `<a download>` 行为，并 toast 提示失败原因

### Requirement: 本地键值存储接口
后端 SHALL 提供 `GET/PUT/DELETE /api/storage/{key}`，仅接受白名单 key，JSON 原子写入 `data/<key>.json`（临时文件 + `os.replace`，权限 0600，单条上限 32MB，并发加锁）。

#### Scenario: 保存并读回
- **WHEN** `PUT /api/storage/jobs` 携带 `{ "value": [...] }`
- **THEN** 返回 `{ "key": "jobs", "updatedAt": <毫秒时间戳> }`，随后 `GET` 返回同样内容

#### Scenario: 不存在的 key
- **WHEN** `GET /api/storage/draft` 且文件不存在
- **THEN** 返回 200 与 `{ "key": "draft", "value": null, "updatedAt": null }`

#### Scenario: 拒绝非法 key
- **WHEN** 请求 `PUT /api/storage/../server`
- **THEN** 返回 400，不产生任何文件

### Requirement: 历史浏览器数据迁移
应用 SHALL 在启动时执行一次幂等迁移，把 localStorage 中遗留的 `seedance.studio.*` 上传后端并在成功后删除本地键。

#### Scenario: 首次升级
- **WHEN** 浏览器存在旧 `seedance.studio.jobs` 且后端无 `jobs.json`
- **THEN** 旧数据写入后端并从 localStorage 删除

#### Scenario: 后端已有数据
- **WHEN** 后端 `jobs.json` 已存在
- **THEN** 不覆盖后端数据，仅清理浏览器遗留键
