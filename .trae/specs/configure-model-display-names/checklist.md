# Checklist

- [x] `.env` 中存在 `SEEDANCE_MODEL_LABEL`、`SEEDREAM_MODEL_LABEL`，并附有「仅影响页面展示，改后重启后端生效」注释
- [x] `server.py` 读取两个展示名配置，缺省回退 `Seedance 2.5` / `Seedream 5.5`
- [x] `GET /api/config` 响应包含 `videoModelLabel`、`imageModelLabel`，且既有字段未被破坏
- [x] `lib/constants.ts` 新增 `DEFAULT_VIDEO_MODEL_LABEL`、`DEFAULT_IMAGE_MODEL_LABEL`
- [x] `lib/types.ts` 的 `ServerDefaults` 包含 `videoModelLabel`、`imageModelLabel`
- [x] `use-studio-config` Context 暴露 `videoModelLabel`、`imageModelLabel`，服务端值优先、常量兜底
- [x] 视频创作页标题 Badge 与副标题文案显示配置的视频模型展示名
- [x] 图片创作页标题 Badge 与图片结果区 Badge 显示配置的图片模型展示名
- [x] 首页顶部说明、入口卡片标题、侧栏导航与品牌副标题使用功能名，无模型品牌名
- [x] `app/layout.tsx` metadata 描述不含模型品牌名
- [x] 设置弹窗分类提示为「视频生成模型」「图像生成模型」等通用描述
- [x] `preview-panel`、`library-card`、`layer-studio` 提示/占位文案改为功能名
- [x] 修改 `.env` 展示名并重启后端后，页面展示名随之更新
- [x] 后端未启动 / 接口无该字段时，前端仍能使用常量兜底正常渲染
- [x] 前端类型检查 / 构建通过
