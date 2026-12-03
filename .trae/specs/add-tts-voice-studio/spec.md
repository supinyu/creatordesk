# 语音合成功能卡片 Spec

## Why

当前工作台只有视频与图片两种创作模式，缺少把文案变成可听语音的能力。需要新增「语音合成」模式：首页出现第三张功能卡片，进入后可以用 Qwen TTS 把文本合成为 MP3。合成逻辑独立成包（单独的文件夹），密钥与模型配置放进项目根目录 `.env`，浏览器不接触任何语音服务密钥。

## What Changes

- 新增后端包 `tts_tool/`（单独文件夹），封装阿里云 DashScope `SpeechSynthesizer` 调用：配置解析、参数校验、阻塞式合成转线程池执行，返回 MP3 字节。
- `.env` 新增语音合成配置项（`DASHSCOPE_API_KEY`、`DASHSCOPE_WS_URL`、`TTS_MODEL`、`TTS_VOICE`），`requirements.txt` 新增 `dashscope` 依赖。
- `server.py` 新增 `GET /api/audio/config`（默认模型/音色/可选音色/是否已配置 Key）与 `POST /api/audio/speech`（返回 `audio/mpeg` 字节流），沿用统一错误结构与可选访问令牌。
- 首页新增「语音合成」功能卡片，侧边导航新增「语音合成」入口，新增 `/audio` 页面：文本输入、音色选择（含自定义）、语速与音量调节、生成后会话内播放与下载。
- **BREAKING**：`/audio` 页面依赖服务端 `DASHSCOPE_API_KEY`，未配置时页面可用但生成会返回明确提示；不提供浏览器端填写 TTS Key 的入口。
- 更新根 `README.md`，补充语音合成的环境变量、接口与使用说明。

## Impact

- 受影响规格：`add-seedream-studio`（新增第三种创作模式，导航与首页布局扩展）、`migrate-fastapi-backend`（新增两个 `/api/audio/*` 路由，沿用其错误结构与访问控制）
- 受影响代码：
  - 新增 `tts_tool/__init__.py`、`tts_tool/client.py`、`tts_tool/tests/test_client.py`
  - `server.py`（新增路由与 `tts_tool` 调用）
  - `.env`、`requirements.txt`
  - `create-platform-frontend/lib/constants.ts`、`lib/types.ts`、`lib/api-client.ts`
  - `create-platform-frontend/app/globals.css`（新增 `--brand-audio` 色板）
  - `create-platform-frontend/app/page.tsx`、`components/home/mode-card.tsx`
  - `create-platform-frontend/components/app-shell.tsx`
  - 新增 `create-platform-frontend/app/(studio)/audio/page.tsx`、`components/audio/audio-studio.tsx`
  - `test_api.py`（新增语音合成路由测试）
  - `README.md`

## ADDED Requirements

### Requirement: 语音合成后端能力

系统 SHALL 在独立包 `tts_tool` 中实现 DashScope Qwen TTS 合成，并由 FastAPI 以 `/api/audio/*` 暴露，浏览器不接触 DashScope 密钥。

#### Scenario: 读取语音合成配置
- **WHEN** 客户端请求 `GET /api/audio/config`
- **THEN** 返回 `{"hasKey", "model", "voice", "voices", "textLimit", "rate", "volume"}`，其中 `hasKey` 表示服务端是否配置了 `DASHSCOPE_API_KEY`
- **AND** `model` / `voice` 来自 `.env`（未配置时回退到 `qwen-audio-3.1-tts-plus` / `longanhuan_v3.1`），`voices` 为预设音色列表
- **AND** 响应头包含 `Cache-Control: no-store`，且不返回任何密钥

