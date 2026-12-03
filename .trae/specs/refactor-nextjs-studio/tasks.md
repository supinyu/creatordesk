# Tasks

- [x] Task 1: 搭建工程基础设施与明亮专业风设计系统
  - [x] SubTask 1.1: 阅读 `node_modules/next/dist/docs/` 中与 App Router、Route Handlers、cacheComponents、Tailwind 集成相关的文档，确认 Next 16.4.6 写法与限制（不要凭记忆写旧版 API）
  - [x] SubTask 1.2: 初始化 shadcn/ui（components.json、`lib/utils.ts` 的 `cn`、CSS 变量与 Tailwind v4 `@theme inline`），安装 `class-variance-authority`、`clsx`、`tailwind-merge`、`lucide-react` 及所需 Radix 依赖；若 CLI 与 Next 16 不兼容，则按 shadcn 源码手动落地所需组件
  - [x] SubTask 1.3: 按需添加 shadcn 组件：button、card、input、textarea、select、tabs、dialog、switch、label、badge、tooltip、sonner(toast)、separator、scroll-area、skeleton、radio-group、checkbox、progress
  - [x] SubTask 1.4: 重写 `app/globals.css` 与 `app/layout.tsx`：定义颜色/圆角/间距/阴影/字体 token（浅色底、白色卡片、单强调色），设置中文 `lang`、metadata、字体与 `prefers-reduced-motion`
  - [x] SubTask 1.5: 实现应用外壳 `components/app-shell`：响应式侧边栏（桌面固定 / 窄屏抽屉）、顶栏（面包屑、本地服务状态、配置入口），风格遵循 Skill: frontend-skill

- [x] Task 2: 后端代理与前端数据层
  - [x] SubTask 2.1: 新增 `app/api/[...path]/route.ts` 代理 Route Handler：转发到 `${SEEDANCE_BACKEND_URL:-http://127.0.0.1:8875}`，保留方法/状态码/JSON 结构，自动补 `X-Seedance-Client`，透传 `authorization`、`x-seedance-server-key`、`x-ark-base`、`content-type`
  - [x] SubTask 2.2: 为 `/api/uploads/video` 实现流式转发（不缓冲 200 MB 内容），透传 `X-TOS-Config`；后端不可达时统一返回 `502 {"error":{"message":"…"}}`
  - [x] SubTask 2.3: 新建 `lib/types.ts`、`lib/constants.ts`（模型、画幅、时长、分辨率、图片像素表、限额常量）与 `lib/api-client.ts`（超时、AbortController、错误消息规范化、`X-Seedance-Server-Key` 逻辑）
  - [x] SubTask 2.4: 新建 `lib/storage.ts`，沿用 `seedance.studio.*` 键封装 config/jobs/imageRecords/draft/videoStorage 的读写与容错，兼容旧数据结构
  - [x] SubTask 2.5: 新建 `lib/validate.ts`：参考素材数量/大小/时长/像素校验、人像资产 ID 解析去重、图片参考校验、图层输入校验、Base64 与 TOS 上传辅助
  - [x] SubTask 2.6: 新建 `hooks/use-studio-config.ts`：读取服务端默认值、session/localStorage 配置持久化、连接状态派生

- [x] Task 3: 入口选择页
  - [x] SubTask 3.1: 实现 `/` 页面：品牌区、API 配置状态、两张大型模式卡片（图片创作 / 视频创作，含能力说明、键盘可达、hover/focus 动效），使用 Skill: frontend-skill 打磨视觉
  - [x] SubTask 3.2: 在入口页展示最近作品摘要（最多 6 条），可跳转 `/library`；无记录时展示引导空状态
  - [x] SubTask 3.3: 配置弹窗在入口页可打开，保存后状态即时刷新

- [x] Task 4: 视频创作页
  - [x] SubTask 4.1: 实现 `/video` 表单：参考生视频/文生视频切换、拖拽与点选上传、添加链接弹窗、素材列表（序号/类型/移除/上传状态）、数量与体积提示
  - [x] SubTask 4.2: 实现本地媒体预处理：图片/音频转 Base64、读取视频元数据（时长/尺寸/帧率）、TOS 视频上传（进度/结果复用/配置变更失效），超限在提交前拦截
  - [x] SubTask 4.3: 实现虚拟人像资产输入：多行解析、去重、序号与图片对应、单项移除、与参考图合计 30 张校验
  - [x] SubTask 4.4: 实现提示词区（3000 字计数、自动保存、示例填充）与生成设置（画幅、时长、画质、同步音频、4K 提示）
  - [x] SubTask 4.5: 实现任务提交、10 秒轮询、30 分钟暂停、失败/超时错误展示、手动重新查询、刷新后恢复未完成任务
  - [x] SubTask 4.6: 实现预览面板：空态、任务态（状态/任务 ID）、结果播放、4K HEVC 播放提示、打开/下载、结果元信息

