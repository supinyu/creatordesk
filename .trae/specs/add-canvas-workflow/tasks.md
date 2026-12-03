# Tasks

- [ ] Task 1: 抽取共享生成函数（不改变现有页面行为）
  - [ ] SubTask 1.1: 新建 `lib/generation/video.ts`：`buildVideoContent`、`submitVideoTask`、`queryVideoTask`、`applyTaskResponse`，从 `video-studio.tsx` 迁出
  - [ ] SubTask 1.2: 新建 `lib/generation/image.ts`：`buildImageBody`、`generateImage`，从 `image-form.tsx` 迁出
  - [ ] SubTask 1.3: 新建 `lib/generation/media.ts`：`MediaRef` 的展示地址解析、送方舟地址解析（链接 / Base64 / TOS）、结果落盘 `persistResult`
  - [ ] SubTask 1.4: `video-studio.tsx`、`image-form.tsx` 改为调用共享函数，手动回归视频与图片生成、轮询、作品记录

- [ ] Task 2: 后端画布存储
  - [ ] SubTask 2.1: `studio_store.py` 支持 `canvasIndex` 与 `canvas.<id>`（id 正则校验，禁止路径穿越）
  - [ ] SubTask 2.2: 确认 `GET/PUT/DELETE /api/storage/{key}` 对新 key 生效
  - [ ] SubTask 2.3: 补充 `unittest`：合法/非法 id、读写删除、32MB 上限

- [ ] Task 3: 画布基础设施
  - [ ] SubTask 3.1: `pnpm add @xyflow/react@^13.0.3`，引入 `@xyflow/react/style.css`
  - [ ] SubTask 3.2: 新增 `/canvas` 与 `/canvas/[id]` 路由（Suspense 包裹），`NAV_ITEMS`、导航图标与首页入口卡片
  - [ ] SubTask 3.3: `AppShell` 对编辑器路由启用全屏 `<main>`
  - [ ] SubTask 3.4: `components/canvas/types.ts`、`node-registry.ts`（端口定义、默认参数、上限）
  - [ ] SubTask 3.5: `lib/storage.ts` 增加画布读写函数；编辑器节流自动保存与保存状态显示
  - [ ] SubTask 3.6: 画布列表页：新建、重命名、复制、删除确认

- [ ] Task 4: 编辑器与节点 UI
  - [ ] SubTask 4.1: `canvas-editor.tsx`：ReactFlow、Background、Controls、MiniMap、吸附网格、colorMode 跟随主题
  - [ ] SubTask 4.2: 节点面板拖入、双击空白处添加、从端口拖到空白处弹出菜单并自动连线
  - [ ] SubTask 4.3: `node-shell.tsx` 通用外框（标题、状态、运行按钮、类型化 Handle、结果区）
  - [ ] SubTask 4.4: 6 个节点组件：text、imageInput、mediaInput、seedream、seedance、tts
  - [ ] SubTask 4.5: 类型化连线组件与 `isValidConnection`（类型、上限、成环）
  - [ ] SubTask 4.6: 参考素材编号标签与入边排序

- [ ] Task 5: 执行引擎
  - [ ] SubTask 5.1: `engine/graph.ts`：拓扑排序、上游收集、输入汇总与 `inputSignature`（用于 stale 判断）
  - [ ] SubTask 5.2: `engine/executors/*`：seedream、seedance（含轮询与恢复）、tts
  - [ ] SubTask 5.3: `engine/runner.ts`：运行此节点 / 运行到此节点 / 停止，并发上限 2，4K 串行，失败向下游传递
  - [ ] SubTask 5.4: 运行确认弹窗（计费节点、模型、关键参数、4K 与 TOS 提示）
  - [ ] SubTask 5.5: 结果落盘、写入作品记录（`source: "canvas"`）

- [ ] Task 6: 收尾
  - [ ] SubTask 6.1: 刷新恢复与视频轮询恢复；24 小时后的结果复用测试
  - [ ] SubTask 6.2: `pnpm lint`、`pnpm build` 通过；后端单测通过
  - [ ] SubTask 6.3: README 增加「创作画布」章节

# Task Dependencies
- Task 3 depends on Task 2（存储）
- Task 4 depends on Task 3
- Task 5 depends on Task 1 和 Task 4
- Task 6 depends on Task 5
- Task 1 与 Task 2 可并行
