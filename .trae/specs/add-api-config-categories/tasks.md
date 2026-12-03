# Tasks

- [x] Task 1: 后端支持客户端 TTS 配置（`tts_tool/client.py` + `server.py`）
  - [x] SubTask 1.1: `tts_tool/client.py` 的 `validate_request` 允许可选 `model` 字段（校验规则同 voice，1–64 字符 `[A-Za-z0-9_.-]`），留空表示使用默认模型；`synthesize_speech` 支持传入 `model` 覆盖默认值
  - [x] SubTask 1.2: `server.py` 的 `/api/config` 返回 `hasTtsKey`、`ttsModel`、`ttsVoice`（不返回 Key 明文）
  - [x] SubTask 1.3: `server.py` 新增 `X-TTS-Key` 请求头解析与校验（可打印 ASCII、1–200 字符，非法返回 400），`/api/audio/speech` 使用该 Key 覆盖 `.env` 中的 `DASHSCOPE_API_KEY`
  - [x] SubTask 1.4: `server.py` CORS `allow_headers` 增加 `x-tts-key`

- [x] Task 2: 前端配置数据层扩展（types / storage / constants / context）
  - [x] SubTask 2.1: `lib/types.ts` 的 `StudioConfig` 增加 `ttsKey`、`ttsModel`、`ttsVoice`；`ServerDefaults` 增加 `hasTtsKey`、`ttsModel`、`ttsVoice`
  - [x] SubTask 2.2: `lib/storage.ts` 的 `loadConfig` / `saveConfig` 读写上述字段（`ttsKey` 跟随 `remember` 决定存 localStorage 或 sessionStorage）
  - [x] SubTask 2.3: `hooks/use-studio-config.tsx` 的默认值合并、`saveConfig`、`clearConfig` 覆盖 TTS 字段，并暴露 `hasTtsKey`

- [x] Task 3: 配置弹窗改为左侧分类导航
  - [x] SubTask 3.1: `components/settings/settings-dialog.tsx` 重构为「左侧分类导航 + 右侧表单」，分类：通用 / 视频模型 / 图像模型 / 语音合成 / TOS 存储；窄屏回退为顶部横向滚动分类条
  - [x] SubTask 3.2: 各分类展示「已配置 / 未配置」标记；校验失败时自动切换到首个出错分类并就近展示错误
  - [x] SubTask 3.3: 新增语音合成分类表单（DashScope API Key、TTS 模型、默认音色），占位符使用服务端默认值与 `lib/constants.ts` 现有默认常量
  - [x] SubTask 3.4: 保存/清除逻辑覆盖 TTS 字段，保持原有的 TOS 变更提示与 toast 行为

- [x] Task 4: 语音合成调用链路透传 TTS 配置
  - [x] SubTask 4.1: `lib/api-client.ts` 的 `synthesizeSpeech` 支持 `ttsKey`（请求头 `X-TTS-Key`）与 `model`（请求体）；`SpeechInput` 增加可选 `model`
  - [x] SubTask 4.2: `app/api/[...path]/route.ts` 的 `FORWARD_HEADERS` 增加 `x-tts-key`
  - [x] SubTask 4.3: `components/audio/audio-studio.tsx` 合成时透传 `config.ttsKey` / `config.ttsModel`，默认音色优先取 `config.ttsVoice`

- [x] Task 5: 测试与验证
  - [x] SubTask 5.1: `test_api.py` 补充：`/api/config` 返回 TTS 字段且不含 Key 明文；`/api/audio/speech` 使用 `X-TTS-Key` 覆盖并转发 `model`；非法 `X-TTS-Key` 返回 400
  - [x] SubTask 5.2: `tts_tool/tests/test_client.py` 补充 `model` 字段校验用例
  - [x] SubTask 5.3: 运行后端测试与前端 `npm run lint`、`npx tsc --noEmit`

# Task Dependencies
- Task 2 不依赖 Task 1，可与 Task 1 并行
- Task 3 依赖 Task 2
- Task 4 依赖 Task 1 与 Task 2
- Task 5 依赖 Task 1–4
