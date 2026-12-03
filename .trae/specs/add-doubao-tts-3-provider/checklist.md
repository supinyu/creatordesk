# Checklist

- [x] 新增 `create-platform-backend/doubao_tts3_tool/`（`__init__.py` + `client.py` + `tests/test_client.py`），导出接口与 `doubao_tts_tool` 对齐
- [x] 3.0 请求符合契约：URL 为 `.../text-to-speech/{voice_id}/streaming` 且 `voice_id` 已 URL 编码，Header 含 `X-Api-Key` / `X-Request-Id` / `Content-Type`，请求体含 `text`、`model_id`、`language_code`、`output_format`、`voice_settings`
- [x] 3.0 响应解析正确：`audio` 事件 base64 分片被拼接，`final`（`is_final` 或 `TTS_STREAM_FINAL_REASON_CLOSED`）结束，`error` 事件返回 502 且带上游 message/code，非 2xx 返回 502，空音频返回 502
- [x] 参数映射正确：`rate` 直接作为 `voice_settings.speed`，`volume 0–100` 映射为 `clamp(volume/50, 0.5, 2.0)`（50 → 1.0）
- [x] 缺少 3.0 API Key 时返回 503，提示 `DOUBAO_TTS3_API_KEY`；不记录文本、音色与密钥
- [x] `create-platform-backend/.env` 新增并注释 `DOUBAO_TTS3_API_KEY`、`DOUBAO_TTS3_ENDPOINT`、`DOUBAO_TTS3_MODEL`、`DOUBAO_TTS3_SPEAKER`、`DOUBAO_TTS3_LANGUAGE_CODE`、`DOUBAO_TTS3_VOICES`，且未写入真实密钥
- [x] `DOUBAO_TTS3_VOICES` 的 `音色ID|显示名` 逗号列表可被解析，空值或格式错误时回退内置预设
- [x] `TTS_PROVIDERS` 包含 `doubao3`（展示名「豆包语音合成 3.0」），`TTS_PROVIDER=doubao3` 时可作为默认服务商
- [x] `GET /api/config` 返回 `hasDoubao3Key` / `doubao3Model` / `doubao3Speaker`，原有字段语义不变
- [x] `GET /api/audio/config?provider=doubao3` 返回 3.0 的 `hasKey` / `model` / `voice` / `voices` / 限制；未知 `provider` 仍返回 400
- [x] `POST /api/audio/speech` 支持 `provider=doubao3`，`X-TTS-Key`、120 秒超时、`audio/mpeg` 响应与错误映射保持
- [x] 前端 `TtsProvider` 包含 `doubao3`，`StudioConfig` / `ServerDefaults` / `storage` / `use-studio-config` 完整支持 3.0 字段与 Key 判断
- [x] 设置弹窗「语音合成」可选 3.0，Qwen / 豆包 2.0 / 豆包 3.0 三组 Key / 模型 / 音色互不覆盖并可持久化
- [x] `/audio` 页面可切换「豆包语音合成 3.0」，Badge、说明、音色预设与密钥提示同步切换，请求携带 `provider: "doubao3"`
- [x] 首页第三张卡片与 `README.md` 已补充 3.0 说明（环境变量、接口契约、音色配置方式）
- [x] `../.venv/bin/python -m unittest wen_tts_tool.tests.test_client doubao_tts_tool.tests.test_client doubao_tts3_tool.tests.test_client` 全部通过且无真实网络请求
- [x] 前端 `npm run lint` 与 `npx tsc --noEmit` 通过
