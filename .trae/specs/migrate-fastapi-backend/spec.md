# FastAPI 后端迁移 Spec

## Why

现有 `server.py` 基于 `ThreadingHTTPServer`，只监听 `127.0.0.1` 并强制校验 `Host` 与 `X-Seedance-Client`，只能本机单人使用，无法直接部署到服务器供多人访问。需要把后端迁移到 FastAPI（ASGI / 异步、可多进程、可反代），并同步调整前端代理的转发参数与错误提示，让同一套代码在本地开发与服务器多用户部署下都可用。

## What Changes

- 用 FastAPI + Uvicorn + httpx 重写 `server.py`，保持 `/api/*` 路径、请求字段与响应 JSON 结构完全不变（`GET /api/config`、`GET /api/connection`、`POST /api/tasks`、`GET /api/tasks/{id}`、`POST /api/images/generations`、`POST /api/uploads/video`）。
- 上游方舟调用改为异步 `httpx.AsyncClient`（应用级连接池、禁止跟随重定向、视频 80s / 图片 300s 超时），TOS 上传放到线程池执行，避免阻塞事件循环。
- **BREAKING**：移除仅本机可用的限制（`Host` 白名单、`Origin`/`X-Seedance-Client` 校验），改为可配置的部署配置：监听地址/端口可通过 CLI 与环境变量设置，可选 `STUDIO_ACCESS_TOKEN` 访问令牌、可选 `STUDIO_CORS_ORIGINS` 跨域白名单、可选 `STUDIO_ALLOW_SERVER_KEY` 关闭共享服务端 Key。
- 新增 `GET /api/health` 健康检查，供反代 / 容器探活使用。
- 统一错误结构仍为 `{"error": {"message": "..."}}`，包括 404、422 与未捕获异常；Key 与凭据继续脱敏，不写日志。
- 前端 Next.js 代理同步调整：移除 `X-Seedance-Client`，改为服务端注入 `X-Studio-Token`（来自 `STUDIO_ACCESS_TOKEN`），保留流式视频上传与 `SEEDANCE_BACKEND_URL`，更新"后端未启动"类错误文案。
- `requirements.txt` 增加 `fastapi`、`uvicorn`、`httpx`；README 更新本地启动与服务器部署说明（含反代超时/上传大小建议）。

## Impact

- 受影响规格：`refactor-nextjs-studio`（后端代理与启动方式被本规格取代，`/api/*` 契约不变）、`add-seedream-studio`（图片接口行为保持不变）
- 受影响代码：
  - `server.py`（重写为 FastAPI 应用，保留 `validate_task` / `validate_image_request` / `validate_base_url` 等校验逻辑与错误文案）
  - `video_upload.py`（不改逻辑，仅被线程池调用）
  - `requirements.txt`
  - `create-platform-frontend/app/api/[...path]/route.ts`
  - `create-platform-frontend/lib/api-client.ts`
  - `create-platform-frontend/package.json`（`backend` 脚本）
  - `README.md`、`create-platform-frontend/README.md`
  - 新增 `test_api.py`（FastAPI 路由与校验回归测试）

## ADDED Requirements

### Requirement: FastAPI 接口契约

系统 SHALL 用 FastAPI 提供与现有实现等价的 `/api/*` 接口，前端无需改动调用路径与请求体。

#### Scenario: 读取服务端配置
- **WHEN** 客户端请求 `GET /api/config`
- **THEN** 返回 `{"hasKey", "baseUrl", "videoModel", "imageModel"}`，字段名与语义保持不变
- **AND** `hasKey` 仅当服务端存在 `ARK_API_KEY` 且未通过 `STUDIO_ALLOW_SERVER_KEY=0` 关闭共享 Key 时为 `true`
- **AND** 响应头包含 `Cache-Control: no-store`

#### Scenario: 创建与查询视频任务
- **WHEN** 客户端以 `Authorization: Bearer <key>` 提交 `POST /api/tasks`
- **THEN** 后端按现有规则校验 `model`、`content`、`ratio`、`duration`、`resolution`、`generate_audio`，并转发到 `${X-Ark-Base}/contents/generations/tasks`，原样返回上游 JSON
- **WHEN** 客户端请求 `GET /api/tasks/{id}`
- **THEN** 仅当 `id` 匹配 `[a-zA-Z0-9_-]{1,160}` 时转发，否则返回 404 与统一错误结构
- **AND** 未携带 Key 且未声明使用服务端 Key 时返回 `401`

#### Scenario: 连接测试
- **WHEN** 客户端请求 `GET /api/connection`
- **THEN** 后端查询上游 `contents/generations/tasks?page_size=1`，成功时返回 `{"ok": true}`

#### Scenario: 图片生成与图层拆分
- **WHEN** 客户端提交 `POST /api/images/generations`
- **THEN** 沿用现有字段白名单、尺寸、格式、背景、水印与图层拆分校验，转发到 `/images/generations` 并以 300 秒超时同步返回
- **AND** 请求体超过 64 MB 返回 413，非 JSON 返回 415

