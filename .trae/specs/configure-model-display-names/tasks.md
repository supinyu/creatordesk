# Tasks

- [x] Task 1: 后端新增模型展示名配置并下发
  - [x] SubTask 1.1: 在 `create-platform-backend/.env` 增加 `SEEDANCE_MODEL_LABEL=Seedance 2.5`、`SEEDREAM_MODEL_LABEL=Seedream 5.5`，并补注释说明「仅影响页面展示，改后重启后端生效」
  - [x] SubTask 1.2: 在 `create-platform-backend/server.py` 读取 `VIDEO_MODEL_LABEL` / `IMAGE_MODEL_LABEL`，缺省回退 `Seedance 2.5` / `Seedream 5.5`
  - [x] SubTask 1.3: `GET /api/config` 响应新增 `videoModelLabel`、`imageModelLabel`

- [x] Task 2: 前端配置层接入展示名
  - [x] SubTask 2.1: `lib/constants.ts` 新增 `DEFAULT_VIDEO_MODEL_LABEL`、`DEFAULT_IMAGE_MODEL_LABEL`，并把 `NAV_ITEMS` 中视频/图片的 `description` 改为功能名（视频生成 / 图片生成）
  - [x] SubTask 2.2: `lib/types.ts` 的 `ServerDefaults` 增加 `videoModelLabel?`、`imageModelLabel?`
  - [x] SubTask 2.3: `hooks/use-studio-config.tsx` 同步 `ServerDefaults`，并在 Context 中暴露 `videoModelLabel`、`imageModelLabel`（服务端值优先，否则用常量兜底）

- [x] Task 3: 创作页展示配置化模型名
  - [x] SubTask 3.1: `components/video/video-studio.tsx` 标题 Badge 与副标题文案改用 `videoModelLabel`
  - [x] SubTask 3.2: `components/image/image-studio.tsx` 标题 Badge 改用 `imageModelLabel`
  - [x] SubTask 3.3: `components/image/image-form.tsx` 结果区域模型 Badge 改用 `imageModelLabel`

- [x] Task 4: 其余位置改为通用功能名
  - [x] SubTask 4.1: `app/page.tsx` 顶部说明改为「视频生成 · 图片生成 · 语音合成 · 语音识别」，视频/图片入口卡片标题改为「视频创作」「图片创作」
  - [x] SubTask 4.2: `components/app-shell.tsx` 品牌副标题改为功能名说明
  - [x] SubTask 4.3: `app/layout.tsx` metadata 描述去除模型品牌名
  - [x] SubTask 4.4: `components/settings/settings-dialog.tsx` 分类提示改为「视频生成模型」「图像生成模型」
  - [x] SubTask 4.5: `components/video/preview-panel.tsx`、`components/library/library-card.tsx`、`components/layers/layer-studio.tsx` 的提示/占位文案改为功能名

- [x] Task 5: 验证
  - [x] SubTask 5.1: 启动后端，`GET /api/config` 返回两个新字段且默认值正确
  - [x] SubTask 5.2: 修改 `.env` 展示名并重启，页面 Badge 跟随变化
  - [x] SubTask 5.3: 前端构建/类型检查通过

# Task Dependencies
- Task 2 依赖 Task 1（需要接口字段）
- Task 3 依赖 Task 2（需要 Context 暴露展示名）
- Task 4 与 Task 3 可并行
- Task 5 依赖 Task 1~4
