# Next.js 前端重构 Spec

## Why

现有创作工作台由单个 `index.html` + 三个原生 JS 文件 + 一份全局 CSS 组成，界面、状态与 DOM 操作高度耦合，样式难以复用和迭代。需要把它重构为 Next.js App Router 工程，落在 `create-platform-frontend/`，用 shadcn/ui 建立可维护的组件体系，并提供更专业的视觉与更顺畅的创作体验。

## What Changes

- 在 `create-platform-frontend` 内用 App Router + TypeScript + Tailwind v4 + shadcn/ui 重建全部界面，替换现有 `index.html` 作为主入口。
- 新增「入口选择页」：进入产品先选择「图片创作」或「视频创作」，并展示 API 配置状态与最近作品。
- 功能完整对齐旧版：视频创作（参考生视频/文生视频、素材上传与链接、虚拟人像资产、画幅/时长/画质/音频、任务轮询与恢复）、图片创作（图片生成、图层分离）、我的作品、API 配置（含 TOS 与连接测试）。
- 保留 `server.py` 作为后端：Next.js 新增 `/api/*` 代理 Route Handler，转发到本地 `127.0.0.1:8875`，不改动后端接口契约与安全校验。
- 全新「明亮专业风」设计系统：浅色底、白色卡片、克制的单强调色、清晰的信息层级与轻量动效；桌面与窄屏均可用。
- 沿用 `seedance.studio.*` 本地存储键与既有配置/作品数据结构，刷新后旧数据仍可读取。
- **BREAKING**：旧 `index.html` / `app.js` / `image_*.js` / `styles.css` 不再作为主界面维护（保留原文件，不删除、不回滚）。

## Impact

- 受影响规格：`add-seedream-studio`（界面实现被新前端取代，API 行为与限制保持一致）
- 受影响代码：
  - `create-platform-frontend/app/**`、`components/**`、`lib/**`、`hooks/**`
  - `create-platform-frontend/package.json`、`globals.css`、`next.config.ts`
  - 只读复用：`server.py`（代理目标，不修改）

## ADDED Requirements

### Requirement: 入口选择页

系统 SHALL 在 `/` 提供创作模式选择页，用户可在此进入图片创作或视频创作。

#### Scenario: 选择创作模式
- **WHEN** 用户打开站点根路径
- **THEN** 页面展示「图片创作（Seedream 5.5）」与「视频创作（Seedance 2.5）」两个可点击的大型模式卡片，附简要能力说明与进入入口
- **AND** 卡片具备键盘可达性（Tab 聚焦、Enter 进入）与 hover/focus 视觉反馈

#### Scenario: 未配置 API Key
- **WHEN** 浏览器与服务端均无可用 API Key
- **THEN** 入口页顶部展示「配置 API Key」状态与可点击入口，打开配置弹窗
- **AND** 已配置时展示「API 已配置」状态

#### Scenario: 查看最近作品
- **WHEN** 本地存在作品记录
- **THEN** 入口页展示最近 3–6 条作品缩略信息，可跳转到「我的作品」查看全部

### Requirement: 视频创作页

系统 SHALL 提供 `/video` 页面，完整实现 Seedance 2.5 视频创作参数与结果预览。

#### Scenario: 参考生视频
- **WHEN** 用户选择「参考生视频」，上传图片/音频/视频文件或添加 http(s)、`asset://` 链接，并填写提示词
- **THEN** 支持 30 张参考图、10 段音频（总时长 ≤30s）、10 段视频（总时长 ≤30s）的数量与时长校验，超限给出明确错误且不发起请求
- **AND** 本地图片/音频在请求前转为 Base64；本地视频先通过 `/api/uploads/video`（携带 TOS 配置）上传取得 URL，未配置 TOS 时打开配置弹窗并提示

#### Scenario: 虚拟人像资产
- **WHEN** 用户在「虚拟人像资产 ID」输入一个或多个 `asset-…` / `asset://asset-…`
- **THEN** 系统去重、按顺序追加为 `reference_image`，并显示「图片N」序号列表与移除操作
- **AND** 格式非法或与其他参考图合计超过 30 张时阻止提交并提示原因

#### Scenario: 文生视频
- **WHEN** 用户切换到「文生视频」
- **THEN** 不提交参考素材与人像资产，仅以提示词与生成设置提交

