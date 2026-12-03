# Seedream 独立调用工具 Spec

## Why
`server.py` 里的 Seedream 能力（参数校验 + 上游转发）与网页服务、本机鉴权、静态文件服务耦合，Agent 无法直接复用。将其抽取为独立的、零依赖的命令行工具与 Python 包，Agent 可以用一条命令生成图片或拆分图层，并得到稳定的 JSON 结果。

## What Changes
- 新增独立目录 `seedream_tool/`，包含可导入的 Python 包与命令行入口，不修改现有 `server.py`、前端与测试。
- 将 `server.py` 中图片生成 / 图层拆分的校验规则与上游调用逻辑迁移进包内，行为保持一致（白名单字段、尺寸与格式规则、30 MB 单图限制、64 MB 请求上限、300 秒超时、密钥脱敏）。
- 新增面向 Agent 的调用面：稳定的 stdout JSON、明确的退出码、`describe` 自描述命令、`--dry-run` 免计费预检、本地图片自动转 Base64、可选结果下载。
- 新增 `seedream_tool/README.md`，说明配置、两种调用方式、参数、返回结构、退出码与 Agent 接入建议。
- 新增标准库 `unittest` 测试，使用模拟上游，不发起真实付费请求。

## Impact
- Affected specs: 无（新增能力，不改动已完成的 `add-seedream-studio`）
- Affected code: 新增 `seedream_tool/`（`__init__.py`、`client.py`、`cli.py`、`__main__.py`、`README.md`、`tests/`）；`server.py` 仅作为逻辑来源，不做改动

## ADDED Requirements

### Requirement: 独立 Seedream 客户端
系统 SHALL 在 `seedream_tool` 包中提供 `generate_image` 与 `decompose_layers` 两个函数，仅依赖 Python 标准库，直接调用方舟 `POST /images/generations`。

#### Scenario: 文生图
- **WHEN** 调用 `generate_image(prompt="一朵云")`
- **THEN** 返回包含图片 URL、尺寸与格式的结构化结果，请求携带 `response_format=url`

#### Scenario: 参考图生图
- **WHEN** 传入 1–10 张本地文件路径或 HTTP(S) 链接
- **THEN** 本地文件按扩展名转为对应 MIME 的 data URL，单张超过 30 MB 或数量超过 10 张时在发请求前拒绝

#### Scenario: 图层拆分
- **WHEN** 调用 `decompose_layers(image=..., max_images=30, ocr=True)`
- **THEN** 请求固定 `layer_decomposition=true`、`output_format=png`，返回按 `z_index` 升序排列的图层与底图，并保留 `bounding_box` 与 `text_recognition`

### Requirement: 参数校验与安全约束
系统 SHALL 复用现有校验规则：未知字段拒绝、`response_format` 仅 `url`、尺寸仅 `1K/1.5K/2K`（图层额外允许 `auto`）或 921600–4624220 像素的 `宽x高`、透明背景强制 PNG、图层的 `max_images` 为 2–100 的整数。

#### Scenario: 非法参数
- **WHEN** 传入 `size="4K"` 或 `watermark="false"` 等非法值
- **THEN** 不发起上游请求，返回校验错误并以退出码 2 结束

#### Scenario: 密钥脱敏
- **WHEN** 上游错误信息中包含 API Key
- **THEN** 输出中的密钥被替换为 `[已隐藏]`

### Requirement: 命令行入口
系统 SHALL 提供 `python3 -m seedream_tool`，包含 `generate`、`layers`、`describe` 三个子命令。

#### Scenario: 生成图片
- **WHEN** 执行 `python3 -m seedream_tool generate --prompt "一盏台灯" --size 2K --out ./out`
- **THEN** stdout 输出单个 JSON 对象，`ok` 为 `true`，图片已下载到 `./out` 时给出 `local_path`

#### Scenario: 机器可读错误
- **WHEN** 未配置 API Key
- **THEN** stdout 输出 `{"ok": false, "error": {...}}`，退出码为 3，正常路径不向 stderr 输出非结构化内容

#### Scenario: 免计费预检
- **WHEN** 追加 `--dry-run`
- **THEN** 只输出将发送的请求体与配置摘要，不发起网络请求

#### Scenario: 能力自描述
- **WHEN** 执行 `python3 -m seedream_tool describe`
- **THEN** 输出包含子命令、参数、枚举值、默认值、环境变量与退出码的 JSON，Agent 可据此构造调用

### Requirement: 配置与结果落地
系统 SHALL 按 `命令行参数 > 环境变量 > 项目根 .env > 默认值` 的顺序解析 `ARK_API_KEY`、`ARK_BASE_URL`、`SEEDREAM_MODEL`。

#### Scenario: 使用 .env
- **WHEN** 项目根 `.env` 中已有 `ARK_API_KEY`
- **THEN** 无需额外参数即可调用，且密钥不会出现在输出中

#### Scenario: 链接 24 小时过期
- **WHEN** 指定 `--out`
- **THEN** 结果图片立即下载到本地并返回 `local_path`，避免链接过期后不可用

### Requirement: Agent 接入说明
系统 SHALL 在 `seedream_tool/README.md` 中给出可直接照抄的调用示例、返回字段表、退出码表、失败重试建议，并说明「先 `describe` → `--dry-run` 校验 → 正式调用」的推荐流程。

#### Scenario: Agent 按文档接入
- **WHEN** Agent 阅读 README 后调用
- **THEN** 可仅凭 JSON 输出判断成功与否、取得图片地址或本地路径，无需解析自然语言

### Requirement: 自动化验证
系统 SHALL 提供标准库 `unittest` 测试覆盖校验、请求体、错误分类与退出码。

#### Scenario: 默认测试
- **WHEN** 在 `seedream_tool` 目录执行 `python3 -m unittest discover -s tests`
- **THEN** 全部通过且不产生真实网络请求
