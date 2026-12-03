# 语音合成支持豆包 2.0 服务商 Spec

## Why

当前「语音合成」只能使用 Qwen TTS（阿里云百炼 DashScope），用户无法切换到火山引擎的豆包语音合成大模型 2.0。需要把 TTS 服务商做成可配置选项：`.env` 提供默认值，配置弹窗中可切换，页面按所选服务商展示名称、音色与密钥说明；同时把后端原来的 `tts_tool` 更名为 `wen_tts_tool`，豆包实现放入独立的 `doubao_tts_tool`。

## What Changes

- **BREAKING**：后端包 `create-platform-backend/tts_tool/` 重命名为 `wen_tts_tool/`（含 `__init__.py`、`client.py`、`tests/`），导入路径同步更新。
- 新增后端包 `create-platform-backend/doubao_tts_tool/`，封装豆包语音合成大模型 2.0 的 HTTP Chunked 单向流式接口（`https://openspeech.bytedance.com/api/v3/tts/unidirectional`）。
- `create-platform-backend/.env` 增加豆包 TTS 配置项与默认服务商 `TTS_PROVIDER`（`qwen` / `doubao`），Qwen 原有变量保持不变。
- `server.py` 按 `provider` 分发到 `wen_tts_tool` / `doubao_tts_tool`；`GET /api/config`、`GET /api/audio/config`、`POST /api/audio/speech` 扩展服务商信息。
- 前端：`StudioConfig` / `ServerDefaults` / `AudioConfig` 增加服务商相关字段；设置弹窗「API 配置 → 语音合成」增加服务商选择与豆包密钥/模型/音色字段；`/audio` 页面增加服务商切换并按所选服务商展示名称、音色预设与密钥提示。
- 首页与侧边导航中原本写死「Qwen TTS」的展示名称改为体现可选服务商。
- README 补充豆包 TTS 的环境变量、接口契约与服务商切换说明。

## Impact

- Affected specs: `add-tts-voice-studio`（基线）、`add-api-config-categories`（配置分类基线）
- Affected code:
  - `create-platform-backend/tts_tool/` → `create-platform-backend/wen_tts_tool/`（重命名）
  - `create-platform-backend/doubao_tts_tool/`（新增）
  - `create-platform-backend/server.py`、`create-platform-backend/.env`、`create-platform-backend/requirements.txt`（仅注释）
  - `create-platform-frontend/lib/types.ts`、`lib/constants.ts`、`lib/storage.ts`、`lib/api-client.ts`
  - `create-platform-frontend/hooks/use-studio-config.tsx`
  - `create-platform-frontend/components/settings/settings-dialog.tsx`
  - `create-platform-frontend/components/audio/audio-studio.tsx`
  - `create-platform-frontend/app/page.tsx`
  - `README.md`

## ADDED Requirements

### Requirement: 可配置的语音合成服务商

系统 SHALL 支持 `qwen`（Qwen TTS）与 `doubao`（豆包语音合成大模型 2.0）两种服务商，服务端默认值来自 `.env` 的 `TTS_PROVIDER`，未设置时为 `qwen`；用户可在配置弹窗与语音合成页面切换。

#### Scenario: 服务端默认服务商
- **WHEN** `.env` 中设置 `TTS_PROVIDER=doubao` 且未在页面选择服务商
- **THEN** `GET /api/config` 返回 `ttsProvider: "doubao"`，语音合成页面首次加载即使用豆包服务商

#### Scenario: 未知服务商
- **WHEN** 请求携带 `provider` 且不属于 `qwen` / `doubao`
- **THEN** 后端返回 400，不发起任何第三方合成请求

### Requirement: 豆包语音合成客户端

系统 SHALL 在独立包 `doubao_tts_tool` 中实现豆包 2.0 合成，浏览器不接触豆包 API Key。

- 请求：`POST https://openspeech.bytedance.com/api/v3/tts/unidirectional`，Header 含 `X-Api-Key`（必填）、`X-Api-Resource-Id`（默认 `seed-tts-2.0`）、`X-Api-Request-Id`（每次随机 UUID）、`Content-Type: application/json`、`Accept: application/json`。
- 请求体：`{"req_params": {"text": ..., "speaker": ..., "audio_params": {"format": "mp3", "sample_rate": 24000, "speech_rate": ..., "loudness_rate": ...}}}`；`model` 仅在用户填写（复刻音色）时加入 `req_params`。
- 响应：逐行 JSON。`code == 0` 的分片 `data` 为 base64 音频追加拼接；`code == 20000000` 表示合成结束；其他 `code` 视为失败并带上游 `message`。
- 参数映射：页面语速 `rate ∈ [0.5, 2.0]` → `speech_rate = clamp(round((rate - 1) * 100), -50, 100)`；页面音量 `volume ∈ [0, 100]` → `loudness_rate = clamp(volume - 50, -50, 100)`。
- 文本上限 2000 字符；音色 ID 规则与 Qwen 一致（`[A-Za-z0-9_.-]{1,64}`）。
- 未配置 Key 返回 503；上游失败/空音频返回 502；不记录文本、音色或密钥。

