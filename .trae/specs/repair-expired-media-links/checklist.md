# Checklist

- [x] `GET /api/files/index` 返回 `outputs/<kind>/` 下文件的 kind、path、name、size、mtime，按 mtime 倒序且上限 5000
- [x] `GET /api/files/media?path=` 能返回视频 / 图片，`Content-Type` 正确，`Range` 请求返回 206 与 `Content-Range`
- [x] 媒体接口拒绝 `..`、绝对路径、非白名单 kind、符号链接穿越（400），文件不存在返回 404
- [x] Next 代理转发 `Range` 并回传 `accept-ranges` / `content-range`，前端视频可拖动进度条
- [x] `saveToProject` 成功返回已保存的相对路径，失败返回 `null`，原有失败提示与浏览器下载回退不变
- [x] `safeMediaUrl` 接受 `/api/files/media?path=` 形式的本地媒体地址，仍拒绝 `javascript:` 等非法协议
- [x] 作品卡片「下载」成功后，记录 `url` 立即更新为本地媒体链接并持久化
- [x] 本地链接的记录不再显示「链接可能已过期」徽章，卡片可正常播放 / 预览
- [x] 「我的作品」出现「清理失效链接（N）」按钮，N 为远程链接且创建超过 24 小时的视频 / 图片数量
- [x] 已下载过的记录点清理后 `url` 变为本地媒体链接，记录未被删除，且不重复下载
- [x] 图片表单下载的文件名不含记录 id 时，能按「同类型 + 时间戳就近 + 不重复占用」匹配到本地文件
- [x] 未下载但远程可下载的记录会被下载到 `outputs/` 并回写本地链接
- [x] 远程下载失败且本机无文件的记录被删除，并计入「清理」数量
- [x] 清理结束 toast 汇总「改为本地 / 下载 / 清理 / 失败」数量，列表刷新
- [x] 没有可清理项时提示「没有可清理的失效链接」且不修改任何数据
- [x] 图层记录不参与自动修复，弹窗与信息条中有明确说明
- [x] 后端 `python -m compileall` 通过，前端 `pnpm lint` 通过