- [x] Task 5: 图片生成页
  - [x] SubTask 5.1: 实现 `/image` 页面与「图片生成 / 图层分离」页签（URL 参数可定位页签），切换保留草稿与结果
  - [x] SubTask 5.2: 实现参考图区：0–10 张上传/链接添加、按序号展示、预览、移除、体积与数量校验
  - [x] SubTask 5.3: 实现提示词、画幅（8 种）、分辨率、输出格式、背景（透明锁定 PNG）、水印与像素表换算
  - [x] SubTask 5.4: 实现同步生成请求：加载态、防重复提交、失败/超时保留输入、结果图片与元信息展示
  - [x] SubTask 5.5: 实现结果操作：打开/下载、复用提示词、送去图层分离（自动切换页签并带入图片）、24 小时链接提醒

- [x] Task 6: 图层分离
  - [x] SubTask 6.1: 实现输入区：单张本地/链接/生成图带入、可选提示词、尺寸档位、最大输出数（2–100）、OCR 开关、像素范围校验
  - [x] SubTask 6.2: 实现请求与结果归一化：底图 + 图层（`z_index` 升序、`bounding_box`、名称、描述、OCR），缺失字段安全降级
  - [x] SubTask 6.3: 实现响应式画布：底图叠加、原图/合成切换、透明棋盘格、图层显隐、图片加载失败降级
  - [x] SubTask 6.4: 实现图层面板与详情：列表、单层预览、OCR 文字/位置/近似样式、底图与图层逐张下载
  - [x] SubTask 6.5: 将图层结果写入作品记录（类型 `layers`），支持历史查看与参数复用

- [x] Task 7: 我的作品与 API 配置
  - [x] SubTask 7.1: 实现 `/library`：全部/视频/图片/图层筛选与计数、卡片网格、视频播放/查询进度、图片与图层打开、复用提示词/参数、过期链接提醒
  - [x] SubTask 7.2: 实现 API 配置弹窗：API Key（显示/隐藏、记住）、视频模型、图片模型、API 地址校验、测试连接、清除配置
  - [x] SubTask 7.3: 在配置弹窗内实现 TOS 配置折叠区（Bucket/Region/AK/SK），保存后使已上传视频链接失效，未配置时视频上传引导

- [x] Task 8: 联调、验证与文档
  - [x] SubTask 8.1: 增加便捷脚本与代理环境说明（`package.json` 中 `backend` 脚本、`SEEDANCE_BACKEND_URL` 默认值），更新 `create-platform-frontend/README.md` 启动步骤
  - [x] SubTask 8.2: 执行 `npm run lint` 与 `npm run build`，修复全部类型与构建错误
  - [x] SubTask 8.3: 启动 `server.py` 与 `npm run dev`，验证 `/api/config` 代理、页面状态与错误提示；使用浏览器检查入口页、视频页、图片页、图层页、作品页在桌面与窄屏下的布局与关键交互

- [x] Task 9: 修复验收发现的两项缺口
  - [x] SubTask 9.1: 代理 `app/api/[...path]/route.ts` 补齐 PUT/PATCH/DELETE 方法导出，复用同一转发逻辑
  - [x] SubTask 9.2: 图片生成表单的错误提示补齐 `role="alert"`（`components/image/image-form.tsx` 中普通 `<p>` 错误文案），保持样式不变

# Task Dependencies
- Task 2 与 Task 3 依赖 Task 1，且两者可并行。
- Task 4、Task 5、Task 7 依赖 Task 2 与 Task 3，可并行；Task 5 与 Task 6 有页签耦合，Task 6 依赖 Task 5。
- Task 8 依赖 Task 4、Task 6、Task 7。
- 真实付费生成仅在用户提供有效凭证并明确同意后执行；验证优先使用后端代理与本机模拟。
