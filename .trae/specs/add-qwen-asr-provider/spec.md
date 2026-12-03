# 语音识别（ASR）与 SRT 字幕导出 Spec

## Why

创作台目前覆盖视频、图片与语音合成，但缺少「把已有音频转成带时间戳字幕」的能力。补齐 ASR 后，用户可以把语音合成产物或自行录制的音频直接产出 SRT 字幕文件，形成「文案 → 配音 → 字幕」的闭环。

## What Changes

- 新增后端 ASR 服务商注册表：默认 `qwen`，豆包（`doubao`）占位但标记为不可用。
- 新增后端工具包 `create-platform-backend/wen_asr_tool/`：调用阿里云百炼 DashScope 同步多模态生成接口（模型 `qwen-audio-3.1-asr-flash`），解析句级时间戳，并在服务端生成 SRT 文本。
- 新增接口：
  - `GET /api/asr/config`：返回服务商列表、默认模型、密钥可用性与大小/格式限制。
  - `POST /api/asr/transcribe`：以原始字节上传音频（不使用 multipart），返回完整文本、分段、SRT 文本。
- 新增前端独立页面 `/asr`「语音识别」：上传并试听音频、选择服务商与模型、开始识别、查看分段字幕、下载 `.srt` 文件。
- 「API 配置」弹窗新增「语音识别」分类：可选择服务商、填写 Qwen ASR Key 与模型；豆包选项显示「即将支持」且不可选。
- 侧边导航与首页新增语音识别入口。
- `.env` 新增 `ASR_PROVIDER` / `ASR_BASE_URL` / `ASR_MODEL` / `ASR_API_KEY`，`README.md` 补充 ASR 章节。
- 无 **BREAKING** 变更：现有视频、图片、语音合成、TOS 上传接口与配置字段语义不变。

## Impact

