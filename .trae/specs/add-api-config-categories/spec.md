# API 配置页分类化 Spec

## Why
当前「API 配置」弹窗是单页平铺表单：视频模型、图片模型、API 地址、TOS 配置混在一起，且语音合成（TTS）的 Key 与模型只能在服务端 `.env` 中修改。用户希望在配置页按「视频模型 / 图像模型 / TTS 模型 / TOS 桶配置」等分类分别配置各自的 Key 与参数。

## What Changes
- 配置弹窗改为左侧分类导航 + 右侧表单布局，分类为：通用（API 地址与方舟 Key）、视频模型、图像模型、语音合成（TTS）、TOS 存储。
- 每个分类展示「已配置 / 未配置」状态标记；校验失败时自动切换到出错分类，并就近展示错误。
- 新增 TTS 配置项：DashScope API Key、TTS 模型、默认音色；留空时回退到服务端 `.env`（`DASHSCOPE_API_KEY` / `TTS_MODEL` / `TTS_VOICE`）。
- 语音合成请求支持携带用户填写的 TTS Key 与模型（新增请求头 `X-TTS-Key`，请求体新增可选 `model`）。
- 服务端 `/api/config` 增加 `hasTtsKey`、`ttsModel`、`ttsVoice` 默认值（不回传任何 Key）。
- 前端 Next.js 代理转发 `x-tts-key` 请求头；后端 CORS 允许该请求头。

## Impact
- Affected specs: API 配置（settings）、语音合成（audio）
- Affected code:
  - `create-platform-frontend/lib/types.ts`、`lib/storage.ts`、`lib/constants.ts`、`lib/api-client.ts`
  - `create-platform-frontend/hooks/use-studio-config.tsx`
  - `create-platform-frontend/components/settings/settings-dialog.tsx`
  - `create-platform-frontend/components/audio/audio-studio.tsx`
  - `create-platform-frontend/app/api/[...path]/route.ts`
  - `server.py`、`tts_tool/client.py`
  - `test_api.py`、`tts_tool/tests/test_client.py`

## ADDED Requirements

### Requirement: 配置分类导航
系统 SHALL 在「API 配置」弹窗中以分类导航组织配置项，分类至少包含：通用、视频模型、图像模型、语音合成、TOS 存储。

#### Scenario: 切换分类
- **WHEN** 用户点击左侧「语音合成」分类
- **THEN** 右侧仅展示 TTS Key、TTS 模型、默认音色三个配置项，其他分类的已填内容保持不变

#### Scenario: 窄屏显示
- **WHEN** 视口宽度小于 `sm` 断点
- **THEN** 分类导航变为顶部可横向滚动的分类条，表单仍可正常操作

### Requirement: TTS 配置项
系统 SHALL 支持在配置页填写 DashScope API Key、TTS 模型与默认音色，并按与其他配置一致的「记住 Key」策略持久化。

#### Scenario: 填写 TTS Key
- **WHEN** 用户填写 DashScope API Key 并保存
- **THEN** 语音合成请求携带该 Key（请求头 `X-TTS-Key`）与填写的模型（请求体 `model`）

#### Scenario: 留空回退服务端默认值
- **WHEN** 用户未填写 TTS Key 或模型
- **THEN** 后端使用 `.env` 中的 `DASHSCOPE_API_KEY` / `TTS_MODEL` 作为默认值，行为与改动前一致

#### Scenario: 默认音色生效
- **WHEN** 用户配置了默认音色并进入语音合成页面
- **THEN** 音色选择默认选中该音色（不在预设列表时作为自定义音色展示）

### Requirement: 服务端 TTS 配置默认值
系统 SHALL 在 `GET /api/config` 中返回 `hasTtsKey`、`ttsModel`、`ttsVoice`，且不得返回任何 Key 明文。

#### Scenario: 查询默认值
- **WHEN** 前端读取 `/api/config`
- **THEN** 可据此展示 TTS 模型/音色占位符与「服务端已配置 Key」提示

### Requirement: TTS Key 校验
系统 SHALL 校验请求头 `X-TTS-Key` 的格式（可打印 ASCII，长度 1–200），非法时返回 400。

#### Scenario: 非法 Key
- **WHEN** 请求头 `X-TTS-Key` 含非 ASCII 字符或超长
- **THEN** 接口返回 400 与中文错误消息，且不发起上游调用

## MODIFIED Requirements

### Requirement: 配置保存与校验
原有「API 地址 / 视频模型 / 图片模型 / TOS 配置」校验规则保持不变；新增错误分类归属，校验失败时自动定位到对应分类并以 `role="alert"` 展示错误。

### Requirement: 清除配置
「清除配置」SHALL 同时清除 TTS 配置并恢复服务端默认值。

## REMOVED Requirements
无。
