# Tasks

- [x] Task 1: 新增豆包 3.0 后端包 `doubao_tts3_tool/`
  - [x] SubTask 1.1: 新建 `client.py`，定义常量：`DEFAULT_ENDPOINT="https://voice.cn-beijing.volces.com/api/v3/text-to-speech/{voice_id}/streaming"`、`DEFAULT_MODEL="doubao-seed-tts-3.0"`、`DEFAULT_SPEAKER="multi_female_tuanzi_v3_uranus_bigtts"`、`DEFAULT_LANGUAGE_CODE="zh-CN"`、`TEXT_LIMIT=2000`、`RATE_MIN=0.5`、`RATE_MAX=2.0`、`VOLUME_MIN=0`、`VOLUME_MAX=100`、`FALLBACK_VOICE_PRESETS`（通用/陪聊/有声阅读常用 3.0 音色）
  - [x] SubTask 1.2: `load_env()` 复用 2.0 的 `.env` 读取方式（只补充缺失环境变量），`resolve_config()` 读取 `DOUBAO_TTS3_API_KEY` / `DOUBAO_TTS3_ENDPOINT` / `DOUBAO_TTS3_MODEL` / `DOUBAO_TTS3_SPEAKER` / `DOUBAO_TTS3_LANGUAGE_CODE` / `DOUBAO_TTS3_VOICES`，解析 `音色ID|显示名` 逗号列表为 `VOICE_PRESETS`，为空或格式非法时回退 `FALLBACK_VOICE_PRESETS`，返回含 `has_key` 的 dict
  - [x] SubTask 1.3: `TtsError(message, status=502)` 与 `validate_request(payload)`：允许 `text` / `voice` / `rate` / `volume` / `model`，文本 1–2000、音色与模型匹配 `[A-Za-z0-9_.-]{1,64}`、语速 0.5–2.0、音量 0–100 整数，拒绝未知字段
  - [x] SubTask 1.4: `synthesize_speech(text, voice=None, rate=None, volume=None, model=None, api_key=None) -> bytes`：缺 Key 抛 503；URL 用 `quote(voice, safe="")` 填充 `{voice_id}`；Header 带 `X-Api-Key` / `X-Request-Id`（uuid4）/ `Content-Type`；请求体含 `text`、`model_id`、`language_code`、`output_format`（mp3 / 24000 / 64000）、`voice_settings`（`speed=rate`、`volume=clamp(volume/50, 0.5, 2.0)`）
  - [x] SubTask 1.5: 用 `httpx.stream` 逐行解析 JSONL：`event=="audio"` 解码 base64 拼接，`event=="final"` 且 `is_final` 或 `reason=="TTS_STREAM_FINAL_REASON_CLOSED"` 结束，`event=="error"` 抛 502（优先 `error.message`，否则 `error.code`），非 2xx 抛 502；空音频抛 502；不打印文本、音色、密钥
  - [x] SubTask 1.6: 新增 `__init__.py` 导出与 2.0 对齐的接口（`TtsError`、`resolve_config`、`validate_request`、`synthesize_speech`、`VOICE_PRESETS`、`TEXT_LIMIT`、`RATE_MIN/MAX`、`VOLUME_MIN/MAX`）
  - [x] SubTask 1.7: 新增 `tests/test_client.py`（标准库 unittest，patch `doubao_tts3_tool.client.httpx.stream`）：缺 Key、参数校验、成功聚合 audio 分片、`final` 结束、`error` 事件、`speed` / `volume` 映射、空音频、`DOUBAO_TTS3_VOICES` 解析与回退；不产生真实网络请求

- [x] Task 2: `.env` 配置项
  - [x] SubTask 2.1: 在 `create-platform-backend/.env` 追加 `DOUBAO_TTS3_API_KEY`、`DOUBAO_TTS3_ENDPOINT`、`DOUBAO_TTS3_MODEL`、`DOUBAO_TTS3_SPEAKER`、`DOUBAO_TTS3_LANGUAGE_CODE`、`DOUBAO_TTS3_VOICES`（中文注释 + 默认音色列表，不写入真实密钥），`TTS_PROVIDER` 注释补充 `doubao3` 可选值

- [x] Task 3: `server.py` 注册 3.0 服务商
  - [x] SubTask 3.1: `import doubao_tts3_tool`，`TTS_PROVIDERS` 增加 `"doubao3": {"label": "豆包语音合成 3.0", "module": doubao_tts3_tool}`；`resolve_tts_provider` 的错误文案改为包含 three 个可选值
  - [x] SubTask 3.2: `GET /api/config` 增加 `hasDoubao3Key` / `doubao3Model` / `doubao3Speaker`，原有字段不变
  - [x] SubTask 3.3: 确认 `GET /api/audio/config` 与 `POST /api/audio/speech` 对通用接口即可支持 `doubao3`（`config.get("voice") or config.get("speaker")`、`VOICE_PRESETS` 等），仅在必要时调整

