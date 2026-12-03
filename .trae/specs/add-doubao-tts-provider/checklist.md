# Checklist

- [x] `create-platform-backend/tts_tool/` 已重命名为 `wen_tts_tool/`，`client.py`、`tests/test_client.py` 的 import 全部指向 `wen_tts_tool`，仓库内除 `.venv` 与历史 spec 外无 `tts_tool` 旧引用
- [x] 新增 `create-platform-backend/doubao_tts_tool/`（`__init__.py` + `client.py` + `tests/test_client.py`），导出接口与 `wen_tts_tool` 对齐
- [x] 豆包客户端请求符合 HTTP Chunked 单向流式契约：`X-Api-Key`、`X-Api-Resource-Id`、`X-Api-Request-Id`、`req_params.text/speaker/audio_params`，`model` 仅在填写时传入
- [x] 豆包响应解析正确：`code==0` 的 base64 分片被拼接，`code==20000000` 结束，其他 code 返回 502 且带上游 message，空音频返回 502
- [x] 参数映射正确：`rate 0.5–2.0 → speech_rate = round((rate-1)*100)`（限 -50..100），`volume 0–100 → loudness_rate = volume-50`（限 -50..100）
- [x] `create-platform-backend/.env` 新增 `TTS_PROVIDER`、`DOUBAO_TTS_API_KEY`、`DOUBAO_TTS_ENDPOINT`、`DOUBAO_TTS_RESOURCE_ID`、`DOUBAO_TTS_MODEL`、`DOUBAO_TTS_SPEAKER`，且未写入真实密钥
- [x] `GET /api/audio/config?provider=doubao` 返回豆包的服务商标识、音色预设、默认模型/音色与限制；未知 `provider` 返回 400
- [x] `POST /api/audio/speech` 支持 `provider` 分发，`X-TTS-Key` 仍生效，超时 504、错误结构与其他接口一致
- [x] `GET /api/config` 返回 `ttsProvider` / `hasDoubaoKey` / `doubaoModel` / `doubaoSpeaker`，且 `hasTtsKey` 语义未变
- [x] 设置弹窗「语音合成」可选服务商，Qwen 与豆包的 Key / 模型 / 音色互不覆盖，并随 `StudioConfig` 持久化
- [x] `/audio` 页面可切换服务商，Badge 与说明按服务商展示（`Qwen TTS` / `豆包语音合成 2.0`），音色预设与密钥提示同步切换
- [x] 首页与侧边导航的 TTS 展示名称已体现可选服务商，不再只有「Qwen TTS」
- [x] `README.md` 语音合成章节已更新路径、环境变量、接口契约与豆包说明
- [x] `../.venv/bin/python -m unittest wen_tts_tool.tests.test_client doubao_tts_tool.tests.test_client` 全部通过且无真实网络请求
- [x] 前端 `npm run lint` 与 `npx tsc --noEmit` 通过
