# Tasks

- [x] Task 1: 后端本地文件索引与媒体读取接口
  - [x] SubTask 1.1: `file_store.py` 新增 `list_outputs()`：遍历 `KINDS` 对应目录，返回 `{kind, path, name, size, mtime}`，按 mtime 倒序、上限 5000 条
  - [x] SubTask 1.2: `file_store.py` 新增 `resolve_media(rel_path)`：只允许 `outputs/<kind>/<文件名>`，拒绝 `..`、绝对路径、反斜杠与控制字符，resolve 后必须仍在 `outputs/<kind>/` 内且为普通文件
  - [x] SubTask 1.3: `server.py` 新增 `GET /api/files/index` 与 `GET /api/files/media?path=`，媒体使用 `FileResponse`（自带 Range / Content-Type），非法路径 400、不存在 404

- [x] Task 2: Next 代理透传媒体相关请求头
  - [x] SubTask 2.1: `app/api/[...path]/route.ts` 的 `FORWARD_HEADERS` 增加 `range`、`if-range`
  - [x] SubTask 2.2: `RESPONSE_HEADERS` 增加 `accept-ranges`、`content-range`，保持 `no-store`

- [x] Task 3: 前端数据层支持本地媒体链接
  - [x] SubTask 3.1: `lib/download.ts` 的 `saveToProject` 返回已保存路径（`string | null`），失败仍返回 `null`；调用方按真值判断的写法保持有效
  - [x] SubTask 3.2: `lib/download.ts` 新增 `listLocalFiles()`、`mediaUrlFor(path)`、`isLocalMediaUrl(url)`、`findLocalFile(files, kind, id)`（按文件名包含记录 id 匹配，取 mtime 最新）、`findNearbyLocalFile(files, kind, created, claimed)`（文件名 13+ 位时间戳在创建后 180 秒内就近匹配且不重复占用）
  - [x] SubTask 3.3: `lib/validate.ts` 的 `safeMediaUrl` 接受 `/api/files/media?path=` 相对地址，并新增 `isRemoteMedia(url)` 供卡片判断徽章

- [x] Task 4: 下载成功后回写本地链接
  - [x] SubTask 4.1: `library-card.tsx` 的 `DownloadAction` 使用 `saveToProject` 返回的路径，成功后回调 `onSaved(path)`
  - [x] SubTask 4.2: `use-library-data.ts` 新增 `linkLocal(kind, id, path)`：更新 `jobs` / `imageRecords` 中对应记录的 `url` 并刷新列表
  - [x] SubTask 4.3: `VideoCard` / `ImageCard` 接入 `onSaved`，过期徽章改为仅在 `isRemoteMedia(url)` 时显示

- [x] Task 5: 「清理失效链接」按钮与一键修复逻辑
  - [x] SubTask 5.1: `use-library-data.ts` 将 `cleanupExpired` 改为 `repairBrokenLinks`：候选为「远程链接且创建超过 24 小时」的视频 / 图片
  - [x] SubTask 5.2: 逐条处理：本地索引命中（id 精确匹配，失败则按时间戳就近匹配且文件不重复占用）→ 写回本地链接；否则调用 `saveToProject` 下载 → 写回本地链接；均失败 → 删除记录；累计各类数量
  - [x] SubTask 5.3: 汇总写入 `jobs` / `imageRecords` 后刷新 `items`，toast 展示「改为本地 X / 下载 Y / 清理 Z / 失败 N」
  - [x] SubTask 5.4: `library-page.tsx` 按钮文案改为「清理失效链接（N）」，确认弹窗与顶部信息条更新为新逻辑说明（图层不参与）

- [x] Task 6: 验证
  - [x] SubTask 6.1: 后端 `python -m compileall` 通过；用 curl 验证索引、Range 206、非法路径 400
  - [x] SubTask 6.2: 前端 `pnpm lint` 通过
  - [x] SubTask 6.3: 手动验证：把某条已下载记录的 `created` 改早（或直接使用现有过期记录）→ 点「清理失效链接」→ 记录 URL 变为本地媒体链接，卡片可播放 / 预览且无过期徽章

# Task Dependencies
- Task 2 depends on Task 1
- Task 4 depends on Task 3
- Task 5 depends on Task 3（Task 4 与 Task 5 可并行）
- Task 6 depends on Task 1、Task 2、Task 3、Task 4、Task 5