- [x] Task 4: 前端类型 / 常量 / 存储 / 配置 hook
  - [x] SubTask 4.1: `lib/types.ts` 的 `TtsProvider` 增加 `"doubao3"`；`StudioConfig` 增加 `doubao3Key?` / `doubao3Model?` / `doubao3Speaker?`；`ServerDefaults` 增加 `hasDoubao3Key?` / `doubao3Model?` / `doubao3Speaker?`
  - [x] SubTask 4.2: `lib/constants.ts` 的 `TTS_PROVIDERS` 增加 `{ value: "doubao3", label: "豆包语音合成 3.0" }`；新增 `DEFAULT_DOUBAO3_TTS_MODEL`、`DEFAULT_DOUBAO3_SPEAKER`、`DOUBAO3_VOICES`（与 `.env` 默认列表一致）
  - [x] SubTask 4.3: `lib/storage.ts` 的 `optionalTtsProvider` 接受 `doubao3`，`loadConfig()` 归一化 `doubao3Key` / `doubao3Model` / `doubao3Speaker`
  - [x] SubTask 4.4: `hooks/use-studio-config.tsx`：`applyServerDefaults` 与 `saveConfig` / `clearConfig` 处理 3.0 字段；`hasTtsKey` 按 `ttsProvider === "doubao3"` 判断 `doubao3Key` 或 `serverDefaults.hasDoubao3Key`

- [x] Task 5: 设置弹窗「API 配置 → 语音合成」
  - [x] SubTask 5.1: `TtsForm` 增加 `doubao3Key` / `doubao3Model` / `doubao3Speaker`，初始化与 `categoryStatus` 覆盖 3.0
  - [x] SubTask 5.2: 服务商下拉增加 3.0；选中时展示「豆包 3.0 API Key / 模型（可选）/ 默认音色」，音色 datalist 使用 `DOUBAO3_VOICES`，文案提示 `.env` 的 `DOUBAO_TTS3_*`
  - [x] SubTask 5.3: `validateTts` 覆盖 3.0 Key（≤200 且不含换行），保存时把 3.0 字段合并进 `StudioConfig`，切换服务商不丢失其他组配置

- [x] Task 6: 语音合成页面 `components/audio/audio-studio.tsx`
  - [x] SubTask 6.1: `providerLabel` / `fallbackVoices` / `defaultVoiceFor` / `voiceLabel` 覆盖 `doubao3`（标签「豆包语音合成 3.0」，音色用 `DOUBAO3_VOICES`，默认 `DEFAULT_DOUBAO3_SPEAKER`）
  - [x] SubTask 6.2: 切换服务商时调用 `loadAudioConfig("doubao3")` 并重置音色，持久化 `ttsProvider`；生成时按服务商取 Key（`doubao3Key`）与模型（`doubao3Model`）
  - [x] SubTask 6.3: Badge、说明与未配置密钥 Alert 按服务商展示，3.0 提示 `DOUBAO_TTS3_API_KEY`

- [x] Task 7: 首页与文档
  - [x] SubTask 7.1: `app/page.tsx` 副标题保持「Qwen / 豆包 TTS」，第三张卡片描述体现支持 2.0 / 3.0
  - [x] SubTask 7.2: `README.md` 语音合成章节补充 3.0 的环境变量表、接口契约（路径参数 `voice_id`、JSONL 事件、参数映射）、服务商 `doubao3`、音色列表配置方式与错误码

- [x] Task 8: 验证
  - [x] SubTask 8.1: 后端单测：`cd create-platform-backend && ../.venv/bin/python -m unittest wen_tts_tool.tests.test_client doubao_tts_tool.tests.test_client doubao_tts3_tool.tests.test_client -v`
  - [x] SubTask 8.2: 导入与路由冒烟：`../.venv/bin/python -c "import server"`，`GET /api/audio/config?provider=doubao3` 返回 3.0 配置（无 Key 时 `hasKey=false`）
  - [x] SubTask 8.3: 前端 `cd create-platform-frontend && npm run lint` 与 `npx tsc --noEmit` 通过

# Task Dependencies

- Task 2、Task 4 可与 Task 1 并行（字段命名以本文件为准）
- Task 3 依赖 Task 1、Task 2
- Task 5、Task 6 依赖 Task 4
- Task 7 依赖 Task 1、Task 3
- Task 8 依赖 Task 1–7
