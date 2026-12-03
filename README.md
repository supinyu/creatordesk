# Seedance Studio

一个简洁的创作工作台，包含 Seedance 2.5 视频创作、Seedream 5.5 图片创作、语音合成、语音识别，以及把它们串成工作流的创作画布。前端为 Next.js（`create-platform-frontend/`），后端为 FastAPI（`create-platform-backend/`），只做参数校验与火山方舟 API 转发，本地视频通过官方 TOS SDK 上传。

## 启动

后端（FastAPI，只提供 `/api/*`）：

```bash
python3 -m venv .venv
.venv/bin/python -m pip install -r create-platform-backend/requirements.txt

cd create-platform-backend
../.venv/bin/python server.py            # 默认 127.0.0.1:8875
../.venv/bin/python server.py --host 0.0.0.0 --port 8875   # 局域网 / 服务器部署
```

前端（Next.js，在项目根目录另开终端）：

```bash
cd create-platform-frontend
pnpm install
pnpm run dev
```

打开 **http://127.0.0.1:3000**（请用 `127.0.0.1`，不要用 `localhost`）。后端默认监听 `127.0.0.1:8875`，前端通过 `app/api/[...path]` 代理转发；可用环境变量 `SEEDANCE_BACKEND_URL` 覆盖后端地址。部署时若后端开启了访问令牌，在 Next.js 侧设置同名 `STUDIO_ACCESS_TOKEN`，代理会自动附加 `X-Studio-Token`，浏览器无需填写。

如端口已占用，在 `create-platform-backend` 目录运行 `../.venv/bin/python server.py --port 8876` 并同时设置 `SEEDANCE_BACKEND_URL=http://127.0.0.1:8876`。不再直接打开 HTML 文件，所有界面都由 Next.js 提供。

## 使用

1. 点击右上角「配置 API Key」，填入火山方舟 API Key。视频默认模型为 `doubao-seedance-2-5-260628`，图片默认模型为 `doubao-seedream-5-5-261028`，两者也可分别填写账号对应的 Endpoint ID。API Key、API 地址和 TOS 配置由两个工作台共享；API 地址默认是 `https://ark.cn-beijing.volces.com/api/v3`，可改为代理或其他地域的方舟地址，保存后生成和「测试连接」都会使用该地址。
2. 选择「参考生视频」，上传图片、MP4 / MOV 视频、音频，或添加公网素材链接。也可在「虚拟人像资产 ID」填写所选人像图片的资产 ID。纯文字创作可选择「文生视频」。
3. 输入提示词，选择画幅、时长、画质和是否生成音频。
4. 点击「生成视频」。任务提交后每 10 秒查询一次进度；完成后可播放、打开及下载原视频。
5. 「我的作品」保存本浏览器的视频、图片和图层记录，可按全部 / 视频 / 图片 / 图层筛选；刷新页面可恢复未完成视频任务的查询。网络异常不会自动重新提交任务。

实际生成需要有效 API Key、模型访问权限和可用额度，费用由火山方舟结算。「测试连接」仅验证任务查询 API 可访问，不表示模型已开通。

## Seedream 5.5 图片创作

从侧边栏进入「Seedream 5.5」，在同一页面使用「图片生成」和「图层分离」两个页签，两边的草稿和结果在切换时保留。首次使用只需在「API 配置」中填写 Seedream 模型 ID 或 Endpoint ID；默认 `doubao-seedream-5-5-261028`，API Key、API 地址和 TOS 配置与视频工作台共享。

### 图片生成

- 提示词必填；参考图可选 0–10 张，支持本地 JPG / PNG / WebP / BMP / TIFF / GIF / HEIC 与 HTTP(S) 图片链接，按添加顺序编号。单图以字符串、多图以数组提交 `image`。
- 支持 1:1、16:9、9:16、4:3、3:4、3:2、2:3、21:9 画幅与 1K / 1.5K / 2K，按官方像素表转换为 `size`；默认 2K、PNG、自动背景、水印开启。
- 透明背景仅支持 PNG，选择后会锁定格式；切回自动或不透明背景后可重新选择 JPEG。
- 本地图片单张小于 30 MB，宽高需大于 14 px、宽高比 1/16–16、总像素 196–3600 万；Base64 请求体上限 64 MB，超出前会在页面拦截，不会发起计费请求。
- 请求同步等待 `/images/generations` 返回，不使用视频任务轮询。生成期间按钮禁用，失败或超时保留输入且不自动重试。
- 结果展示图片、实际尺寸、格式和透明度，可打开 / 下载、复用提示词，或一键「送去图层分离」。