- 受影响能力：语音识别、字幕文件导出、API 配置、首页与导航。
- 受影响代码：
  - 后端：[server.py](file:///Users/bytedance/Downloads/seedance2.5/create-platform-backend/server.py)、新增 `create-platform-backend/wen_asr_tool/`、[.env](file:///Users/bytedance/Downloads/seedance2.5/create-platform-backend/.env)
  - 前端代理：[route.ts](file:///Users/bytedance/Downloads/seedance2.5/create-platform-frontend/app/api/%5B...path%5D/route.ts)
  - 前端类型与常量：[types.ts](file:///Users/bytedance/Downloads/seedance2.5/create-platform-frontend/lib/types.ts)、[constants.ts](file:///Users/bytedance/Downloads/seedance2.5/create-platform-frontend/lib/constants.ts)、[api-client.ts](file:///Users/bytedance/Downloads/seedance2.5/create-platform-frontend/lib/api-client.ts)
  - 配置与设置：[use-studio-config.tsx](file:///Users/bytedance/Downloads/seedance2.5/create-platform-frontend/hooks/use-studio-config.tsx)、[settings-dialog.tsx](file:///Users/bytedance/Downloads/seedance2.5/create-platform-frontend/components/settings/settings-dialog.tsx)
  - 页面与导航：新增 `app/(studio)/asr/page.tsx` 与 `components/asr/asr-studio.tsx`、[app-shell.tsx](file:///Users/bytedance/Downloads/seedance2.5/create-platform-frontend/components/app-shell.tsx)、[page.tsx](file:///Users/bytedance/Downloads/seedance2.5/create-platform-frontend/app/page.tsx)
  - 文档：[README.md](file:///Users/bytedance/Downloads/seedance2.5/README.md)

## 关键设计说明

- **音频传输方式**：前端把文件原始字节 POST 给 `/api/asr/transcribe`，后端转为 Base64 Data URI（`data:<mime>;base64,...`）传给 DashScope。官方文档明确该模型支持「URL 或 Base64 Data URI」，因此无需引入 TOS 预签名或公网地址。
- **时间戳来源**：同步非流式响应中 `output.text` 是完整文本，但 `output.sentence` 只保存最后一句。为拿到整段句级时间戳，请求参数固定带 `speaker_diarization_enabled: true`，优先读取 `output.sentences[]`（`begin_time` / `end_time`，单位毫秒）；说话人标签不展示。
- **降级策略**：若上游未返回 `output.sentences`，依次降级为 `output.sentence`（单条）→ 用完整文本生成一条 0 起的字幕，保证任何成功识别都能产出可用的 SRT。
- **密钥**：`X-ASR-Key` 只在后端使用，不写日志、不回传浏览器；留空时回退 `.env` 的 `ASR_API_KEY`，再回退 `DASHSCOPE_API_KEY`（与 Qwen TTS 共用同一把百炼 Key）。

## ADDED Requirements

### Requirement: ASR 服务商注册表

后端 SHALL 维护 ASR 服务商注册表，默认服务商为 `qwen`，豆包为未接入的占位服务商。

- `ASR_PROVIDERS` 包含 `qwen`（可用）与 `doubao`（不可用）。
- `DEFAULT_ASR_PROVIDER` 读取 `ASR_PROVIDER`，非法值回退 `qwen`。
- 请求中的 `provider` 缺省时使用默认服务商；未知值返回 400「不支持的语音识别服务商，请选择 qwen 或 doubao。」

#### Scenario: 未指定服务商

- **WHEN** 调用 `GET /api/asr/config` 且不带 `provider`
- **THEN** 返回 `provider: "qwen"`，且 `providers` 中 `doubao` 的 `available` 为 `false`

#### Scenario: 未知服务商

- **WHEN** 调用 `GET /api/asr/config?provider=azure`
- **THEN** 返回 400，错误消息为「不支持的语音识别服务商，请选择 qwen 或 doubao。」

### Requirement: Qwen ASR 客户端

新增 `wen_asr_tool` 工具包，对外接口与 `wen_tts_tool` 保持一致的风格（`AsrError`、`load_env`、`resolve_config`、`transcribe_audio`、`build_srt`、模块级常量）。

- 请求地址：`{ASR_BASE_URL}/services/aigc/multimodal-generation/generation`，默认 `https://llm-498hyr6wqx4k9637.cn-beijing.maas.aliyuncs.com/api/v1`。
- 请求头：`Authorization: Bearer <key>`、`Content-Type: application/json`、`X-DashScope-SSE: disable`。
- 请求体：
  - `model`：请求指定模型或 `ASR_MODEL`，默认 `qwen-audio-3.1-asr-flash`。
  - `input.messages[0].content[0].type = "input_audio"`，`input_audio.data` 为 Base64 Data URI。
  - `parameters.format` 由上传的 MIME 推导（wav / mp3 / m4a / aac / ogg / opus / flac / webm / mp4 / mov），`speaker_diarization_enabled: true`。
- 响应解析：`output.text` 为完整文本；`output.sentences[]` 归一化为 `segments`（`index`、`startMs`、`endMs`、`text`）；`usage` 原样透传。
- 上游非 200、`code` 非空或文本为空时抛出 `AsrError(502, ...)`，消息不透出密钥。
- 缺少 Key 时抛出 `AsrError(503, ...)`，提示在 `.env` 配置 `ASR_API_KEY` 或 `DASHSCOPE_API_KEY`。

#### Scenario: 正常识别

- **WHEN** 上传一段 6 秒中文语音并调用识别
- **THEN** 返回完整文本与至少一条分段，每条分段都有 `startMs <= endMs` 的毫秒时间戳

#### Scenario: 上游文本为空

- **WHEN** 上游返回 200 但 `output.text` 为空字符串
- **THEN** 返回 502 与中文错误消息，前端提示后不产出空 SRT

### Requirement: SRT 生成

后端 SHALL 依据分段在服务端生成 SRT 文本，前端直接下载。

- 时间格式 `HH:MM:SS,mmm`，毫秒四舍五入到整数并补零。
- 序号从 1 递增，每条字幕为「序号 / 时间轴 / 文本 / 空行」。
- 文本中的连续空行压缩为单个空格，避免破坏 SRT 结构。
- 零长度分段（`endMs <= startMs`）扩展到至少 1 ms，保证播放器可解析。

#### Scenario: 下载字幕

- **WHEN** 识别成功且产生 3 条分段
- **THEN** 响应中的 `srt` 为 3 条字幕块，最后一条以空行结尾

### Requirement: 音频上传校验

`POST /api/asr/transcribe` SHALL 在读取音频前完成大小与格式校验。

- `Content-Length` 必须满足 `0 < length <= 20 MB`，否则返回 413「音频大小需大于 0 且不超过 20 MB。」
- `Content-Type` 必须属于白名单（wav / mp3 / mp4 / m4a / aac / ogg / opus / flac / webm / mov），否则返回 415「音频格式暂不支持，请上传 WAV / MP3 / M4A / AAC / OGG / FLAC / WEBM。」
- 读取体超时返回 408「音频上传超时，请检查网络后重试。」；实际字节数与 `Content-Length` 不一致返回 400「音频上传中断，请重新选择文件。」。

#### Scenario: 超过 20 MB

- **WHEN** 上传 25 MB 音频
- **THEN** 返回 413，且后端不向 DashScope 发起请求

### Requirement: 识别接口契约

`POST /api/asr/transcribe?provider=qwen&model=<可选>` SHALL 返回统一 JSON 结构。

- 成功响应（`Cache-Control: no-store`）：

```json
{
  "provider": "qwen",
  "model": "qwen-audio-3.1-asr-flash",
  "text": "完整转写文本",
  "segments": [{ "index": 1, "startMs": 160, "endMs": 6080, "text": "第一句" }],
  "durationMs": 6228,
  "srt": "1\n00:00:00,160 --> 00:00:06,080\n第一句\n",
  "usage": { "input_tokens": 0, "output_tokens": 16 }
}
```

- `durationMs` 缺失时为 0。
- 豆包服务商返回 501「豆包语音识别尚未接入，请先使用 Qwen。」
- 识别超时（180 秒）返回 504「语音识别超时（180 秒），请缩短音频后重试。」。
- 失败结构与其他接口一致：`{"error": {"message": "..."}}`。

#### Scenario: 选择豆包

- **WHEN** 请求 `provider=doubao`
- **THEN** 返回 501 与中文提示，前端不进入加载态死循环

### Requirement: 前端语音识别页面

新增 `/asr` 页面（`components/asr/asr-studio.tsx`），沿用现有 Card / Alert / Badge / Button 组件与中文文案风格。

- 音频选择区支持点击与拖拽，展示文件名与大小，支持试听（`<audio controls>`）与清除重选。
- 服务商下拉：`Qwen ASR` 可选；`豆包语音识别` 禁用并标注「即将支持」。
- 模型输入默认取服务端 `ASR_MODEL`，可覆盖。
- 未配置 Key 且服务端也未配置时，展示明确提示并禁用「开始识别」。
- 识别成功后展示完整文本（可复制）、分段列表（时间轴 + 文本）与「下载 SRT」按钮；下载文件名为 `subtitle-<yyyyMMdd-HHmmss>.srt`。
- 错误以 `role="alert"` 展示，切换服务商或重新选择文件后清空上次结果。

#### Scenario: 生成并下载字幕

- **WHEN** 选择本地 MP3、点击「开始识别」并成功返回
- **THEN** 页面显示分段与完整文本，点击「下载 SRT」得到包含时间戳的 `.srt` 文件

### Requirement: 前端配置项

「API 配置」弹窗 SHALL 新增「语音识别」分类，并将配置持久化到 `StudioConfig`。

- 新增字段：`asrProvider`、`asrKey`、`asrModel`。
- 校验：Key 不超过 200 字符且不含换行；模型形如 `[A-Za-z0-9_.-]{1,100}`。
- Key 输入框提示「留空则使用服务端 .env 中的 ASR_API_KEY / DASHSCOPE_API_KEY」。
- 分类状态与现有「语音合成」一致：已配置 / 服务端默认 / 未配置。
- `/api/config` 新增 `asrProvider`、`hasAsrKey`、`asrModel` 供前端合并默认值。

#### Scenario: 只在浏览器填 Key

- **WHEN** 用户在设置中填写 ASR Key 并保存
- **THEN** 识别请求携带 `X-ASR-Key`，后端不回显该 Key

### Requirement: 导航与首页入口

SHALL 在侧边导航（桌面与移动端）与首页模式卡片中新增语音识别入口。

- `NAV_ITEMS` 新增 `{ href: "/asr", label: "语音识别", description: "Qwen ASR · SRT 字幕" }`，位置在「语音合成」之后。
- `NAV_ICONS` 与 `NAV_ACCENTS` 补充 `/asr` 图标与配色（复用 `brand-audio` 青色系，不新增全局 CSS 变量）。
- 首页新增语音识别模式卡片：`ModeCard` 的 `Accent` 增加 `"asr"` 变体，首页卡片网格改为 `md:grid-cols-2 lg:grid-cols-4`，并同步更新首页顶部能力描述（补充 ASR）。

#### Scenario: 从首页进入

- **WHEN** 用户在首页点击语音识别卡片
- **THEN** 进入 `/asr`，侧边导航高亮「语音识别」

### Requirement: 代理与文档

- Next.js 代理 `FORWARD_HEADERS` SHALL 转发 `x-asr-key`，后端 CORS `allow_headers` 同步放行。
- `README.md` SHALL 补充语音识别章节：入口路径、环境变量表、接口契约、SRT 规则与服务商说明。

#### Scenario: 浏览器直填 Key

- **WHEN** 浏览器携带 `X-ASR-Key` 请求 `/api/asr/transcribe`
- **THEN** 代理把该头透传给后端，识别成功
