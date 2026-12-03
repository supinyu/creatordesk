# Tasks

- [x] Task 1: 搭建 FastAPI 应用骨架并保持接口契约
  - [x] SubTask 1.1: 在 `requirements.txt` 增加 `fastapi`、`uvicorn[standard]`、`httpx`（保留 `tos`、`urllib3` 约束）
  - [x] SubTask 1.2: 将 `server.py` 改为 FastAPI 应用：保留 `load_dotenv`、`validate_base_url`、`validate_task`、`validate_image_request` 等校验函数与中文错误文案；新增 `GET /api/health`、`GET /api/config`、`GET /api/connection`、`POST /api/tasks`、`GET /api/tasks/{id}`、`POST /api/images/generations`
  - [x] SubTask 1.3: 统一错误结构 `{"error": {"message": ...}}`（404、422、未捕获异常、上游 HTTP 错误），Key 脱敏，关闭请求体/提示词日志；响应带 `Cache-Control: no-store` 与 `X-Content-Type-Options: nosniff`
  - [x] SubTask 1.4: `python server.py` 通过 Uvicorn 启动，支持 `--host` / `--port`（默认 `127.0.0.1:8875`）与 `STUDIO_HOST` / `STUDIO_PORT` 覆盖

- [x] Task 2: 上游转发改为异步 httpx
  - [x] SubTask 2.1: 应用生命周期内创建/关闭 `httpx.AsyncClient`（连接池上限、`follow_redirects=False`、connect/read/write/pool 超时）
  - [x] SubTask 2.2: 视频任务与连接测试使用 80s 超时，图片生成使用 300s；`X-Ark-Base` 校验逻辑与 64 MB 请求体上限保持不变
  - [x] SubTask 2.3: 上游 HTTP 错误解析 `error.message` / `error.code` 并透传状态码，网络异常映射为 502 中文提示

- [x] Task 3: 视频上传接口流式化
  - [x] SubTask 3.1: `POST /api/uploads/video` 校验 `Content-Length` ≤200 MB 与 `video/mp4|video/quicktime`，用 `request.stream()` 写入临时文件
  - [x] SubTask 3.2: 解析并校验 `X-TOS-Config`，在线程池中执行 `validate_container` 与 `upload_video`，返回 `{"url", "expiresAt"}`；临时文件在 finally 中清理

- [x] Task 4: 部署配置与访问控制
  - [x] SubTask 4.1: 移除 `Host` 白名单与 `Origin` / `X-Seedance-Client` 校验
  - [x] SubTask 4.2: 实现可选 `STUDIO_ACCESS_TOKEN`（`X-Studio-Token`，常量时间比较，`/api/health` 豁免）
  - [x] SubTask 4.3: 可选 `STUDIO_CORS_ORIGINS` 白名单与允许请求头；未设置时不加 CORS 头
  - [x] SubTask 4.4: 可选 `STUDIO_ALLOW_SERVER_KEY`（默认开启），关闭后忽略 `X-Seedance-Server-Key` 且 `/api/config` 的 `hasKey` 为 `false`

- [x] Task 5: 前端代理与客户端适配
  - [x] SubTask 5.1: `app/api/[...path]/route.ts` 改为服务端注入 `X-Studio-Token`（来自 `STUDIO_ACCESS_TOKEN`），移除硬编码 `X-Seedance-Client`，保留流式请求体与 `SEEDANCE_BACKEND_URL`
  - [x] SubTask 5.2: 更新 `app/api/[...path]/route.ts` 与 `lib/api-client.ts` 中"请运行 python3 server.py"等过时错误文案
  - [x] SubTask 5.3: 更新 `create-platform-frontend/package.json` 的 `backend` 脚本（如 `.venv/bin/python ../server.py`），保证本地启动一致

- [x] Task 6: 回归测试与验证
  - [x] SubTask 6.1: 新增 `test_api.py`，用 `fastapi.testclient.TestClient` + 模拟上游覆盖：config/health、401 鉴权、非法任务体、任务创建与查询转发、图片字段白名单、访问令牌、上传 MIME/大小拒绝
  - [x] SubTask 6.2: 运行 `python -m pytest test_api.py`（或直接运行该脚本）全部通过
  - [x] SubTask 6.3: 启动后端 + `npm run lint` + `npm run build`，并用 `curl http://127.0.0.1:8875/api/config`、`/api/health` 联调代理

- [x] Task 7: 更新启动与部署文档
  - [x] SubTask 7.1: 更新根 `README.md`：新依赖安装、`python server.py` / `uvicorn server:app --workers` 启动、环境变量表、服务器部署（反代超时 ≥300s、`client_max_body_size` ≥210 MB、访问令牌、CORS、共享 Key 开关）
  - [x] SubTask 7.2: 更新 `create-platform-frontend/README.md` 的后端启动与排障说明

# Task Dependencies

- Task 2 依赖 Task 1
- Task 3 依赖 Task 1
- Task 4 依赖 Task 1
- Task 5 依赖 Task 4（环境变量名对齐）
- Task 6 依赖 Task 2、Task 3、Task 4
- Task 7 依赖 Task 5
- Task 2 与 Task 3、Task 4 之间可并行