### 图层分离

- 仅接受一张本地 PNG / JPEG 或 HTTP(S) 图片；总像素需在 512×512 到 6000×6000 之间。提示词可选，留空由模型自动识别主要元素。
- 输出档位支持 `auto` / 1K / 1.5K / 2K，最大输出图片数 2–100、默认 30（包含底图）；可开启富文本 OCR。请求固定 `layer_decomposition=true`、PNG 与 URL 返回格式。
- 返回结果按 `z_index=0` 作为底图，其余图层按 `z_index` 升序、依据 `bounding_box` 还原到画布；支持原图 / 合成结果查看、透明棋盘格、图层显隐、单层详情与逐张下载。
- 开启 OCR 且接口返回 `text_recognition` 时展示文字、逐行位置和近似字体样式；这些是模型识别结果，不代表原设计文件的精确属性。
- 缺少底图、URL、层级或坐标时保留可展示的图层并给出提示，不会伪造坐标或导致页面崩溃。

图片与图层结果链接由方舟返回，**24 小时内有效**。历史记录只保存 URL、提示词和参数，不保存 Base64、本地附件或密钥；本地附件在历史复用时需要重新选择。真实生成与拆分会计费，未经确认不会自动发起。

## 4K 视频

在「生成设置 → 视频画质」选择 **4K · 极清**，即可使用现有提示词与参考素材直接生成 4K 视频。

- 账号需已加入 Seedance Premium 计划并完成 Seedance 2.5 4K 权限开通；保存 API Key 或测试连接成功不代表已开通该权限。
- 仍使用 `doubao-seedance-2-5-260628` 和现有创建 / 查询任务接口，请求体传入 `"resolution": "4k"`（小写），无需额外接口或其他密钥。
- 4K 费用高于低分辨率视频；默认 4K 限流为最大并发 1、RPM 15，实际以账号配额为准。系统不自动降级画质或重新提交失败任务。
- 结果预览与作品记录显示接口返回的分辨率；接口未返回该字段时保留请求画质。
- 4K 输出采用 10bit H.265/HEVC 编码。浏览器无法播放时可通过「打开 / 下载视频」获取原文件，使用 QuickTime、VLC 或 IINA 播放。
- 本次接入为直接生成 4K；文档中另述的 Draft 样片转成片流程不在当前界面中。

