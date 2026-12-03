# 节点工作流画布 Spec

## Why
现有视频、图片、语音工作台彼此独立：用户想「先出一张角色图 → 再用这张图生成视频 → 配上旁白」，需要在多个页面之间手动下载、上传、复制提示词。参考即梦画布，新增一个基于 React Flow 的**节点工作流画布**：把提示词、素材、生成能力做成节点，用连线表示数据流向，在一个画面里串起完整创作链路，并能保存、复用整条链路。

## What Changes
- 新增「创作画布」入口（侧边栏 + 首页卡片），路由 `/canvas`（画布列表）与 `/canvas/[id]`（画布编辑器）。
- 引入 `@xyflow/react`（React Flow v13）实现无限画布：平移缩放、框选、小地图、对齐网格、节点增删与连线。
- 一期提供 6 类节点：文本、图片素材、Seedream 图片生成、Seedance 视频生成、语音合成、音视频素材（见「节点定义」）。
- 连线按数据类型（text / image / video / audio）校验并着色，类型不匹配或超过数量上限时拒绝连接。
- 执行引擎：单节点运行、「运行到此节点」（自动补跑缺结果的上游）、停止；运行前弹窗列出将产生费用的调用并需确认。
- 生成结果自动落盘到本机 `outputs/`，节点长期可预览，不受方舟 24 小时链接失效影响；同时写入「我的作品」。
- 画布（节点、连线、视口、结果引用）自动保存到本机后端；刷新页面可恢复，进行中的视频任务继续轮询。
- 把视频提交/轮询、图片生成请求从现有页面组件中抽成共享函数，画布与原页面共用；**原页面行为不变**。
- 后端仅扩展本地存储 key 白名单，不新增方舟转发接口。

## Impact
- Affected specs: 工作空间导航、作品记录、本地存储。
- Affected code:
  - 前端：`components/app-shell.tsx`（画布页全屏布局、导航图标）、`lib/constants.ts`（NAV_ITEMS）、`lib/storage.ts`（画布读写）、`components/video/video-studio.tsx` 与 `components/image/image-form.tsx`（改为调用抽出的共享函数）、`app/page.tsx`（首页入口卡片）、`package.json`。
  - 后端：`studio_store.py`（画布 key）、`server.py`（画布删除/列表，如需要）。
- New code: `app/(studio)/canvas/**`、`components/canvas/**`、`lib/generation/**`。
- 依赖：`@xyflow/react@^13.0.3`（MIT，peer `react >=18`，与 React 19.3 兼容）。

## Scope Boundary
一期**不包含**：撤销/重做、复制粘贴节点、节点分组/编组、画布模板市场、多人协作、云端存储、图层分离节点、语音识别节点、大模型提示词扩写节点、一键「运行全部」、批量多变体生成、导出工作流 JSON 分享。这些列入二期候选。

---

## 技术选型与关键约束

### React Flow v13 注意点
v13.0.0 于 2026-11-16 发布，较新。已核对 13.0.3 包内导出，以下 API 可用：`ReactFlow`、`ReactFlowProvider`、`useNodesState`、`useEdgesState`、`addEdge`、`useReactFlow`（含 `screenToFlowPosition`）、`useNodesData`、`useNodeConnections`、`useUpdateNodeInternals`、`getIncomers`、`getOutgoers`、`Handle`、`NodeResizer`、`NodeToolbar`、`Background`、`Controls`、`MiniMap`、`Panel`。与 v12 文档的差异：
- 样式引入路径为 `@xyflow/react/style.css`（`dist/style.css` 仍兼容）。
- 变更回调推荐 `setNodes((nds) => changes.applyTo(nds))`，`applyNodeChanges` 仍保留。
- `useHandleConnections` 已移除，统一使用 `useNodeConnections`。

若实现中遇到 v13 的阻塞问题，回退到 `@xyflow/react@12.12.1`，两者 API 基本一致。

### Next.js 16 集成
- 画布组件全部 `"use client"`；页面文件用 `<Suspense>` 包裹（项目开启了 `cacheComponents`），与 `image/page.tsx` 一致。
- `/canvas/[id]` 的 `params` 为 Promise，页面中只透传给客户端组件，客户端用 `useParams()` 读取。
- 编码前按 `AGENTS.md` 要求查阅 `node_modules/next/dist/docs/` 中动态路由与 `cacheComponents` 的说明。

