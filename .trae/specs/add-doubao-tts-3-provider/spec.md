# 语音合成接入豆包 3.0（HTTP 单向流式）Spec

## Why

当前语音合成支持 Qwen TTS 与豆包 2.0，但火山引擎已提供豆包语音合成模型 3.0 的 HTTP 单向流式接口（`seed-tts-3-0-http-streaming`），音色质量与表达能力更强。需要新增 3.0 服务商，并把 API Key、接口地址、模型、默认音色与音色预设统一放到 `.env`，页面可直接切换使用。

参考文档：
- 接口：`https://docs.volcengine.com/docs/doubao-voice/seed-tts-3-0-http-streaming?lang=zh`
- 音色：`https://docs.volcengine.com/docs/doubao-voice/voice-list-3-0-1?lang=zh`

## What Changes

- 新增后端包 `create-platform-backend/doubao_tts3_tool/`（`__init__.py` + `client.py` + `tests/test_client.py`），实现豆包 3.0 HTTP 单向流式合成。
- `create-platform-backend/.env` 新增 `DOUBAO_TTS3_*` 配置项，其中 `DOUBAO_TTS3_VOICES` 以文本形式维护音色预设（音色与 API 都放在 `.env`）。
- `create-platform-backend/server.py` 的 `TTS_PROVIDERS` 注册新服务商 `doubao3`（展示名「豆包语音合成 3.0」），`GET /api/config` 增加 3.0 相关字段。
- 前端 `TtsProvider` 增加 `doubao3`；设置弹窗「API 配置 → 语音合成」增加 3.0 的 Key / 模型 / 默认音色；`/audio` 页面服务商下拉变为三项并按 3.0 展示音色与密钥提示。
- 首页与 README 同步补充 3.0 说明。
- 不修改现有 Qwen、豆包 2.0 的行为与配置键名。

## Impact

- Affected specs: `add-doubao-tts-provider`（现有服务商机制基线）、`add-tts-voice-studio`（页面基线）
- Affected code:
  - `create-platform-backend/doubao_tts3_tool/`（新增）
  - `create-platform-backend/server.py`、`create-platform-backend/.env`
  - `create-platform-frontend/lib/types.ts`、`lib/constants.ts`、`lib/storage.ts`、`lib/api-client.ts`
  - `create-platform-frontend/hooks/use-studio-config.tsx`
  - `create-platform-frontend/components/settings/settings-dialog.tsx`
  - `create-platform-frontend/components/audio/audio-studio.tsx`
  - `create-platform-frontend/app/page.tsx`
  - `README.md`

## ADDED Requirements

### Requirement: 豆包 3.0 语音合成客户端

系统 SHALL 在独立包 `doubao_tts3_tool` 中实现豆包语音合成 3.0，浏览器不接触 3.0 的 API Key。

- 请求：`POST {DOUBAO_TTS3_ENDPOINT}`，默认模板为 `https://voice.cn-beijing.volces.com/api/v3/text-to-speech/{voice_id}/streaming`，其中 `{voice_id}` 替换为 URL 编码后的音色 ID。
- 请求头：`X-Api-Key`（必填）、`Content-Type: application/json`、`X-Request-Id`（每次随机 UUID）。
- 请求体：`{"text": ..., "model_id": ..., "language_code": ..., "output_format": {"format": "mp3", "sample_rate": 24000, "bit_rate": 64000}, "voice_settings": {"speed": ..., "volume": ...}}`；`model_id` 取请求中的 `model`，缺省用 `.env` 的 `DOUBAO_TTS3_MODEL`；`language_code` 缺省用 `.env` 的 `DOUBAO_TTS3_LANGUAGE_CODE`。
- 响应为 JSONL，按行解析，以顶层 `event` 区分事件：
  - `ready`：忽略，继续读取。
  - `audio`：`audio` 字段为 base64，解码后按顺序拼接。
  - `final`：`is_final` 为 true 或 `reason` 为 `TTS_STREAM_FINAL_REASON_CLOSED` 时结束接收。
  - `error`：提取 `error` 中的 `message` / `code` 作为错误信息，返回 502。
  - 无法解析的行忽略；流结束仍有音频则返回已聚合音频。
- 参数映射：页面语速 `rate ∈ [0.5, 2.0]` 直接作为 `voice_settings.speed`；页面音量 `volume ∈ [0, 100]` 映射为 `voice_settings.volume = clamp(volume / 50, 0.5, 2.0)`（`50 → 1.0`）。
- 校验：文本 1–2000 字符；音色与模型 ID 满足 `[A-Za-z0-9_.-]{1,64}`；`rate` 0.5–2.0；`volume` 0–100 整数；拒绝未知字段。
- 未配置 Key 返回 503；上游失败、`error` 事件或空音频返回 502；不记录文本、音色或密钥。

#### Scenario: 成功合成
- **WHEN** 用户在「豆包语音合成 3.0」下提交合法文本与音色
- **THEN** 后端逐行读取 JSONL，拼接 `audio` 事件的 base64 分片，返回 `Content-Type: audio/mpeg` 的 MP3 字节与 `Cache-Control: no-store`

#### Scenario: 未配置 3.0 Key
- **WHEN** `.env` 无 `DOUBAO_TTS3_API_KEY` 且页面未填写 3.0 Key
- **THEN** 生成返回 503，提示在「API 配置 → 语音合成」填写豆包 3.0 API Key 或配置 `DOUBAO_TTS3_API_KEY`

#### Scenario: 上游 error 事件
- **WHEN** 3.0 接口返回非 2xx 或 JSONL 中出现 `error` 事件
- **THEN** 后端返回 502，错误信息包含上游 `error.message`（无 message 时带 `error.code`），不包含请求文本与密钥

