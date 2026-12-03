# Tasks

- [x] Task 1: 后端新增 `wen_asr_tool` 客户端包（Qwen ASR + SRT 生成 + 单元测试）
  - [x] SubTask 1.1: 创建 `create-platform-backend/wen_asr_tool/__init__.py`，导出 `AsrError`、`load_env`、`resolve_config`、`transcribe_audio`、`build_srt`、`DEFAULT_BASE_URL`、`DEFAULT_MODEL`、`MODEL_PRESETS`、`MAX_AUDIO`、`ACCEPTED_TYPES`，风格对齐 `wen_tts_tool`
  - [x] SubTask 1.2: 在 `client.py` 实现 `AsrError(status, message)`、`load_env()`、`resolve_config()`；Key 优先级 `ASR_API_KEY` → `DASHSCOPE_API_KEY`，地址 `ASR_BASE_URL`（默认 workspace 地址），模型 `ASR_MODEL`（默认 `qwen-audio-3.1-asr-flash`）
  - [x] SubTask 1.3: 实现 MIME → `format` 映射（wav/mp3/m4a/aac/ogg/opus/flac/webm/mp4/mov），未知类型抛 `AsrError(415, ...)`
  - [x] SubTask 1.4: 实现 `transcribe_audio(audio, mime, model=None, api_key=None)`：Base64 Data URI、请求头 `X-DashScope-SSE: disable`、`parameters` 含 `format` 与 `speaker_diarization_enabled: true`；解析 `output.text`、`output.sentences[]`，降级到 `output.sentence`，再降级为单条 0 起点分段；`usage` 透传
  - [x] SubTask 1.5: 实现 `build_srt(segments)`：`HH:MM:SS,mmm` 时间格式、序号重排、零长度分段至少 1 ms、条目间空行、结尾换行
  - [x] SubTask 1.6: 新增 `wen_asr_tool/tests/test_client.py`（`unittest` + `unittest.mock` mock `httpx`）：请求体/请求头断言、`output.sentences` 解析、`output.sentence` 降级、空文本 502、上游错误 502、缺 Key 503、SRT 格式与序号
  - 验证：在 `create-platform-backend` 目录执行 `python -m unittest wen_asr_tool.tests.test_client`

- [x] Task 2: `server.py` 接入 ASR 服务与 `.env` 配置
  - [x] SubTask 2.1: `import wen_asr_tool`；新增 `ASR_PROVIDERS`（`qwen` 可用 / `doubao` 不可用）、`DEFAULT_ASR_PROVIDER`、`ASR_TIMEOUT = 180`
  - [x] SubTask 2.2: 新增 `resolve_asr_key(request)`（读取 `x-asr-key`，长度 ≤200、可见 ASCII，格式错误返回 400）与 `resolve_asr_provider(value)`（未知值返回 400）
  - [x] SubTask 2.3: `/api/config` 增加 `asrProvider`、`hasAsrKey`、`asrModel`
  - [x] SubTask 2.4: 实现 `GET /api/asr/config`：返回 `provider`、`providers[{id,label,available}]`、`hasKey`、`model`、`models`、`maxBytes`、`acceptedTypes`；请求不可用服务商返回 501
  - [x] SubTask 2.5: 实现 `POST /api/asr/transcribe`：从 query 读取 `provider` / `model`；校验 `content-length`（413）、`content-type` 白名单（415）；`request.stream()` 流式读入并做 60 秒超时（408）与字节数一致性校验（400）；`asyncio.wait_for(run_in_threadpool(module.transcribe_audio, ...), 180)`（504）；`AsrError` 映射；返回 JSON（含 `srt`，`NO_STORE_HEADERS`）
  - [x] SubTask 2.6: CORS `allow_headers` 增加 `x-asr-key`
  - [x] SubTask 2.7: `.env` 追加 `ASR_PROVIDER=qwen`、`ASR_BASE_URL=https://llm-498hyr6wqx4k9637.cn-beijing.maas.aliyuncs.com/api/v1`、`ASR_MODEL=qwen-audio-3.1-asr-flash`、可选 `ASR_API_KEY=`（留空回退 `DASHSCOPE_API_KEY`）
  - 验证：启动 `python server.py`，`curl http://127.0.0.1:8875/api/asr/config` 返回 qwen 配置

- [x] Task 3: 前端类型、常量与配置上下文
  - [x] SubTask 3.1: `lib/types.ts` 新增 `AsrProvider`、`AsrConfig`、`AsrSegment`、`AsrResult`；`StudioConfig` 增加 `asrProvider` / `asrKey` / `asrModel`，`ServerDefaults` 增加 `asrProvider` / `hasAsrKey` / `asrModel`
  - [x] SubTask 3.2: `lib/constants.ts` 新增 `DEFAULT_ASR_PROVIDER`、`DEFAULT_ASR_MODEL`、`ASR_PROVIDERS`（豆包 `available: false`）、`ASR_MAX_BYTES`、`ASR_ACCEPT`；`NAV_ITEMS` 在 `/audio` 之后插入 `/asr`
  - [x] SubTask 3.3: `hooks/use-studio-config.tsx` 合并服务端默认值、`saveConfig` / `clearConfig` 写入 ASR 字段、暴露 `hasAsrKey`（有浏览器 Key 或服务端 `hasAsrKey`）
  - [x] SubTask 3.4: `lib/storage.ts` 的 `loadConfig()` 补全 `asrProvider` / `asrKey` / `asrModel` 归一化，保证刷新后配置不丢失
  - 验证：`npx tsc --noEmit`

