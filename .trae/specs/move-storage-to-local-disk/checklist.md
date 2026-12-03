# Checklist

## 下载落盘
- [x] `POST /api/files/save` 能把远程视频/图片写入 `outputs/video`、`outputs/image`
- [x] `POST /api/files/save` 能把 SRT 文本写入 `outputs/subtitle`
- [x] `POST /api/files/upload` 能把 blob 音频字节写入 `outputs/audio`
- [x] 返回体包含相对路径与字节数，前端 toast 展示的相对路径与实际文件一致
- [x] 非法 kind、非 http(s) url、含 `..` 的 filename 均被拒绝且不落盘
- [x] 超过 512MB 或下载超时返回错误并清理临时文件
- [x] 7 处下载入口（视频、作品卡片图片/视频、图片结果、底图、图层、音频、SRT）全部改为落盘
- [x] 后端不可用时自动回退浏览器原生下载并有失败提示

## 记录本地化
- [x] 后端提供 `GET/PUT/DELETE /api/storage/{key}`，仅接受白名单 key
- [x] 数据实际写入 `create-platform-backend/data/<key>.json`，重启后端后可读回
- [x] 写入采用临时文件 + `os.replace` 原子替换，权限 0600
- [x] 不存在的 key 返回 `value: null`；非法 key 返回 400
- [x] `data/` 已加入 `.gitignore`
- [x] `lib/storage.ts` 读取函数返回 Promise，后端不可达时返回安全默认值
- [x] 业务数据不再写入 localStorage/sessionStorage（仅迁移代码读取遗留键）
- [x] 关闭「记住 API Key」后刷新页面，API Key 不被保留（仅内存 + 删除后端配置）
- [x] 遗留 `seedance.studio.*` 能迁移到后端并从浏览器删除；后端已有数据时不覆盖
- [x] 配置 Provider、作品库、最近作品、图片、视频、音频工作台均改为异步调用且无 TypeScript 报错
- [x] 设置面板文案不再提及 localStorage

## 构建与运行
- [x] 后端关闭时页面可正常渲染，无未处理 Promise 异常
- [x] `npm run lint` 通过
- [x] `npm run build` 通过