#### Scenario: 生成设置
- **WHEN** 用户选择画幅（16:9 / 9:16 / 1:1 / 4:3 / 自动）、时长（5/10/15/20/30/智能）、画质（480p/720p/1080p/4K）、是否生成音频
- **THEN** 请求体使用对应 `ratio`、`duration`、`resolution`（4K 为小写 `4k`）、`generate_audio`
- **AND** 选择 4K 时展示权限与编码提示

#### Scenario: 任务提交与轮询
- **WHEN** 用户点击「生成视频」，提示词与参考素材至少一项有效且已配置 Key
- **THEN** 提交 `POST /api/tasks` 并展示任务状态；每 10 秒查询 `GET /api/tasks/{id}`，30 分钟后暂停自动查询并允许手动重试查询
- **AND** 完成后可播放、打开/下载视频，并写入「我的作品」；网络错误不自动重新提交任务

#### Scenario: 恢复未完成任务
- **WHEN** 页面加载时本地存在未完成视频任务
- **THEN** 自动恢复该任务的展示与轮询

### Requirement: 图片生成

系统 SHALL 在 `/image` 的「图片生成」页签实现 Seedream 5.5 同步图片生成。

#### Scenario: 参考图与提交
- **WHEN** 用户添加 0–10 张参考图（本地 JPG/PNG/WebP 或 http(s) 链接）并填写必填提示词
- **THEN** 参考图按添加顺序编号，可移除、可预览；单图提交为字符串、多图提交为数组
- **AND** 本地图片与请求体超限时在提交前拦截，不发起计费请求

#### Scenario: 生成设置与透明背景
- **WHEN** 用户选择画幅（1:1、16:9、9:16、4:3、3:4、3:2、2:3、21:9）、分辨率（1K/1.5K/2K）、格式（PNG/JPEG）、背景（自动/不透明/透明）、水印
- **THEN** 按官方像素表换算 `size`；背景为「透明」时锁定 PNG 并提示
- **AND** 提交 `POST /api/images/generations`，期间按钮禁用并展示加载态

#### Scenario: 结果操作
- **WHEN** 图片生成成功
- **THEN** 展示图片、实际尺寸/格式/透明度等返回元信息，提供打开/下载、复用提示词、「送去图层分离」
- **AND** 提示结果链接 24 小时内有效

### Requirement: 图层分离

系统 SHALL 在 `/image?tab=layers` 实现图层拆分、画布还原与图层详情。

#### Scenario: 提交拆分
- **WHEN** 用户提供一张本地 PNG/JPEG 或 http(s) 图片，可选提示词，选择尺寸档位（auto/1K/1.5K/2K）、最大输出数（2–100，默认 30）、是否 OCR
- **THEN** 提交 `POST /api/images/generations` 且请求固定 `layer_decomposition=true`、PNG、URL 返回
- **AND** 总像素不在 512×512–6000×6000 范围时阻止提交并提示

#### Scenario: 画布还原
- **WHEN** 返回底图与图层数据
- **THEN** 以 `z_index=0` 为底图，其余图层按 `bounding_box` 与 `z_index` 定位叠加，支持原图/合成切换、透明棋盘格、图层显隐
- **AND** 缺少底图/坐标/URL 时降级展示可用图层并提示，不崩溃、不伪造坐标

#### Scenario: 图层详情与下载
- **WHEN** 用户点击单个图层
- **THEN** 展示放大预览、名称、描述、尺寸与位置；开启 OCR 且返回 `text_recognition` 时展示文字、逐行位置与近似字体样式
- **AND** 支持底图与各图层逐张下载

### Requirement: 我的作品

系统 SHALL 提供 `/library` 页面汇总视频、图片、图层三类作品。

#### Scenario: 筛选与查看
- **WHEN** 用户进入「我的作品」
- **THEN** 默认展示全部记录，可按「全部 / 视频 / 图片 / 图层」筛选，并显示各分类数量
- **AND** 视频记录可播放或查询进度；图片/图层记录可打开原图、复用参数、重新进入创作页

#### Scenario: 记录持久化
- **WHEN** 生成成功或任务状态更新
- **THEN** 仅保存 URL、提示词与参数，不保存 Base64、本地附件或 API Key，并给出链接过期提醒

### Requirement: API 配置

系统 SHALL 提供全局 API 配置弹窗。

#### Scenario: 配置与保存
- **WHEN** 用户填写 API Key、视频模型、图片模型、API 地址、可选 TOS（Bucket/Region/AK/SK）
- **THEN** 默认仅存 sessionStorage；勾选「记住」后存 localStorage；校验 API 地址为合法 http(s) 完整地址
- **AND** 保存后顶栏与入口页状态同步更新