#### Scenario: 成功合成
- **WHEN** 用户在豆包服务商下提交合法文本与音色
- **THEN** 后端流式聚合音频分片，返回 `Content-Type: audio/mpeg` 的 MP3 字节与 `Cache-Control: no-store`

#### Scenario: 未配置豆包 Key
- **WHEN** `.env` 无 `DOUBAO_TTS_API_KEY` 且页面未填写豆包 Key
- **THEN** 生成返回 503，并提示在「API 配置 → 语音合成」填写豆包 API Key 或配置 `DOUBAO_TTS_API_KEY`

#### Scenario: 上游报错
- **WHEN** 豆包接口返回非 0 且非 `20000000` 的 `code`
- **THEN** 后端返回 502，错误信息包含上游 `message`（不含请求文本与密钥）

### Requirement: 服务商相关环境变量

`create-platform-backend/.env` SHALL 增加以下配置（键名固定）：

| 变量 | 默认值 | 说明 |
| --- | --- | --- |
| `TTS_PROVIDER` | `qwen` | 默认服务商，`qwen` 或 `doubao` |
| `DOUBAO_TTS_API_KEY` | 空 | 火山引擎语音合成 API Key，未配置时豆包合成返回 503 |
| `DOUBAO_TTS_ENDPOINT` | `https://openspeech.bytedance.com/api/v3/tts/unidirectional` | 合成接口地址 |
| `DOUBAO_TTS_RESOURCE_ID` | `seed-tts-2.0` | 资源 ID（音色复刻用 `seed-icl-2.0`） |
| `DOUBAO_TTS_MODEL` | `seed-tts-2.0-standard` | 复刻音色时可覆盖 |
| `DOUBAO_TTS_SPEAKER` | `zh_female_vv_uranus_bigtts` | 默认音色，页面可覆盖 |

#### Scenario: 读取默认值
- **WHEN** 后端启动并请求 `GET /api/audio/config?provider=doubao`
- **THEN** 返回的 `model` / `voice` 来自上述环境变量（未设置时使用默认值），且 `voices` 为 2.0 音色预设

### Requirement: 前端按服务商展示

前端 SHALL 按当前所选服务商展示名称、音色与密钥提示：

- 语音合成页面标题旁的 Badge 展示当前服务商名称（`Qwen TTS` / `豆包语音合成 2.0`），说明文案随之变化。
- 「合成参数」卡片增加服务商下拉，切换后重新拉取 `GET /api/audio/config?provider=`，音色预设、默认音色、密钥提示随之切换，并持久化到 `StudioConfig.ttsProvider`。
- 设置弹窗「语音合成」分类增加服务商选择；选中 Qwen 时展示 DashScope Key / TTS 模型 / 默认音色，选中豆包时展示豆包 API Key / 模型（可选）/ 默认音色，两组值互不覆盖。
- 未配置密钥的提示文案与 `.env` 变量名按服务商区分（`DASHSCOPE_API_KEY` / `DOUBAO_TTS_API_KEY`）。

#### Scenario: 切换到豆包
- **WHEN** 用户在语音合成页面把服务商从 `Qwen TTS` 切换为 `豆包语音合成 2.0`
- **THEN** Badge、说明、音色下拉与密钥提示变为豆包对应内容，且生成请求的 `provider` 为 `doubao`

#### Scenario: 首页与导航名称
- **WHEN** 用户查看首页第三张卡片与侧边导航
- **THEN** 语音合成条目不再只写「Qwen TTS」，而是体现「Qwen / 豆包 TTS」可选

## MODIFIED Requirements

### Requirement: GET /api/audio/config

在原有响应基础上增加服务商字段，并按 `provider` 查询参数返回对应服务商的扁平配置；未知 `provider` 返回 400。

```json
{
  "provider": "doubao",
  "providers": [
    { "id": "qwen", "label": "Qwen TTS" },
    { "id": "doubao", "label": "豆包语音合成 2.0" }
  ],
  "hasKey": true,
  "model": "seed-tts-2.0-standard",
  "voice": "zh_female_vv_uranus_bigtts",
  "voices": [{ "value": "zh_female_vv_uranus_bigtts", "label": "Vivi 2.0 · 女声（默认）" }],
  "textLimit": 2000,
  "rate": { "min": 0.5, "max": 2, "step": 0.1, "default": 1 },
  "volume": { "min": 0, "max": 100, "step": 1, "default": 50 }
}
```

### Requirement: POST /api/audio/speech

请求体增加可选 `provider`（缺省用服务端 `TTS_PROVIDER`），其余字段保持 `text` / `voice` / `rate` / `volume` / `model`；`X-TTS-Key` 请求头继续用于传递用户自填的服务商 Key。后端按 `provider` 选择对应工具包校验与合成，超时 120 秒返回 504。

### Requirement: GET /api/config

返回增加 `ttsProvider`（服务端默认服务商）、`hasDoubaoKey`、`doubaoModel`、`doubaoSpeaker`；`hasTtsKey` 继续表示 Qwen TTS 在服务端是否已配置 Key。