### 布局
编辑器页面用 `fixed inset-x-0 top-14 bottom-0 lg:left-60` 铺满侧边栏右侧、顶栏下方的区域，保留侧边栏与顶栏；画布列表页仍用常规布局。

> 实现说明：最初计划在 `AppShell` 里按路径切换 `<main>` 样式，但 `/canvas/[id]` 是动态路由，在 `cacheComponents` 下 `usePathname()` 必须位于 `<Suspense>` 内才能预渲染。因此 `AppShell` 中读取路径的导航高亮与面包屑改为包在 `<Suspense>` 里，回退内容为不带高亮的导航；全屏布局改由编辑器页面自身的定位实现。

### 主题
项目当前未挂载 `ThemeProvider`，界面只有浅色主题；React Flow v13 的样式在 `.dark` 祖先下会自动切换暗色（v13 中原 `colorMode` 属性已改名为 `forceColorMode`，无需设置）。节点外观用现有 shadcn `Button`/`Badge` 与品牌色 token（`brand-image`、`brand-video`、`brand-audio`）。

---

## 数据模型

```ts
type PortType = "text" | "image" | "video" | "audio";

/** 节点产出的一份媒体，既能展示也能再送给方舟。 */
interface MediaRef {
  kind: Exclude<PortType, "text">;
  remoteUrl?: string;        // 方舟返回或用户填写的 http(s) 链接
  remoteExpiresAt?: number;  // 方舟结果链接到期时间（生成时间 + 24h）
  localPath?: string;        // outputs/<kind>/<file>，经 /api/files/media 访问，长期有效
  assetId?: string;          // asset://… 虚拟人像等
  name?: string;
  width?: number; height?: number; duration?: number;
}

type NodeOutput = { text: string } | { media: MediaRef };

type RunStatus = "idle" | "queued" | "running" | "succeeded" | "failed" | "stale";

interface CanvasNodeData {
  title?: string;
  params: Record<string, unknown>;     // 各节点自己的参数（提示词、画幅、时长…）
  status: RunStatus;
  error?: string;
  outputs: NodeOutput[];               // 历史结果，最新在前，最多 20 条
  selectedOutput: number;              // 当前作为下游输入的结果下标
  task?: { id: string; startedAt: number }; // 进行中的视频任务，刷新后恢复轮询
  inputSignature?: string;             // 最近一次成功运行时的输入摘要，用于判断 stale
}

interface CanvasDocument {
  id: string; name: string; version: 1;
  createdAt: number; updatedAt: number;
  nodes: Node<CanvasNodeData>[];       // React Flow 节点，type 为节点类型 id
  edges: Edge[];
  viewport: { x: number; y: number; zoom: number };
}

interface CanvasIndexItem { id: string; name: string; updatedAt: number; nodeCount: number; cover?: string }
```

**不保存** Base64、`File` 对象、API Key。本地上传的素材先通过 `/api/files/upload` 落盘，节点只存 `localPath`。

---

## 节点定义（一期）

| 节点 | 输入端口 | 输出 | 参数 | 计费 |
| --- | --- | --- | --- | --- |
| 文本 `text` | 无 | text | 多行文本 | 否 |
| 图片素材 `imageInput` | 无 | image | 本地上传 / 图片链接 / 从「我的作品」选择 | 否 |
| 音视频素材 `mediaInput` | 无 | video 或 audio | 本地上传 / 链接 / `asset://` ID | 否 |
| 图片生成 `seedream` | text ×N（拼接为提示词）、image ×0–10 | image | 自有提示词、画幅、1K/1.5K/2K、PNG/JPEG、背景、水印 | 是 |
| 视频生成 `seedance` | text ×N、image ×0–30、video ×0–10、audio ×0–10 | video | 自有提示词、画幅、时长、画质（含 4K）、生成音频 | 是 |
| 语音合成 `tts` | text ×1 | audio | 服务商、音色、语速、音量 | 是 |

规则：
- 提示词 = 上游文本（按连接顺序，用换行拼接）+ 节点自有提示词。
- 参考素材按连接顺序编号，节点内显示「图片1、图片2…」标签，可在节点内拖动调整顺序（即调整入边顺序），方便提示词按序号引用。
- 每类输入的上限与现有页面一致（复用 `VIDEO_LIMITS`、Seedream 10 张上限），在 `isValidConnection` 和运行前双重校验。
- 节点卡片内直接展示结果（图片缩略图、视频播放器、音频播放器），可切换历史结果、打开/下载、「送到对应工作台」。