- [x] Task 4: 代理头与 `api-client` 能力
  - [x] SubTask 4.1: `app/api/[...path]/route.ts` 的 `FORWARD_HEADERS` 增加 `x-asr-key`
  - [x] SubTask 4.2: `lib/api-client.ts` 新增 `loadAsrConfig(provider?)`（8 秒超时）与 `transcribeAudio(file, { provider, model, asrKey, signal })`（180 秒超时、原始字节 body、`X-ASR-Key`、解析 JSON、中文错误）
  - 验证：`npx tsc --noEmit`

- [x] Task 5: 设置弹窗新增「语音识别」分类
  - [x] SubTask 5.1: `CategoryId` 增加 `"asr"`，`CATEGORIES` / `CATEGORY_ERRORS` / `FormErrors` / `ERROR_FOR_FIELD` 同步补全
  - [x] SubTask 5.2: `FormState` 增加 `asrProvider` / `asrKey` / `asrModel`，`initialForm` 读取默认值，`categoryStatus` 按 ASR Key/模型与服务端默认值判定状态
  - [x] SubTask 5.3: 新增 `validateAsr`（Key ≤200 且无换行；模型匹配 `[A-Za-z0-9_.-]{1,100}`），`handleSubmit` 写入三个字段
  - [x] SubTask 5.4: 渲染 ASR 分区：服务商下拉（豆包禁用并显示「即将支持」）、Qwen Key 密码框（`studio-asr-key`，含显示/隐藏）、模型输入（`studio-asr-model`）、服务端默认提示文案
  - 验证：打开设置 → 语音识别，保存后刷新仍生效

- [x] Task 6: 新增 `/asr` 页面与识别组件
  - [x] SubTask 6.1: 新建 `components/asr/asr-studio.tsx`：加载 `loadAsrConfig`、读取 `useStudioConfig` 的 ASR 配置
  - [x] SubTask 6.2: 音频选择区：点击/拖拽上传、`accept={ASR_ACCEPT}`、文件名与大小、`<audio controls>` 试听、清除重选、超限与格式错误提示（`role="alert"`）
  - [x] SubTask 6.3: 服务商与模型选择（豆包禁用「即将支持」）；未配置 Key 时提示并禁用「开始识别」
  - [x] SubTask 6.4: 识别与结果：加载态、`transcribeAudio` 调用、完整文本 + 复制、分段列表（时间轴 + 文本）、「下载 SRT」（`Blob` + `subtitle-<yyyyMMdd-HHmmss>.srt`）
  - [x] SubTask 6.5: 新建 `app/(studio)/asr/page.tsx` 与 `loading.tsx`（"正在载入语音识别…"）
  - 验证：`npm run dev` 打开 `/asr`，上传音频完成识别并下载 SRT

- [x] Task 7: 导航与首页入口
  - [x] SubTask 7.1: `components/app-shell.tsx` 的 `NAV_ICONS` / `NAV_ACCENTS` 增加 `/asr`（复用 `brand-audio` 配色）
  - [x] SubTask 7.2: `components/home/mode-card.tsx` 的 `Accent` 增加 `"asr"` 变体（样式复用 audio 色系）
  - [x] SubTask 7.3: `app/page.tsx` 新增语音识别模式卡片，网格改为 `md:grid-cols-2 lg:grid-cols-4`，顶部能力描述补充 ASR
  - 验证：首页卡片可点击，侧边导航高亮正确

- [x] Task 8: 更新 `README.md`
  - [x] SubTask 8.1: 新增「语音识别（ASR）」章节：入口、默认模型、SRT 输出、5 分钟/20 MB 限制、豆包未接入说明
  - [x] SubTask 8.2: 环境变量表补充 `ASR_PROVIDER` / `ASR_BASE_URL` / `ASR_MODEL` / `ASR_API_KEY`；接口清单补充 `/api/asr/config` 与 `/api/asr/transcribe`
  - 验证：文档与实现一致

- [x] Task 9: 端到端验证
  - [x] SubTask 9.1: 后端单测全部通过；前端 `npx tsc --noEmit` 与 `npm run lint` 无新增错误
  - [x] SubTask 9.2: 手测：首页 → `/asr` → 选音频 → 识别 → 下载 SRT，用播放器/文本编辑器确认时间轴正确
  - [x] SubTask 9.3: 手测异常：豆包返回 501、超 20 MB 返回 413、未知格式 415、无 Key 提示、上游错误提示
  - 验证：逐条对照 `checklist.md`

# Task Dependencies

- Task 2 依赖 Task 1
- Task 4 依赖 Task 3
- Task 5 依赖 Task 3
- Task 6 依赖 Task 3、Task 4
- Task 7 依赖 Task 3（`NAV_ITEMS`）
- Task 8 依赖 Task 1、Task 2、Task 6
- Task 9 依赖 Task 1–Task 8
- Task 1 与 Task 3 可并行；Task 2 与 Task 3/4/5 可并行