### Requirement: 3.0 服务商注册

系统 SHALL 在 `TTS_PROVIDERS` 中注册 `doubao3`，展示名为「豆包语音合成 3.0」，`TTS_PROVIDER=doubao3` 时作为服务端默认服务商；`GET /api/audio/config?provider=doubao3` 返回 3.0 的音色预设、默认模型与默认音色。

#### Scenario: 默认服务商为 3.0
- **WHEN** `.env` 设置 `TTS_PROVIDER=doubao3` 且页面未选择服务商
- **THEN** `GET /api/config` 返回 `ttsProvider: "doubao3"`，语音合成页面首次加载即使用豆包 3.0

#### Scenario: 未知服务商
- **WHEN** 请求携带的 `provider` 不属于 `qwen` / `doubao` / `doubao3`
- **THEN** 后端返回 400，不发起任何第三方合成请求

### Requirement: 3.0 环境变量

`create-platform-backend/.env` SHALL 增加以下配置（键名固定）：

| 变量 | 默认值 | 说明 |
| --- | --- | --- |
| `DOUBAO_TTS3_API_KEY` | 空 | 火山引擎 3.0 语音合成 API Key，未配置时 3.0 合成返回 503 |
| `DOUBAO_TTS3_ENDPOINT` | `https://voice.cn-beijing.volces.com/api/v3/text-to-speech/{voice_id}/streaming` | 合成接口模板，`{voice_id}` 会被替换 |
| `DOUBAO_TTS3_MODEL` | `doubao-seed-tts-3.0` | 模型 ID（请求体 `model_id`） |
| `DOUBAO_TTS3_SPEAKER` | `multi_female_tuanzi_v3_uranus_bigtts` | 默认音色（`voice_id`） |
| `DOUBAO_TTS3_LANGUAGE_CODE` | `zh` | 语种代码（请求体 `language_code`），中文用 `zh`，方言用 `zh-CN-x-*` |
| `DOUBAO_TTS3_VOICES` | 内置预设 | 音色列表，格式 `音色ID\|显示名`，多项以英文逗号分隔；缺省或解析失败时回退到内置预设 |

`DOUBAO_TTS3_VOICES` 默认值 SHALL 至少包含《豆包语音合成模型 3.0 音色列表》中的常用音色，例如：

```
multi_female_tuanzi_v3_uranus_bigtts|团子 3.0 · 女声（默认）,multi_male_taocheng_v3_uranus_bigtts|小天 3.0 · 男声,multi_male_m191_v3_uranus_bigtts|云舟 3.0 · 男声,multi_female_zhixingnv_v3_uranus_bigtts|知性女声 3.0,multi_female_wenrouxiaoya_v3_uranus_bigtts|温柔小雅 3.0,multi_female_vv_xi_v3_uranus_bigtts|Vivi 3.0 · 女声,multi_female_xiaohe_taiwan_v3_uranus_bigtts|小何 3.0 · 女声,multi_male_qingcang_v3_uranus_bigtts|擎苍 3.0 · 男声
```

#### Scenario: 读取 3.0 配置
- **WHEN** 请求 `GET /api/audio/config?provider=doubao3`
- **THEN** 返回的 `model` / `voice` / `voices` 与 `.env` 中 `DOUBAO_TTS3_MODEL` / `DOUBAO_TTS3_SPEAKER` / `DOUBAO_TTS3_VOICES` 一致（未设置时使用默认值）

### Requirement: 前端按服务商展示 3.0

前端 SHALL 在服务商选择中提供「豆包语音合成 3.0」：

- 设置弹窗「语音合成」分类的服务商下拉增加 3.0；选中后在原 2.0 字段之外展示 3.0 的 API Key / 模型（可选）/ 默认音色，与前两组配置互不覆盖，并随 `StudioConfig` 持久化。
- `/audio` 页面服务商下拉增加 3.0，切换后重新拉取 `GET /api/audio/config?provider=doubao3`，音色预设、默认音色与密钥提示同步切换。
- 未配置密钥提示中的 `.env` 变量名按服务商区分，3.0 为 `DOUBAO_TTS3_API_KEY`；生成请求的 `provider` 为 `doubao3`。
- 首页第三张卡片与侧边导航体现「Qwen / 豆包 TTS」可选（不写死版本号）。

#### Scenario: 切换到 3.0
- **WHEN** 用户在语音合成页面把服务商切换为「豆包语音合成 3.0」
- **THEN** Badge、说明、音色下拉与密钥提示变为 3.0 内容，且生成请求携带 `provider: "doubao3"`

## MODIFIED Requirements

### Requirement: GET /api/config

在原有响应基础上增加 3.0 字段，其余字段语义不变：

```json
{
  "ttsProvider": "doubao3",
  "hasDoubao3Key": true,
  "doubao3Model": "doubao-seed-tts-3.0",
  "doubao3Speaker": "multi_female_tuanzi_v3_uranus_bigtts"
}
```

### Requirement: GET /api/audio/config

`providers` 增加 `{ "id": "doubao3", "label": "豆包语音合成 3.0" }`；按 `provider` 返回对应服务商的 `hasKey` / `model` / `voice` / `voices` / `textLimit` / `rate` / `volume`，3.0 的 `volume` 仍为页面 0–100，由后端映射到倍率。

### Requirement: POST /api/audio/speech

`provider` 可选值扩展为 `qwen` / `doubao` / `doubao3`；`X-TTS-Key` 继续用于传递用户自填 Key，后端按 `provider` 选择对应工具包校验与合成，超时 120 秒返回 504，响应仍为 `audio/mpeg`。