---

## 媒体在节点间的传递（核心约束）

方舟服务器访问不到本机 `/api/files/media`，所以**展示**和**送给方舟**要分开处理：

| 场景 | 展示用 | 送给方舟用 |
| --- | --- | --- |
| 图片 | `localPath` 优先，否则 `remoteUrl` | `remoteUrl` 距到期 > 1 小时则直接用；否则读取本地文件转 Base64 Data URL（受现有 30MB/张、请求体 64MB 限制） |
| 音频 | 同上 | 读取本地文件转 Base64（与现有参考音频一致） |
| 视频 | 同上 | `remoteUrl` 有效则直接用；否则把本地文件经 `/api/uploads/video` 上传 TOS 取签名链接（**需已配置 TOS**，未配置时运行前提示） |
| `asset://` | 占位卡片 | 原样传入 |

生成成功后立即调用 `/api/files/save`（`kind` 为 image / video / audio）把方舟链接落盘，同时保留 `remoteUrl` 与到期时间，下游在 24 小时内可直接复用链接，省去 Base64 和 TOS 上传。

---

## 执行引擎

- **触发方式**：
  - 节点上的「运行」：只运行该节点，上游必须都已有结果；缺结果时提示并提供「运行到此节点」。
  - 「运行到此节点」：对该节点做反向遍历，找出缺结果或 `stale` 的上游生成节点，按拓扑序执行。
  - 「停止」：清空尚未开始的队列；已提交的视频任务在方舟侧无法取消，节点继续显示其状态。
- **确认弹窗**：运行前列出本次会调用的计费节点、模型和关键参数（4K、时长等），用户确认后才发起。不自动重跑、不自动重试，与现有页面原则一致。
- **调度**：拓扑排序 + 有环检测（连线时就拒绝成环）；同一次运行最多并发 2 个节点，4K 视频单独串行；下游等待全部上游成功后才开始。
- **失败**：节点标记 `failed` 并显示错误；依赖它的下游标记「上游失败」，不运行。
- **stale**：上游结果或本节点参数变化后，已成功的节点显示「输入已变更」，不自动重跑。
- **视频轮询**：复用现有 10 秒间隔、30 分钟上限；`task.id` 写入节点数据，刷新或重新打开画布时自动恢复轮询。
- **执行器**：每类生成节点一个执行函数 `execute(node, inputs, ctx) => Promise<NodeOutput>`，`ctx` 提供 config、TOS、AbortSignal 和进度回调。执行器调用 `lib/generation/` 中抽出的共享函数。

---

## 持久化

- 后端 `studio_store.py` 新增：
  - `canvasIndex`：画布列表（id、名称、更新时间、节点数、封面）。
  - `canvas.<id>`：单个画布文档，id 正则 `^[a-z0-9-]{8,40}$`，校验后才拼文件名，不允许路径穿越。
  - `DELETE` 删除画布文档。单个画布同样受 32MB 上限约束（只存 URL 与参数，正常远低于上限）。
- 前端 `lib/storage.ts` 增加 `listCanvases / loadCanvas / saveCanvas / deleteCanvas / updateCanvasIndex`，同一 key 的读写串行执行；普通编辑节流 800ms 自动保存。
- **关键变更立即保存**：视频任务提交（拿到任务 ID）和节点拿到结果时，等 React Flow store 反映变更后立即保存，避免刷新丢失任务 ID 导致「已计费但画布不再跟踪」。离开页面时用 `fetch keepalive` 保存未落盘的改动。
- 顶部保存状态显示「未保存 / 保存中 / 已保存 / 保存失败」。
- 生成结果同步写入 `jobs`（视频）与 `imageRecords`（图片），记录中增加 `source: "canvas"` 与 `canvasId`，「我的作品」可回跳到画布。

---

## 页面与交互

- **画布列表 `/canvas`**：新建、重命名、复制、删除（需二次确认）、按更新时间排序、封面取第一张结果图。
- **编辑器 `/canvas/[id]`**：
  - 顶部工具条：画布名、保存状态、运行到选中节点、停止、适应视图。
  - 添加节点：左侧节点面板拖入画布，或双击空白处 / 从输出端口拖到空白处弹出节点菜单（自动连线）。
  - 画布：`Background`（点阵）、`Controls`、`MiniMap`、吸附网格、`Delete` 键删除、框选多选。
  - 节点：标题、状态徽标、参数表单（复用现有 shadcn 组件）、结果预览、运行按钮；生成节点可用 `NodeResizer` 调整大小。
  - 连线：按类型着色，悬停显示删除按钮。
