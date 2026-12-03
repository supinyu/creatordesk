# 模型展示名配置化 Spec

## Why
当前视频、图片模型的品牌名（Seedance 2.5 / Seedream 5.5）硬编码在前端多个组件与文案中。后续更换或新增视频模型时需要改代码，无法只改配置生效；同时导航、首页卡片、设置弹窗等位置混用品牌名与功能名，语义不统一。

## What Changes
- 后端 `.env` 新增视频 / 图片模型的**展示名**配置项，与现有模型 ID 配置并列；改完重启后端即生效。
- `GET /api/config` 新增返回 `videoModelLabel`、`imageModelLabel` 两个字段。
- 前端通过已有的 StudioConfig Provider 暴露这两个展示名，并在**视频创作页、图片创作页**展示；其余位置统一改为通用功能名（视频生成 / 图片生成 / 语音合成 / 语音识别）。
- 前端常量与类型补齐展示名默认值，保证后端缺省或离线时仍有兜底文案。
- 不涉及模型 ID 下发逻辑、不改动生成请求参数；不引入多模型下拉选择。

## Impact
- Affected specs: 无（新增能力）
- Affected code:
  - 后端：`create-platform-backend/.env`、`create-platform-backend/server.py`（`/api/config`）
  - 前端：`create-platform-frontend/lib/constants.ts`、`lib/types.ts`、`hooks/use-studio-config.tsx`
  - 前端页面/组件：`components/video/video-studio.tsx`、`components/image/image-studio.tsx`、`components/image/image-form.tsx`、`components/video/preview-panel.tsx`、`components/app-shell.tsx`、`app/page.tsx`、`app/layout.tsx`、`components/library/library-card.tsx`、`components/layers/layer-studio.tsx`、`components/settings/settings-dialog.tsx`

## ADDED Requirements

### Requirement: 模型展示名可配置
系统 SHALL 允许通过后端 `.env` 配置视频模型与图片模型的展示名，并在后端启动时读取，默认值分别为 `Seedance 2.5`、`Seedream 5.5`。

#### Scenario: 配置文件修改展示名
- **WHEN** 用户在 `create-platform-backend/.env` 中设置 `SEEDANCE_MODEL_LABEL=某视频模型` 并重启后端
- **THEN** `GET /api/config` 返回的 `videoModelLabel` 为该值；相关页面刷新后展示该名称

#### Scenario: 配置缺失时兜底
- **WHEN** `.env` 中未配置展示名变量（或留空）
- **THEN** 后端返回默认 `Seedance 2.5` / `Seedream 5.5`，前端不出现空白 Badge

### Requirement: 配置接口下发展示名
`GET /api/config` SHALL 在现有响应中增加 `videoModelLabel`、`imageModelLabel` 两个字符串字段，且不改变既有字段含义。

#### Scenario: 前端读取配置
- **WHEN** 前端启动调用 `GET /api/config`
- **THEN** 能拿到 `videoModelLabel` 与 `imageModelLabel`，并与已配置的模型 ID 一并参与前端展示

### Requirement: 创作页展示配置化模型名
视频创作页与图片创作页 SHALL 使用配置中的展示名渲染标题旁 Badge 及相关文案。

#### Scenario: 视频创作页
- **WHEN** 用户打开视频创作页
- **THEN** 标题旁 Badge 显示配置的视频模型展示名，副标题文案使用同一名称

#### Scenario: 图片创作页
- **WHEN** 用户打开图片创作页
- **THEN** 标题旁 Badge 与图片生成结果区域的模型 Badge 显示配置的图片模型展示名

## MODIFIED Requirements

### Requirement: 其余位置使用通用功能名
导航、首页入口卡片与顶部说明、侧栏品牌副标题、页面元数据、设置弹窗分类提示、任务处理提示、作品库与图层分离的占位文案 SHALL 使用通用功能名（如「视频生成」「图片生成」「语音合成」「语音识别」），不再硬编码模型品牌名。

#### Scenario: 首页与导航
- **WHEN** 用户查看首页顶部说明、入口卡片标题、侧栏导航或品牌副标题
- **THEN** 展示「视频生成 / 图片生成 / 语音合成 / 语音识别」等功能名，不出现具体模型品牌名

#### Scenario: 插件式提示文案
- **WHEN** 视频任务处理中、作品库出现无提示词的图片记录、或图层分离填入示例素材
- **THEN** 提示文案使用功能名（如「视频生成中」「图片生成」「生成图片」），不出现模型品牌名

## REMOVED Requirements

无。
