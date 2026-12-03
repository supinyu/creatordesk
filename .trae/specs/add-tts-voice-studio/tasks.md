# Tasks

- [x] Task 1: 新建语音合成后端包 `tts_tool/`，封装 DashScope Qwen TTS 调用。
  - [x] SubTask 1.1: `tts_tool/client.py` 实现配置解析（`DASHSCOPE_API_KEY`、`DASHSCOPE_WS_URL`、`TTS_MODEL`、`TTS_VOICE`，读取项目根 `.env` 但不覆盖已有环境变量）、请求校验（文本 1–2000 字符、音色 `[a-zA-Z0-9_.-]{1,64}`、语速 0.5–2.0、音量 0–100 整数）与 `TtsError`（含 503/502 状态语义）。
  - [x] SubTask 1.2: `synthesize_speech(text, voice, rate, volume) -> bytes`：懒加载 `dashscope`（未安装时抛 `TtsError` 提示安装依赖，不让 `server.py` 导入失败），设置 `dashscope.api_key` 与 `dashscope.base_websocket_api_url`，用 `SpeechSynthesizer` 合成并返回 MP3 字节；不打印文本与密钥。
  - [x] SubTask 1.3: `tts_tool/__init__.py` 导出 `synthesize_speech`、`TtsError`、`resolve_config`、`VOICE_PRESETS`；新增 `tts_tool/tests/test_client.py`（标准库 unittest，用 `sys.modules` 注入假 `dashscope`，覆盖缺 Key、缺 SDK、参数校验、成功返回字节）。
- [x] Task 2: 配置与依赖：`.env` 增加 `DASHSCOPE_API_KEY`、`DASHSCOPE_WS_URL`、`TTS_MODEL`、`TTS_VOICE` 四项（含中文注释与示例值），`requirements.txt` 增加 `dashscope>=1.20,<2`，并在 `.venv` 安装。
- [x] Task 3: `server.py` 新增路由：`GET /api/audio/config` 返回 `{hasKey, model, voice, voices, textLimit, rate, volume}`；`POST /api/audio/speech` 校验请求体后在 `run_in_threadpool` 中调用 `tts_tool.synthesize_speech`，以 `audio/mpeg` 返回 MP3，超时 120 秒返回 504，错误沿用 `ApiError` 统一结构。
- [x] Task 4: 前端基础层：`lib/constants.ts` 增加音频音色预设、文本/语速/音量限制、示例文案、`/audio` 导航项与 `audioDraft` 存储键；`lib/types.ts` 增加语音配置与合成记录类型；`lib/api-client.ts` 增加 `synthesizeSpeech()`（fetch blob，解析错误 JSON，180 秒超时）；`app/globals.css` 增加 `--brand-audio` / `--brand-audio-soft`。
- [x] Task 5: 首页与导航：`components/home/mode-card.tsx` 支持 `audio` 强调色；`app/page.tsx` 增加第三张「语音合成」卡片并调整网格；`components/app-shell.tsx` 增加 `/audio` 的图标与强调色。
- [x] Task 6: 新增 `app/(studio)/audio/page.tsx` 与 `components/audio/audio-studio.tsx`：文本输入（2000 字符上限、草稿恢复）、音色下拉+自定义、语速/音量滑块、生成按钮加载态、会话内音频播放与下载、失败 toast、离开页面释放 blob URL。
- [x] Task 7: 补充测试与文档：`test_api.py` 新增 `/api/audio/config` 与 `/api/audio/speech` 用例（mock `tts_tool.synthesize_speech`，覆盖成功、校验失败、未配置 Key 的 503），根 `README.md` 增加语音合成的环境变量、接口与使用说明；运行 `python3 test_api.py`、`cd tts_tool && python3 -m unittest discover -s tests`、前端 `npm run lint` 验证。

# Task Dependencies

- Task 3 依赖 Task 1、Task 2
- Task 5 依赖 Task 4
- Task 6 依赖 Task 4
- Task 7 依赖 Task 1、Task 3、Task 6