#### Scenario: 读取服务端默认值
- **WHEN** 页面加载且后端可用
- **THEN** 调用 `GET /api/config` 获取 `hasKey`、`baseUrl`、`videoModel`、`imageModel` 作为默认值，不覆盖用户已自定义的配置

#### Scenario: 测试连接与清除
- **WHEN** 用户点击「测试连接」
- **THEN** 请求 `GET /api/connection`，成功提示「API 连接成功」并注明不代表模型已开通
- **WHEN** 用户点击「清除配置」
- **THEN** 清除 Key、模型与 TOS 配置并恢复服务端默认值

### Requirement: 后端代理

系统 SHALL 通过 Next.js Route Handler 将 `/api/*` 代理到 Python 后端，保证前端不直接持有密钥转发逻辑。

#### Scenario: 通用转发
- **WHEN** 前端请求 `/api/config`、`/api/connection`、`/api/tasks`、`/api/tasks/{id}`、`/api/images/generations`
- **THEN** 代理转发到 `${SEEDANCE_BACKEND_URL:-http://127.0.0.1:8875}` 的同名路径，保留方法、JSON 请求体与响应状态码/JSON 结构
- **AND** 自动补充 `X-Seedance-Client: studio`，透传 `authorization`、`x-seedance-server-key`、`x-ark-base`、`content-type`

#### Scenario: 大文件视频上传
- **WHEN** 前端请求 `/api/uploads/video`
- **THEN** 代理以流式方式转发请求体（不整体缓冲到内存），透传 `X-TOS-Config` 与 `content-type`，支持最大 200 MB

#### Scenario: 后端不可用
- **WHEN** 代理无法连接 Python 服务
- **THEN** 返回 `502` 与统一 `{ error: { message } }` 结构，前端以中文提示「请确认本地服务已启动」

### Requirement: 设计系统与响应式

系统 SHALL 建立明亮专业风设计系统，并保证桌面与窄屏可用。

#### Scenario: 视觉一致性
- **WHEN** 浏览任意页面
- **THEN** 使用统一的颜色 token、圆角、间距、字体层级与阴影；页面为浅色背景 + 白色卡片 + 克制的强调色，动效轻量且尊重 `prefers-reduced-motion`

#### Scenario: 响应式布局
- **WHEN** 视口宽度小于 1024px
- **THEN** 创作页由双栏降为单栏堆叠，侧边栏收起为可打开的抽屉/底部导航，所有操作仍可完成

#### Scenario: 可访问性
- **WHEN** 使用键盘或读屏
- **THEN** 交互元素有可访问名称与焦点样式，弹窗/tabs 遵循 shadcn/ui（Radix）语义，表单错误以 `role="alert"` 呈现

### Requirement: 本地持久化与兼容

系统 SHALL 沿用既有存储键与数据结构，保证升级后旧数据可读取。

#### Scenario: 读取旧数据
- **WHEN** 浏览器中已存在 `seedance.studio.config`、`seedance.studio.jobs`、`seedance.studio.imageRecords`、`seedance.studio.draft` 等键
- **THEN** 新前端按原语义读取并展示，缺失字段安全降级

#### Scenario: 草稿保存
- **WHEN** 用户编辑提示词
- **THEN** 草稿写入 `seedance.studio.draft`，刷新后恢复

### Requirement: 质量门禁

系统 SHALL 通过静态检查与可运行性验证。

#### Scenario: 构建与检查
- **WHEN** 执行 `npm run lint` 与 `npm run build`
- **THEN** 均无错误通过

#### Scenario: 代理联调
- **WHEN** 同时启动 Python 后端与 `npm run dev`
- **THEN** `/api/config` 经代理返回后端 JSON，页面状态显示正常；未启动后端时页面给出可理解的错误提示

## MODIFIED Requirements

### Requirement: 旧版静态页面
旧版 `index.html` 工作台不再是主要使用界面；新功能与新样式只在 Next.js 工程内迭代。旧文件保留用于对照，不删除。

## REMOVED Requirements

### Requirement: 静态服务器直接托管页面
**Reason**: 前端由 Next.js 提供，`server.py` 只承担本地 API 转发与 TOS 上传。
**Migration**: 使用 `npm run dev` 启动前端，配合 `python3 server.py` 启动后端；代理地址由 `SEEDANCE_BACKEND_URL` 配置。