- 未配置 API Key 时，运行前弹出现有设置弹窗（`openSettings`）。

---

## ADDED Requirements

### Requirement: 画布入口与管理
系统 SHALL 在侧边栏和首页提供「创作画布」入口，支持新建、打开、重命名、复制和删除画布。删除前 SHALL 二次确认。

#### Scenario: 新建画布
- **WHEN** 用户在画布列表点击「新建画布」
- **THEN** 系统创建空画布并进入编辑器，自动带一个文本节点和一个图片生成节点作为示例

### Requirement: 类型化连线
系统 SHALL 只允许输出类型与输入端口类型一致的连线，并 SHALL 拒绝成环和超过端口上限的连线。

#### Scenario: 类型不匹配
- **WHEN** 用户把视频输出拖到图片生成节点的图片输入
- **THEN** 连线不被创建，并提示「图片生成只接受图片输入」

### Requirement: 节点运行与费用确认
系统 SHALL 在发起任何计费请求前展示确认弹窗，列出将运行的节点与关键参数；SHALL NOT 自动重试或自动重跑。

#### Scenario: 运行到此节点
- **WHEN** 视频节点的上游图片生成节点没有结果，用户点击视频节点的「运行到此节点」
- **THEN** 弹窗列出「图片生成 ×1、视频生成 ×1」，确认后先生成图片，成功后用该图片生成视频

#### Scenario: 上游失败
- **WHEN** 图片生成失败
- **THEN** 图片节点显示错误，下游视频节点标记「上游失败」，不提交视频任务

### Requirement: 结果长期可用
系统 SHALL 在生成成功后把结果落盘到本机，并在 24 小时后仍能在画布中预览；下游需要送给方舟时 SHALL 按「媒体传递」规则选择链接、Base64 或 TOS 上传。

#### Scenario: 隔天继续创作
- **WHEN** 用户次日打开画布，用前一天生成的图片作为视频参考
- **THEN** 图片正常显示，运行视频节点时图片以 Base64 提交，不因链接过期而失败

### Requirement: 画布保存与恢复
系统 SHALL 自动保存画布结构、参数、视口和结果引用，刷新后完整恢复；进行中的视频任务 SHALL 继续轮询。

### Requirement: 不影响现有工作台
抽取共享生成函数后，视频、图片、语音页面的请求体、校验、轮询和作品记录行为 SHALL 与改动前一致。

---

## 二期候选
撤销/重做、复制粘贴、节点分组、「运行全部」、一个节点批量出多张变体、图层分离节点、语音识别节点、提示词扩写（需新增大模型接口）、画布模板、导出/导入工作流 JSON、从「我的作品」拖入画布。

## 风险
| 风险 | 应对 |
| --- | --- |
| React Flow v13 刚发布，可能有未修复问题 | 锁定 `^13.0.3`，遇阻塞回退 12.12.1 |
| 抽取共享函数时改坏现有页面 | 先抽函数、页面改为调用后做回归，再开始写画布 |
| 本地视频作为参考需要 TOS | 运行前检查 TOS 配置，未配置时引导设置 |
| 并发生成触发方舟限流（4K 并发 1） | 引擎并发上限 2，4K 串行；限流错误原样展示，不自动重试 |
| 大画布性能 | React Flow 只重渲染变化节点；节点内视频默认不自动播放，只加载封面 |

---

## 实现记录（2026-12-03）

- React Flow 受控模式下 `updateNodeData` 是排队更新，store 要等 React 用新 `nodes` 重新渲染后才可见。执行引擎在上游成功后会等待 store 反映新结果，再启动下游节点，否则下游会读到旧数据（端到端测试中发现并修复）。
- 复制画布时不复制进行中的视频任务（任务只属于原画布）。
- 测试：后端 `tests/test_studio_store.py`（5 项）；前端端到端测试三组共 60 项：界面交互 23 项、执行引擎 26 项、补充场景 11 项（链接过期转 Base64、上游失败、语音合成、重命名 / 复制 / 删除、作品页回跳）。生成接口均用请求拦截模拟，未产生真实调用。未覆盖：视频重新上传 TOS、4K 串行、未配置 Key 的引导、素材节点本地上传。