依据：[Seedance Premium 计划对客文档](https://bytedance.larkoffice.com/wiki/DXIqwz9aOiVWkCkFoxEcohosnfd)（2026-10-14 版本）。

## 语音合成（Qwen TTS / 豆包语音合成 2.0 / 3.0）

从首页第三张「语音合成」卡片、侧边导航「语音合成」或路径 `/audio` 进入，输入文本（≤ 2000 字），选择预设或自定义音色，设置语速 0.5–2.0、音量 0–100，生成后可试听并下载 MP3。结果仅保留在当前会话，刷新页面后需重新生成。

页面与「API 配置 → 语音合成」设置弹窗可切换服务商：

- **Qwen TTS**（`qwen`）：阿里云百炼 DashScope WebSocket 通道，实现位于 `create-platform-backend/wen_tts_tool/`。
- **豆包语音合成 2.0**（`doubao`）：火山引擎 HTTP 单向流式接口，实现位于 `create-platform-backend/doubao_tts_tool/`。
- **豆包语音合成 3.0**（`doubao3`）：火山引擎 `seed-tts-3-0-http-streaming` 接口，音色 ID 作为路径参数，响应为包含 `ready` / `audio` / `alignment` / `final` / `error` 事件的 JSONL，实现位于 `create-platform-backend/doubao_tts3_tool/`。该服务商会自动开启 `enable_subtitle`，额外请求 `POST /api/audio/speech/timeline` 取回音频与字词级时间戳；页面的结果卡片会展示每个字词的开始时间，点击即可跳到对应位置试听。语种或音色不支持字幕时，接口返回空时间戳，页面会给出提示。

三种服务商的 API Key 都只保存在服务端，不会下发浏览器。需要先安装依赖，并在 `create-platform-backend/.env` 中配置：

| 变量 | 默认值 | 说明 |
| --- | --- | --- |
| `TTS_PROVIDER` | `qwen` | 默认服务商，可选 `qwen` / `doubao` / `doubao3`；请求可用 `provider` 覆盖。 |
| `DASHSCOPE_API_KEY` | 空 | Qwen 必填，阿里云百炼 DashScope API Key；未配置时生成返回 503。 |
| `DASHSCOPE_WS_URL` | `wss://llm-498hyr6wqx4k9637.cn-beijing.maas.aliyuncs.com/api-ws/v1/inference` | Qwen DashScope WebSocket 地址，一般无需修改。 |
| `TTS_MODEL` | `qwen-audio-3.1-tts-plus` | Qwen 语音合成模型。 |
| `TTS_VOICE` | `longanhuan_v3.1` | Qwen 默认音色，页面可覆盖。 |
| `DOUBAO_TTS_API_KEY` | 空 | 豆包必填，火山引擎语音合成 API Key；未配置时生成返回 503。 |
| `DOUBAO_TTS_ENDPOINT` | `https://openspeech.bytedance.com/api/v3/tts/unidirectional` | 豆包 HTTP 单向流式接口地址。 |
| `DOUBAO_TTS_RESOURCE_ID` | `seed-tts-2.0` | 豆包资源 ID，随请求头发送。 |
| `DOUBAO_TTS_MODEL` | `seed-tts-2.0-standard` | 豆包语音合成模型。 |
| `DOUBAO_TTS_SPEAKER` | `zh_female_vv_uranus_bigtts` | 豆包默认音色，页面可覆盖。 |
| `DOUBAO_TTS3_API_KEY` | 空 | 豆包 3.0 必填，火山引擎语音合成 API Key；未配置时生成返回 503。 |
| `DOUBAO_TTS3_ENDPOINT` | `https://voice.cn-beijing.volces.com/api/v3/text-to-speech/{voice_id}/streaming` | 豆包 3.0 接口模板，`{voice_id}` 会替换为 URL 编码后的音色 ID。 |
| `DOUBAO_TTS3_MODEL` | `doubao-seed-tts-3.0` | 豆包 3.0 模型，作为请求体 `model_id`。 |
| `DOUBAO_TTS3_SPEAKER` | `multi_female_tuanzi_v3_uranus_bigtts` | 豆包 3.0 默认音色，页面可覆盖。 |
| `DOUBAO_TTS3_LANGUAGE_CODE` | `zh` | 豆包 3.0 语种代码，作为请求体 `language_code`；中文用 `zh`，方言用 `zh-CN-x-*`（如四川话 `zh-CN-x-sichuan`）。 |
| `DOUBAO_TTS3_VOICES` | 内置 8 个常用音色 | 豆包 3.0 音色列表，格式 `音色ID\|显示名`，多项用英文逗号分隔；留空或格式非法时回退内置预设。 |

```bash
.venv/bin/pip install -r create-platform-backend/requirements.txt
```

接口契约：

- `GET /api/audio/config?provider=qwen|doubao|doubao3` 返回指定服务商的配置（省略 `provider` 时用默认服务商，未知值返回 400），不含密钥（`Cache-Control: no-store`）：

```json
{
  "provider": "qwen",
  "providers": [
    {"id": "qwen", "label": "Qwen TTS"},
    {"id": "doubao", "label": "豆包语音合成 2.0"},
    {"id": "doubao3", "label": "豆包语音合成 3.0"}
  ],
  "hasKey": true,
  "model": "qwen-audio-3.1-tts-plus",
  "voice": "longanhuan_v3.1",
  "voices": [{"value": "longanhuan_v3.1", "label": "龙安欢 · 女声（默认）"}],
  "textLimit": 2000,
  "rate": {"min": 0.5, "max": 2.0, "step": 0.1, "default": 1.0},
  "volume": {"min": 0, "max": 100, "step": 1, "default": 50},
  "supportsTimeline": false
}
```

- `POST /api/audio/speech` 请求体新增可选 `provider`（省略时用默认服务商）；`voice`、`rate`、`volume`、`model` 可省略，分别使用所选服务商的默认音色、1.0、50 与默认模型：

```json
{"text": "你好，欢迎使用 Seedance Studio。", "provider": "qwen", "voice": "longanhuan_v3.1", "rate": 1.0, "volume": 50}
```

`X-TTS-Key` 请求头语义不变：填写时覆盖该次请求使用的服务商 Key，留空则回退 `.env` 默认值。

成功时直接返回音频字节，`Content-Type: audio/mpeg`，`Cache-Control: no-store`，`Content-Disposition: inline; filename="speech.mp3"`。失败时返回统一错误结构：

```json
{"error": {"message": "语音合成服务调用失败，请稍后重试或检查音色 ID 是否可用。"}}
```

状态码：400 表示服务商、文本、音色、语速、音量或字段不合法（不会发起合成）；502 表示上游合成失败或未返回音频；503 表示未配置对应服务商的 API Key（Qwen 另含未安装 `dashscope`）；504 表示合成超过 120 秒超时，可缩短文本后重试。

豆包 2.0 的参数映射：语速 0.5–2.0 映射为 `speech_rate = (rate - 1) × 100`（限制在 -50..100），音量 0–100 映射为 `loudness_rate = volume - 50`（限制在 -50..100），输出 MP3、24 kHz。

豆包 3.0 的参数映射：语速 0.5–2.0 直接作为 `voice_settings.speed`，音量 0–100 映射为 `voice_settings.volume = clamp(volume / 50, 0.5, 2.0)`（50 → 1.0），固定输出 MP3、24 kHz、64 kbps。上游返回非 2xx、JSONL 中出现 `error` 事件或空音频时统一返回 502。

- `POST /api/audio/speech/timeline` 仅对支持字幕时间戳的服务商可用（目前是 `doubao3`，`/api/audio/config` 中的 `supportsTimeline` 为 `true`）。请求体与 `POST /api/audio/speech` 相同，额外开启 `enable_subtitle`，返回 JSON：

```json
{
  "format": "mp3",
  "mimeType": "audio/mpeg",
  "audio": "<Base64 编码的 MP3>",
  "timeline": [
    {"text": "你", "startMs": 25, "endMs": 185},
    {"text": "好", "startMs": 185, "endMs": 420}
  ],
  "durationMs": 420
}
```

`timeline` 来自上游 `alignment` 事件的 `words`，已统一换算为毫秒；服务端会兼容 `word`/`text`、`start_time`/`startTime`/`begin_time`、`end_time`/`endTime` 等字段名。语种或音色不支持字幕时返回空数组。其他服务商请求该接口返回 400。

## 语音识别（Qwen ASR）

从首页第四张「语音识别」卡片、侧边导航「语音识别」或路径 `/asr` 进入，上传或拖拽音频后可选择服务商与模型。识别完成后展示完整文本与句级时间戳分段，支持复制文本和下载 `subtitle-<时间戳>.srt` 字幕文件。结果仅保留在当前会话，刷新页面后需重新识别。

页面与「API 配置 → 语音识别」设置弹窗可切换服务商：

- **Qwen ASR**（`qwen`）：阿里云百炼 DashScope 多模态生成接口，实现位于 `create-platform-backend/wen_asr_tool/`。音频以 Base64 Data URI 上传，固定开启 `speaker_diarization_enabled` 以获取句级时间戳，SRT 由服务端生成。
- **豆包语音识别**（`doubao`）：页面显示但禁用，标注「即将支持」；请求返回 501「豆包语音识别尚未接入，请先使用 Qwen。」。

支持 WAV / MP3 / M4A / AAC / OGG / OPUS / FLAC / WEBM，浏览器端与服务端均限制单个文件不超过 20 MB。默认模型为 `qwen-audio-3.1-asr-flash`。页面与服务端请求超时 180 秒，上游客户端超时 150 秒；上游单次最多识别 5 分钟音频。

API Key 只保存在服务端或浏览器会话，不会写入日志。需要先安装依赖，并在 `create-platform-backend/.env` 中配置：

| 变量 | 默认值 | 说明 |
| --- | --- | --- |
| `ASR_PROVIDER` | `qwen` | 默认语音识别服务商；当前仅 `qwen` 可用，`doubao` 预留。 |
| `ASR_API_KEY` | 空 | 阿里云百炼 DashScope API Key；未配置时回退 `DASHSCOPE_API_KEY`，都为空时识别接口返回 503。 |
| `ASR_BASE_URL` | `https://llm-498hyr6wqx4k9637.cn-beijing.maas.aliyuncs.com/api/v1` | DashScope 兼容地址。 |
| `ASR_MODEL` | `qwen-audio-3.1-asr-flash` | 默认语音识别模型。 |

接口契约：

- `GET /api/asr/config?provider=qwen` 返回指定服务商的配置（省略 `provider` 时用默认服务商，未知值返回 400），不含密钥（`Cache-Control: no-store`）：

```json
{
  "provider": "qwen",
  "providers": [
    {"id": "qwen", "label": "Qwen ASR", "available": true},
    {"id": "doubao", "label": "豆包语音识别", "available": false}
  ],
  "hasKey": true,
  "model": "qwen-audio-3.1-asr-flash",
  "models": [{"value": "qwen-audio-3.1-asr-flash", "label": "Qwen Audio 3.1 ASR Flash"}],
  "maxBytes": 20971520,
  "acceptedTypes": ["audio/wav", "audio/mpeg", "audio/mp4", "audio/aac", "audio/ogg", "audio/opus", "audio/flac", "audio/webm"],
  "timeout": 180
}
```

- `POST /api/asr/transcribe?provider=qwen&model=qwen-audio-3.1-asr-flash` 请求体为音频原始字节（非 multipart），`Content-Type` 为音频 MIME；`X-ASR-Key` 请求头可选，填写时覆盖本次请求使用的 Key，留空回退 `.env` 默认值。成功时返回：

```json
{
  "provider": "qwen",
  "model": "qwen-audio-3.1-asr-flash",
  "text": "完整识别文本",
  "segments": [{"index": 1, "startMs": 0, "endMs": 1200, "text": "第一句"}],
  "durationMs": 5000,
  "srt": "1\n00:00:00,000 --> 00:00:01,200\n第一句\n"
}
```

状态码：400 表示服务商、模型、Key 格式或音频读取不合法；411 表示缺少 `Content-Length`；413 表示音频为空或超过 20 MB；415 表示不支持的音频类型；408 表示上传超过 60 秒超时；501 表示豆包语音识别未接入；502 表示上游识别失败或未返回有效文本；503 表示未配置 ASR API Key（`ASR_API_KEY` 与 `DASHSCOPE_API_KEY` 均为空）；504 表示识别超过 180 秒超时。

## 创作画布（节点工作流）

从侧边导航「创作画布」、首页底部入口或路径 `/canvas` 进入。画布基于 React Flow（`@xyflow/react` v13），把提示词、素材与生成能力做成节点，用连线把上一步的结果交给下一步，例如「文本 → 图片生成 → 视频生成」。

- **节点**：文本、图片素材（上传 / 链接 / 从本地作品选择）、音视频素材（参考视频或音频，支持 `asset://` ID）、图片生成（Seedream）、视频生成（Seedance）、语音合成。
- **连线**：端口按文本 / 图片 / 视频 / 音频区分颜色，类型不匹配、超过数量上限（图片生成 10 张参考图；视频生成 30 图、10 视频、10 音频）或形成循环时拒绝连接。同一端口的输入按连接顺序编号为「图片1、图片2…」，可在节点内调整顺序，提示词可按序号引用。
- **提示词**：上游文本按连接顺序换行拼接，再接上节点自身填写的文本。
- **添加节点**：左侧面板拖入或点击；双击空白处弹出菜单；从输出端口拖到空白处，只列出能接收该类型的节点并自动连线。`Delete` / `Backspace` 删除选中项。
- **运行**：「运行」只运行当前节点，要求上游都已有结果；「运行到此」会补跑缺结果或「输入已变更」的上游生成节点，再运行当前节点。每次运行前都会弹窗列出将调用的计费节点与关键参数，确认后才发起；不会自动重试或自动重跑。同一批次最多并发 2 个节点，4K 视频单独执行；上游失败时下游不运行。
- **输入已变更**：节点成功后若参数或上游结果发生变化，会标记「输入已变更」，需手动重新运行。
- **视频任务**：提交后立即保存任务 ID，每 10 秒查询一次。点「停止」只停止查询，方舟侧任务仍会执行并计费，节点保留「继续查询」；刷新或重新打开画布会自动继续查询，不会重新提交。
- **结果**：生成成功后自动保存到 `create-platform-backend/outputs/`，节点用本地文件预览，24 小时后仍可查看；同时写入「我的作品」，并带「来自画布」标记可回跳。每个节点保留最近 20 条结果，可切换哪一条作为下游输入。
- **结果再次送给方舟**：方舟访问不到本机文件，所以 24 小时内直接复用方舟返回的链接；链接过期后图片 / 音频读取本地文件转 Base64 提交，视频重新上传到 TOS（需已配置「视频文件上传」）。
- **保存**：画布自动保存到本机后端，列表在 `data/canvasIndex.json`，每个画布一个 `data/canvas.<id>.json`，只保存参数、连线与结果地址，不保存 Base64、本地文件或密钥。

## 参考素材

- 本地图片：JPG、PNG、WebP、GIF、BMP、TIFF，单张小于 30 MB，最多 30 张。边长 300–6000 px，宽高比 0.4–2.5。浏览器无法解码的图片请转换为 PNG / JPG。
- 本地音频：MP3、WAV，单个小于 15 MB，单段 2–30 秒，最多 10 段，总时长不超过 30 秒。
- 本地图片和音频会转为 Base64，并连同提示词实际发送给模型。为保持请求体在 64 MB 内，两者原始总量限制为 45 MB，视频不计入此限制。
- 本地视频：MP4 / MOV，单个不超过 200 MB，单段 2–30 秒，最多 10 个、总时长不超过 30 秒。边长 300–6000 px，宽高比 0.4–2.5，总像素 407696–8295044。浏览器需能读取视频元数据，推荐 H.264 编码。24–60 FPS、编辑场景 4–30 秒等任务约束最终由模型检查。
- 视频也可使用公网 MP4 / MOV 链接或 `asset://` 素材 ID；远程素材及混合本地 / 远程素材的总时长由模型服务校验。
- 添加视频文件或链接时，自动选用「自动」比例与「智能时长」，兼容视频编辑 / 延长任务。修改这些参数时需符合实际任务类型要求。
- 参考素材使用 `reference_image`、`reference_audio`、`reference_video` 角色。当前界面不提供严格首尾帧模式。

## 使用虚拟人像库

1. 在「参考生视频 → 虚拟人像资产 ID」旁点击「打开人像库」，进入火山方舟体验中心，打开「虚拟人像库」页签，选择人像图片并复制它的资产 ID。首次使用需按平台提示开通人像库。
2. 一次输入一个或多个人像图片的 `asset-…` ID，或完整的 `asset://asset-…` 地址。每行一个，也支持中英文逗号、分号或空白分隔。填写后直接点击「生成视频」即可引用，无需额外上传或配置 TOS；留空则不使用人像资产。
3. 下方列表逐项显示图片序号与资产 ID，可以单独移除。按序号编写提示词，例如「图片1中的人物与图片2中的人物对话」。资产 ID 用来传入素材，提示词通过「图片 + 序号」引用人物。

每个资产按参考图片处理，提交为 `{"type":"image_url","image_url":{"url":"asset://<资产ID>"},"role":"reference_image"}`，不会把 ID 拼进提示词。资产按输入顺序排在现有素材之后，与其他图片合计不超过 30 张。输入中重复的 ID 自动合并；若「添加链接」中已有相同图片资产，则复用该项，不重复发送。任一 ID 格式无效或总数超过限制时会阻止提交并显示原因。此输入用于人像**图片**资产；视频或音频资产仍通过「添加链接」选择对应类型传入。

可以同时参考产品图片、本地视频或音频，并使用 4K 等现有生成设置。切换到「文生视频」时不提交人像；「开始新创作」会清空资产 ID。该输入与其他参考素材一样不跨页面刷新保存。资产是否存在、账号是否有权限由方舟校验，接口错误会显示在页面中。

依据：[虚拟人像库](https://docs.volcengine.com/docs/ark/avatar-library?lang=zh)、[使用预置虚拟人像](https://docs.volcengine.com/docs/ark/seedance-portrait-asset-guide?lang=zh)。

## 本地数据

API Key 默认只保存在当前标签页的会话存储；勾选「记住」后保存在浏览器 localStorage，可在配置窗口清除。服务端仅随请求转发密钥，不将密钥写入文件或日志。

提示词草稿与任务记录保存在本浏览器；附件不持久保存。图片和图层记录只保存结果 URL、提示词和参数，最多保留最近 100 条，不保存 Base64 或本地文件；图片生成链接 24 小时内有效，建议及时下载。任务查询上限为 30 分钟，超时后可手动恢复查询。视频链接可能失效，建议生成完成后及时下载。下载入口打开模型原文件，可使用浏览器播放器菜单保存。

## 视频文件上传配置

1. 在火山引擎 TOS 创建私有 Bucket，记下所在区域（例如 `cn-beijing`）。
2. 在「API 配置 → 视频文件上传」填入 Bucket、区域、火山引擎 Access Key ID 和 Secret Access Key。这与方舟 API Key 是不同的密钥。使用对目标 Bucket 具有 `tos:PutObject`、`tos:GetObject`、`tos:PutObjectAcl` 权限的访问密钥。
3. 选择视频后可在素材列表播放预览。点击「生成视频」时先上传到该 Bucket 的 `seedance-reference/` 前缀，再把有效期 24 小时的签名链接提交给模型。Bucket 无需公开，浏览器无需配置 TOS CORS。

存储密钥仅保存在当前标签页 sessionStorage，与「记住 API Key」独立；清除配置同时清除两类密钥。服务端不持久化或记录密钥，上传时使用临时文件，处理结束即移除。TOS 上传失败时不提交生成；上传成功而生成失败时，在当前页面、配置相同且签名仍有至少一小时有效期的情况下复用已上传文件。

上传会产生 TOS 存储和访问费用。移除附件、清空创作或关闭页面不会删除 TOS 中的对象，以免影响已提交任务读取；可为 `seedance-reference/` 设置生命周期规则（建议至少保留 2 天），或确认任务结束后自行清理。

官方生成接口的视频输入只接受 URL / asset ID，不能直接使用视频 Base64 或 Files API 的文件 ID。配置上传存储后，工作台会自动完成文件到临时链接的转换。

## 服务器部署（多人使用）

后端为无状态 FastAPI 服务：不保存用户 API Key、作品或任务，多个用户同时访问时各自携带自己的 Key 并发生成。默认仍只监听 `127.0.0.1`，个人本机使用无需任何额外配置。

生产环境建议：Next.js 对外提供页面并反代 `/api/*`，FastAPI 只在内网监听。

```bash
# 后端：多进程（也可用 systemd / supervisor 托管）
cd create-platform-backend
../.venv/bin/python -m uvicorn server:app --host 127.0.0.1 --port 8875 --workers 4

# 前端：构建后启动（在项目根目录）
cd ../create-platform-frontend
pnpm install --frozen-lockfile && pnpm build
SEEDANCE_BACKEND_URL=http://127.0.0.1:8875 STUDIO_ACCESS_TOKEN=<随机令牌> pnpm start
```

后端环境变量（均可写入 `.env`）：

| 变量 | 默认值 | 说明 |
| --- | --- | --- |
| `ARK_API_KEY` | 空 | 服务端共享 Key。仅当用户未在页面配置 Key 且显式选择使用时生效，由服务端随请求转发，不落盘、不记日志。 |
| `ARK_BASE_URL` | `https://ark.cn-beijing.volces.com/api/v3` | 默认方舟地址，页面可覆盖。 |
| `SEEDANCE_MODEL` / `SEEDREAM_MODEL` | `doubao-seedance-2-5-260628` / `doubao-seedream-5-5-261028` | 默认模型，页面可覆盖。 |
| `STUDIO_HOST` / `STUDIO_PORT` | `127.0.0.1` / `8875` | 监听地址与端口，也可用 `--host` / `--port`。 |
| `STUDIO_ACCESS_TOKEN` | 空 | 设置后除 `/api/health` 外都要求 `X-Studio-Token`；Next.js 侧配置同名变量即可自动注入。 |
| `STUDIO_CORS_ORIGINS` | 空 | 逗号分隔的来源白名单。前后端同源（经 Next.js 代理）时留空即可。 |
| `STUDIO_ALLOW_SERVER_KEY` | `1` | 设为 `0` 关闭服务端共享 Key，强制每位用户填写自己的 Key，`/api/config` 的 `hasKey` 会变为 `false`。 |

反向代理注意事项：

- 图片生成同步返回，`proxy_read_timeout` 需 ≥ 300 秒（视频创建/查询为 80 秒）。
- 视频上传最大 200 MB，需将 `client_max_body_size` 调至 210 MB 以上（Nginx 默认 1 MB）。
- 探活使用 `GET /api/health`，无需 Key 与访问令牌。
- 访问令牌只保护后端接口，不等于用户体系：如需按人计量或追究责任，请在反向代理层接入公司登录 / 网关。

本仓库不包含多人账户体系与云端作品存储；作品记录仍保存在各用户自己的浏览器中。

## 文件

- `create-platform-frontend/`：Next.js 前端（入口选择页、视频创作、图片生成、图层分离、我的作品、API 配置）
- `create-platform-backend/`：FastAPI 后端目录
  - `server.py`：后端入口，负责路由、鉴权配置、视频上传与 `/api/config`、`/api/health`
  - `server_tool/`：后端工具包（参数校验、上游请求转发、统一响应与 .env 读取）
  - `video_upload.py`：视频容器初检、TOS 私有上传与临时链接
  - `wen_tts_tool/`：Qwen TTS 语音合成客户端（DashScope WebSocket）
  - `doubao_tts_tool/`：豆包语音合成 2.0 客户端（火山引擎 HTTP 单向流式）
  - `doubao_tts3_tool/`：豆包语音合成 3.0 客户端（火山引擎 HTTP 单向流式，JSONL 事件）
  - `seedream_tool/`：Seedream 命令行工具包（独立于前端）
  - `requirements.txt`：后端依赖（fastapi / uvicorn / httpx / tos）

## 接口依据与验证

- [Seedance 2.5 官方教程](https://docs.volcengine.com/docs/ark/seedance-2-5)
- [创建视频生成任务 API](https://docs.volcengine.com/docs/ark/create-video-generation-task-api)
- [Seedream 5.5](https://ark.volcengine.com/region:cn-beijing/docs/seedream-5-5)
- [图片生成 API](https://ark.volcengine.com/region:cn-beijing/docs/image-generation-api)
- [TOS 预签名 URL](https://www.volcengine.com/docs/6349/135725?lang=zh)

采用 `POST /api/v3/contents/generations/tasks` 创建视频任务，通过 `GET /api/v3/contents/generations/tasks/{id}` 查询；图片使用 `POST /api/v3/images/generations` 同步返回。

可用 `curl` 验证 `/api/config`、`/api/health` 与 Next.js 代理；未使用真实 TOS 密钥或 API Key，未执行云端上传或付费生成验证。
