# Tasks

- [x] Task 1: 后端新增文件保存能力（下载落盘）
  - [x] SubTask 1.1: 新建 `create-platform-backend/file_store.py`：kind 白名单、文件名清洗、扩展名推导、路径穿越校验、原子写入、目录自动创建
  - [x] SubTask 1.2: 实现远程流式下载（httpx，512MB 上限、超时可配、失败清理临时文件）
  - [x] SubTask 1.3: `server.py` 注册 `POST /api/files/save`（url 或 text）与 `POST /api/files/upload`（raw bytes），错误统一走 `ApiError`
  - [x] SubTask 1.4: 用 curl 验证视频 URL、SRT 文本、音频字节写入 `outputs/*`，以及非法 kind/url/filename 与超限场景

- [x] Task 2: 后端新增本地 JSON 键值存储
  - [x] SubTask 2.1: 新建 `create-platform-backend/studio_store.py`：白名单 key、读写删、原子替换、0600 权限、32MB 上限、并发锁，目录默认 `ROOT/data`
  - [x] SubTask 2.2: `server.py` 注册 `GET/PUT/DELETE /api/storage/{key}`
  - [x] SubTask 2.3: `.gitignore` 增加 `create-platform-backend/data/`
  - [x] SubTask 2.4: 用 curl 验证写入/读回/不存在 key/非法 key/超限

- [x] Task 3: 前端下载落盘
  - [x] SubTask 3.1: 新建 `lib/download.ts`：`saveToProject({ url|blob|text, kind, filename })`，blob 走 `/api/files/upload`，远程 URL 与文本走 `/api/files/save`，失败回退原生下载并 toast
  - [x] SubTask 3.2: 替换 `components/video/preview-panel.tsx`、`components/library/library-card.tsx`、`components/image/image-form.tsx` 的下载入口
  - [x] SubTask 3.3: 替换 `components/layers/layer-studio.tsx`、`components/layers/layer-detail.tsx` 的图层/底图下载
  - [x] SubTask 3.4: 替换 `components/audio/audio-studio.tsx`（blob 音频）与 `components/asr/asr-studio.tsx`（SRT 文本）下载入口

- [x] Task 4: 重写前端存储层为异步后端客户端
  - [x] SubTask 4.1: `lib/storage.ts` 改为异步，保留同名导出；内存缓存 + 写入串行化；失败返回安全默认值
  - [x] SubTask 4.2: `remember=false` 的配置与 TOS 仅存内存；`currentVideoStorageVersion/invalidateVideoStorage` 语义不变
  - [x] SubTask 4.3: 实现幂等迁移 `migrateLegacyStorage()`：上传遗留 `seedance.studio.*`，成功删除；后端已有数据不覆盖

- [x] Task 5: 更新调用方
  - [x] SubTask 5.1: `hooks/use-studio-config.tsx` 异步加载配置/TOS，保存与清空异步落盘，挂载时触发迁移
  - [x] SubTask 5.2: `components/library/use-library-data.ts`、`components/home/recent-works.tsx` 异步读取与回写
  - [x] SubTask 5.3: `components/image/image-studio.tsx`、`components/image/image-form.tsx` 异步读写图片记录与草稿
  - [x] SubTask 5.4: `components/video/video-studio.tsx` 异步读取草稿/任务列表并写回
  - [x] SubTask 5.5: `components/audio/audio-studio.tsx` 异步读写音频草稿（保留 400ms 防抖）
  - [x] SubTask 5.6: `components/settings/settings-dialog.tsx` 更新「记住 API Key」说明文案

- [x] Task 6: 回归验证
  - [x] SubTask 6.1: 前端 `npm run lint` 与 `npm run build` 通过
  - [x] SubTask 6.2: 手工验证：点下载后文件出现在 `outputs/*` 且 toast 路径正确；后端关闭时回退浏览器下载
  - [x] SubTask 6.3: 手工验证：保存配置 → 重启后端 → 配置仍在；清空浏览器存储后作品记录仍在

# Task Dependencies
- Task 3 依赖 Task 1
- Task 4 依赖 Task 2
- Task 5 依赖 Task 4
- Task 6 依赖 Task 3、Task 5