#### Scenario: 视频上传
- **WHEN** 客户端 `POST /api/uploads/video`，携带 `Content-Type: video/mp4|video/quicktime` 与 `X-TOS-Config`
- **THEN** 后端以流式方式落盘临时文件（不整体读入内存），校验 200 MB 上限、容器格式与存储配置后上传 TOS，返回 `{"url", "expiresAt"}`
- **AND** 临时文件在处理结束（成功或失败）后删除，TOS 异常信息不包含凭据

#### Scenario: 统一错误结构
- **WHEN** 发生校验失败、上游 HTTP 错误、连接超时、404 或未捕获异常
- **THEN** 返回 `{"error": {"message": "中文提示"}}`，上游错误透传 `400–599` 状态码，其余为 502
- **AND** 错误信息中的 API Key 被替换为 `[已隐藏]`，服务端不记录请求体、提示词、素材链接或密钥

### Requirement: 多用户部署能力

系统 SHALL 支持部署到服务器并由多人同时访问，服务端保持无状态（不保存用户 Key、作品或任务）。

#### Scenario: 可配置监听地址
- **WHEN** 以 `python server.py --host 0.0.0.0 --port 8875` 或 `uvicorn server:app --host 0.0.0.0 --port 8875 --workers 4` 启动
- **THEN** 服务对外监听并可通过反向代理访问
- **AND** 未显式指定时默认仍为 `127.0.0.1:8875`，本地开发行为与旧版一致

#### Scenario: 访问令牌
- **WHEN** 设置 `STUDIO_ACCESS_TOKEN`
- **THEN** 除 `GET /api/health` 外的所有 `/api/*` 请求必须携带匹配的 `X-Studio-Token`（常量时间比较），否则返回 401
- **AND** 未设置该变量时不校验令牌

#### Scenario: 跨域
- **WHEN** 设置 `STUDIO_CORS_ORIGINS`（逗号分隔的完整 Origin）
- **THEN** 仅对这些来源允许跨域，并允许 `authorization`、`content-type`、`x-ark-base`、`x-seedance-server-key`、`x-studio-token`、`x-tos-config` 请求头
- **AND** 未设置时不添加 CORS 头，前端仍通过同源 Next.js 代理访问

#### Scenario: 并发请求
- **WHEN** 多个用户同时提交视频、查询任务或生成图片
- **THEN** 上游请求通过应用级 `httpx.AsyncClient` 连接池异步执行，TOS 上传运行在线程池，任一请求不阻塞其他请求
- **AND** 单请求超时不影响连接池中其他请求

#### Scenario: 健康检查
- **WHEN** 请求 `GET /api/health`
- **THEN** 不校验 Key 与访问令牌，直接返回 `{"ok": true}`

### Requirement: 前端接口适配

系统 SHALL 让 Next.js 代理与 FastAPI 后端在本地与部署环境下都能正常通信。

#### Scenario: 本地开发代理
- **WHEN** 前端请求 `/api/config`、`/api/connection`、`/api/tasks`、`/api/tasks/{id}`、`/api/images/generations`、`/api/uploads/video`
- **THEN** 代理转发到 `${SEEDANCE_BACKEND_URL:-http://127.0.0.1:8875}` 的同名路径，保留方法、请求体、状态码与 JSON 结构
- **AND** 自动注入 `X-Studio-Token`（仅当 Next.js 服务端存在 `STUDIO_ACCESS_TOKEN`），透传 `authorization`、`x-seedance-server-key`、`x-ark-base`、`x-tos-config`、`content-type`
- **AND** 不再发送 `X-Seedance-Client`

#### Scenario: 后端不可用提示
- **WHEN** 代理或浏览器客户端无法连接后端
- **THEN** 返回/展示统一中文提示，说明后端服务未启动及 `SEEDANCE_BACKEND_URL` 可配置，不再出现"请运行 python3 server.py"这类过时指引

## MODIFIED Requirements

### Requirement: 本机访问限制

旧版"仅接受本机访问"（`Host` 白名单 + `Origin` 同源校验 + `X-Seedance-Client`）被移除，改为默认仅监听本机回环地址 + 可选访问令牌 + 可选 CORS 白名单的访问控制模型。默认配置下仍只有本机可访问。

### Requirement: 启动方式

后端启动由 `ThreadingHTTPServer` 改为 Uvicorn；`python server.py` 仍可直接启动，并支持 `--host` / `--port` 参数与环境变量覆盖。

## REMOVED Requirements

### Requirement: 仅本机 HTTP 服务器

**Reason**: `ThreadingHTTPServer` 无法满足多进程、反代、并发与多用户部署需求。
**Migration**: 使用 `python server.py`（内部调用 Uvicorn）或 `uvicorn server:app`；部署时通过 `--host 0.0.0.0`、`STUDIO_ACCESS_TOKEN`、`STUDIO_CORS_ORIGINS` 配置访问控制。