#### Scenario: 合成语音
- **WHEN** 客户端提交 `POST /api/audio/speech`，请求体为 `{"text": "...", "voice": "...", "rate": 1.0, "volume": 50}`
- **THEN** 后端校验后调用 `tts_tool` 合成，成功返回 `Content-Type: audio/mpeg` 的 MP3 字节流与 `Cache-Control: no-store`
- **AND** `text` 去除首尾空白后需为 1–2000 字符；`voice` 需匹配 `[a-zA-Z0-9_.-]{1,64}`；`rate` 需在 0.5–2.0；`volume` 需为 0–100 的整数；缺省时使用 `.env` 默认音色与 `rate=1.0`、`volume=50`
- **AND** 合成在线程池中执行，不阻塞其他请求；以 120 秒为上限，超时返回 504
- **AND** 语音服务异常返回 502、未配置 Key 或未安装 SDK 返回 503，错误体统一为 `{"error": {"message": "中文提示"}}`
- **AND** 服务端不记录合成文本、音色与密钥

#### Scenario: 缺少依赖或密钥时的降级
- **WHEN** 未设置 `DASHSCOPE_API_KEY` 或运行环境未安装 `dashscope`
- **THEN** `GET /api/audio/config` 仍正常返回（`hasKey=false`），`server.py` 可正常启动
- **AND** `POST /api/audio/speech` 返回 503 并提示需要在 `.env` 配置 `DASHSCOPE_API_KEY` 或安装依赖

### Requirement: 首页语音合成卡片

系统 SHALL 在首页创作模式区域展示「语音合成」功能卡片，作为第三种模式入口。

#### Scenario: 查看首页卡片
- **WHEN** 用户打开首页
- **THEN** 视频、图片、语音合成三张卡片在同一网格中展示（窄屏单列、中等屏两列、宽屏三列）
- **AND** 语音卡片使用独立的强调色与 `AudioLines` 图标，标题、描述与三条要点与视频/图片卡片风格一致
- **AND** 点击卡片进入 `/audio`

### Requirement: 语音合成页面

系统 SHALL 提供 `/audio` 页面，让用户输入文本、选择音色与调节语速/音量，并试听与下载合成结果。

#### Scenario: 生成语音
- **WHEN** 用户输入非空文本并点击「开始合成」
- **THEN** 按钮进入加载态并禁止重复提交，成功后出现可播放的音频条与「下载 MP3」按钮
- **AND** 结果保存在当前会话内存中，刷新页面后清空，不写入 localStorage 的音频数据

#### Scenario: 参数与草稿
- **WHEN** 用户切换音色（预设下拉或自定义输入）、拖动语速（0.5–2.0）与音量（0–100）
- **THEN** 参数即时反映在界面并对下一次合成生效，非法值被限制在允许范围内
- **AND** 文本草稿按用户输入防抖写入 localStorage（键 `seedance.studio.audioDraft`），刷新后恢复

#### Scenario: 错误提示
- **WHEN** 合成失败（未配置 Key、超时、网络异常、文本超长）
- **THEN** 页面用现有 toast 组件展示后端返回的中文错误信息，不丢失已输入文本
- **AND** 文本为空或超过 2000 字符时，前端直接提示且不发请求

#### Scenario: 资源释放
- **WHEN** 用户离开 `/audio` 页面
- **THEN** 生成的 blob URL 被释放，不产生内存泄漏

## MODIFIED Requirements

### Requirement: 侧边导航

导航在原有「创作入口 / 视频创作 / 图片创作 / 我的作品」基础上新增「语音合成」（`/audio`），使用 `AudioLines` 图标与独立强调色；面包屑与移动端抽屉导航自动包含该项。

### Requirement: 创作入口布局

首页模式网格由两列扩展为三列（宽屏），原有视频与图片卡片的内容与跳转保持不变。

## REMOVED Requirements

### Requirement: 仅视频与图片两种模式

**Reason**: 新增语音合成模式后，「两种创作模式」的表述不再成立。
**Migration**: 首页与导航文案改为覆盖视频、图片、语音合成三种模式；旧的作品与任务数据不受影响。
