# Checklist

## 后端：Qwen ASR 客户端

- [x] `create-platform-backend/wen_asr_tool/` 存在 `__init__.py` 与 `client.py`，导出 `AsrError`、`load_env`、`resolve_config`、`transcribe_audio`、`build_srt`
- [x] `resolve_config()` 的 Key 优先级为 `ASR_API_KEY` → `DASHSCOPE_API_KEY`，默认模型为 `qwen-audio-3.1-asr-flash`
- [x] 请求地址拼接为 `{ASR_BASE_URL}/services/aigc/multimodal-generation/generation`
- [x] 请求头包含 `Authorization: Bearer <key>`、`Content-Type: application/json`、`X-DashScope-SSE: disable`
- [x] 请求体 `input.messages[0].content[0].type` 为 `input_audio`，`input_audio.data` 为 `data:<mime>;base64,...`
- [x] 请求体 `parameters` 包含由 MIME 推导出的 `format` 与 `speaker_diarization_enabled: true`
- [x] 解析 `output.text` 为完整文本，`usage` 原样返回
- [x] 优先从 `output.sentences[]` 生成分段；缺失时降级 `output.sentence`；再缺失时生成单条 0 起点分段
- [x] `build_srt` 输出 `HH:MM:SS,mmm --> HH:MM:SS,mmm`，序号从 1 递增，条目间空行、结尾换行
- [x] 零长度分段被扩展为至少 1 ms
- [x] 上游非 200 / `code` 非空 / 文本为空时抛 `AsrError(502, ...)`；缺 Key 抛 `AsrError(503, ...)`
- [x] 错误消息中不包含 API Key
- [x] `python -m unittest wen_asr_tool.tests.test_client` 全部通过

## 后端：接口与注册表

- [x] `server.py` 存在 `ASR_PROVIDERS`（`qwen` 可用、`doubao` 未接入）与 `DEFAULT_ASR_PROVIDER`
- [x] 未知 `provider` 返回 400「不支持的语音识别服务商，请选择 qwen 或 doubao。」
- [x] `x-asr-key` 为空时回退服务端 Key，长度或字符非法时返回 400
- [x] `/api/config` 返回 `asrProvider`、`hasAsrKey`、`asrModel`
- [x] `GET /api/asr/config` 返回 `provider`、`providers`（含 `available`）、`hasKey`、`model`、`models`、`maxBytes`、`acceptedTypes`
- [x] `POST /api/asr/transcribe` 成功返回 `provider`、`model`、`text`、`segments`、`durationMs`、`srt`、`usage`
- [x] 识别响应带 `Cache-Control: no-store`
- [x] `provider=doubao` 返回 501 且消息为「豆包语音识别尚未接入，请先使用 Qwen。」
- [x] `content-length` 为 0 或超过 20 MB 返回 413
- [x] 非白名单 `content-type` 返回 415
- [x] 读取音频体超过 60 秒返回 408
- [x] 实际字节数与 `content-length` 不一致返回 400
- [x] 识别超过 180 秒返回 504
- [x] CORS `allow_headers` 包含 `x-asr-key`
- [x] `.env` 包含 `ASR_PROVIDER`、`ASR_BASE_URL`、`ASR_MODEL`，并注明 `ASR_API_KEY` 可回退 `DASHSCOPE_API_KEY`

## 前端：类型、配置与代理

- [x] `lib/types.ts` 定义 `AsrProvider`、`AsrConfig`、`AsrSegment`、`AsrResult`，`StudioConfig` / `ServerDefaults` 含 ASR 字段
- [x] `lib/constants.ts` 定义 `DEFAULT_ASR_MODEL = "qwen-audio-3.1-asr-flash"`、`ASR_PROVIDERS`（豆包 `available: false`）、`ASR_MAX_BYTES`、`ASR_ACCEPT`
- [x] `NAV_ITEMS` 含 `{ href: "/asr", label: "语音识别" }` 且排在 `/audio` 之后
- [x] `use-studio-config.tsx` 合并服务端 ASR 默认值，并在保存/清空时正确处理 ASR 字段
- [x] `use-studio-config.tsx` 暴露的 `hasAsrKey` 在「浏览器填写 Key」或「服务端已配置」时为真
- [x] `app/api/[...path]/route.ts` 的 `FORWARD_HEADERS` 包含 `x-asr-key`
- [x] `lib/api-client.ts` 提供 `loadAsrConfig` 与 `transcribeAudio`，后者以原始 `File` 作为 body 并携带 `X-ASR-Key`

## 前端：设置弹窗

- [x] 设置弹窗左侧分类出现「语音识别」
- [x] 该分类可编辑服务商、ASR Key、模型，并在保存后刷新仍保留
- [x] 豆包服务商选项可见但禁用，文案含「即将支持」
- [x] ASR Key 超过 200 字符或含换行时报错且不保存
- [x] 分类状态徽标能在「已配置 / 服务端默认 / 未配置」之间正确切换

## 前端：页面与入口

- [x] `/asr` 页面可访问，`loading.tsx` 显示「正在载入语音识别…」
- [x] 支持点击与拖拽选择音频，显示文件名与大小，可试听与清除
- [x] 选择超出 20 MB 或非白名单格式的文件时给出中文提示，且不发起请求
- [x] 未配置 ASR Key 时「开始识别」禁用并提示配置路径
- [x] 识别成功后展示完整文本、分段（时间轴 + 文本）与「下载 SRT」按钮
- [x] 下载的文件名符合 `subtitle-<yyyyMMdd-HHmmss>.srt`，内容为合法 SRT
- [x] 重新选择文件或切换服务商后清空上一次识别结果
- [x] 错误提示使用 `role="alert"`
- [x] 侧边导航（桌面与移动端）出现「语音识别」，进入 `/asr` 时高亮
- [x] 首页出现语音识别模式卡片，点击进入 `/asr`

## 工程质量

- [x] `npx tsc --noEmit` 通过
- [x] `npm run lint` 无新增错误
- [x] 未引入新的后端 Python 依赖（复用 `httpx`）
- [x] `README.md` 的 ASR 章节、环境变量与接口清单与实现一致
- [x] 现有视频 / 图片 / 语音合成 / TOS 上传功能回归正常
