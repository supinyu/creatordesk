# seedream_tool

调用火山方舟 Seedream 接口生成图片、拆分图层，并把结果以**单个 JSON 输出到 stdout** 的零依赖命令行工具（仅用 Python 标准库，兼容 Python 3.9+）。

调用地址为 `POST {base_url}/images/generations`，默认基础地址 `https://ark.cn-beijing.volces.com/api/v3`，默认模型 `doubao-seedream-5-5-261028`。

## 目录结构

```
seedream_tool/
├── __init__.py        # 包导出（generate_image / decompose_layers / SeedreamError 等）
├── __main__.py        # python3 -m seedream_tool 入口
├── cli.py             # 参数解析、JSON 输出、退出码
├── client.py          # 配置解析、请求校验、HTTP 调用、结果下载
├── README.md          # 本文档
└── tests/             # 标准库 unittest，全部 mock 网络
    ├── test_client.py
    └── test_cli.py
```

运行测试（在 `seedream_tool/` 目录内，不产生真实请求）：

```bash
cd seedream_tool && python3 -m unittest discover -s tests -v
```

## 快速开始

### 1. 配置 API Key

二选一：

- 写入项目根目录的 `.env`（与本包同级的上层目录，工具会自动读取，不会修改 `os.environ`）：

  ```dotenv
  ARK_API_KEY=你的_API_Key
  # 可选
  ARK_BASE_URL=https://ark.cn-beijing.volces.com/api/v3
  SEEDREAM_MODEL=doubao-seedream-5-5-261028
  ```

- 或使用环境变量：

  ```bash
  export ARK_API_KEY=你的_API_Key
  ```

配置优先级：**命令行参数 > 环境变量 > 项目根目录 `.env` > 内置默认值**。

### 2. 查看能力清单（无需 Key、无网络请求）

```bash
python3 -m seedream_tool describe --pretty
```

预期输出（节选）：

```json
{
  "ok": true,
  "name": "seedream_tool",
  "version": "1.0.0",
  "description": "调用火山方舟 Seedream 生成图片或拆分图层，输出 JSON。",
  "env": {
    "ARK_API_KEY": "火山方舟 API Key（必填，也可写入项目根目录 .env）。",
    "ARK_BASE_URL": "API 基础地址，默认 https://ark.cn-beijing.volces.com/api/v3。",
    "SEEDREAM_MODEL": "默认图片模型，默认 doubao-seedream-5-5-261028。"
  },
  "defaults": {
    "base_url": "https://ark.cn-beijing.volces.com/api/v3",
    "model": "doubao-seedream-5-5-261028",
    "timeout": 300
  },
  "endpoint": "/images/generations",
  "exit_codes": { "0": "成功", "2": "参数/校验错误", "3": "配置错误（缺少 API Key）", "4": "上游接口错误", "5": "网络或超时" }
}
```

## 命令示例

以下命令均在项目根目录（`seedance2.5/`）执行。

### 文生图

```bash
python3 -m seedream_tool generate --prompt "一只橘猫坐在窗台上，晨光，胶片质感" --size 2K --out ./out
```

预期输出（节选，链接已省略）：

```json
{
  "ok": true,
  "command": "generate",
  "model": "doubao-seedream-5-5-261028",
  "images": [
    {
      "url": "https://ark-content-generation-cn-beijing.tos-cn-beijing.volces.com/.../xxxx.png?...",
      "size": "2K",
      "output_format": "png",
      "background": "auto",
      "local_path": "/Users/bytedance/Downloads/seedance2.5/out/seedream-1.png"
    }
  ]
}
```

未指定 `--out` 时，每个图片对象不含 `local_path` 字段，只返回 `url`。

### 参考图生图（本地文件）

`--image` 可重复传入（最多 10 张），支持本地路径或 HTTP(S) 链接；本地文件会自动转成 Base64 data URL。单张需 ≤ 30 MB。

```bash
python3 -m seedream_tool generate \
  --prompt "保持人物姿态，改成赛博朋克霓虹夜景" \
  --image ./assets/person.png \
  --image ./assets/style_ref.jpg \
  --size 2K \
  --out ./out
```

预期输出：

```json
{
  "ok": true,
  "command": "generate",
  "model": "doubao-seedream-5-5-261028",
  "images": [ { "url": "https://.../xxxx.png?...", "size": "2K", "output_format": "png", "background": "auto", "local_path": ".../out/seedream-1.png" } ]
}
```

### 透明背景 PNG

`--background transparent` 会强制 `output_format` 为 `png`。

```bash
python3 -m seedream_tool generate --prompt "一枚扁平风格的火箭图标，居中" --background transparent --size 1K --out ./out
```

预期输出：

```json
{
  "ok": true,
  "command": "generate",
  "model": "doubao-seedream-5-5-261028",
  "images": [ { "url": "https://.../xxxx.png?...", "size": "1K", "output_format": "png", "background": "transparent", "local_path": ".../out/seedream-1.png" } ]
}
```

### 图层拆分

`layers` 只接受单张 jpeg/png 图片，输出格式固定为 png。

```bash
python3 -m seedream_tool layers --image ./poster.png --max-images 30 --ocr --out ./layers
```

预期输出（节选）：

```json
{
  "ok": true,
  "command": "layers",
  "model": "doubao-seedream-5-5-261028",
  "base_image": {
    "is_base": true,
    "z_index": 0,
    "url": "https://.../base.png?...",
    "size": "auto",
    "name": "底图",
    "description": "海报整图",
    "bounding_box": null,
    "text_recognition": null,
    "local_path": "/Users/bytedance/Downloads/seedance2.5/layers/seedream-1.png"
  },
  "layers": [
    {
      "is_base": false,
      "z_index": 1,
      "url": "https://.../layer1.png?...",
      "size": "auto",
      "name": "标题文字",
      "description": "顶部主标题",
      "bounding_box": { "...": "..." },
      "text_recognition": { "...": "..." },
      "local_path": "/Users/bytedance/Downloads/seedance2.5/layers/seedream-2.png"
    }
  ]
}
```

`--out` 时文件命名为 `seedream-<序号>.<扩展名>`：底图序号为 1，图层从 2 开始。

### 预检（dry-run）

`--dry-run` 只做参数与配置校验并输出将要发送的请求体，**不发起任何网络请求**，也不需要可用 Key。

```bash
python3 -m seedream_tool generate --prompt "一只橘猫坐在窗台上，晨光" --size 2K --out ./out --dry-run --pretty
```

预期输出：

```json
{
  "ok": true,
  "command": "generate",
  "dry_run": true,
  "model": "doubao-seedream-5-5-261028",
  "base_url": "https://ark.cn-beijing.volces.com/api/v3",
  "endpoint": "/images/generations",
  "request": {
    "model": "doubao-seedream-5-5-261028",
    "response_format": "url",
    "prompt": "一只橘猫坐在窗台上，晨光",
    "size": "2K",
    "output_format": "png",
    "background": "auto",
    "watermark": false
  }
}
```

## 参数表

### 公共参数（`generate`、`layers` 均可用）

| 参数 | 类型 | 默认值 | 说明 |
| --- | --- | --- | --- |
| `--api-key` | string | 空（读 `ARK_API_KEY` / `.env`） | 火山方舟 API Key |
| `--base-url` | string | `https://ark.cn-beijing.volces.com/api/v3` | API 基础地址；必须是 `http(s)://` 完整地址，不能含账号密码、查询参数或锚点 |
| `--model` | string | `doubao-seedream-5-5-261028` | 图片模型 ID 或 Endpoint ID |
| `--timeout` | integer | `300` | 请求超时秒数 |
| `--out` | string | 无 | 下载结果图片到指定目录；不传则只返回链接 |
| `--dry-run` | boolean | `false` | 只输出请求体，不读取/不发送 API Key，不发起网络请求 |
| `--pretty` | boolean | `false` | 以两空格缩进输出 JSON |

### `generate`

| 参数 | 类型 | 必填 | 默认值 | 取值范围 / 说明 |
| --- | --- | --- | --- | --- |
| `--prompt` | string | 是 | — | 非空提示词 |
| `--image` | string（可重复） | 否 | 无 | 本地路径或 HTTP(S) 链接；最多 10 张，单张 ≤ 30 MB；支持 jpeg/png/webp/bmp/tiff/gif/heic/heif |
| `--size` | string | 否 | `2K` | `1K`、`1.5K`、`2K` 或 `宽x高`；自定义尺寸总像素需在 921600–4624220 之间，宽高比在 1/16–16 之间 |
| `--format` | string | 否 | `png` | `png` 或 `jpeg` |
| `--background` | string | 否 | `auto` | `auto`、`opaque`、`transparent`；`transparent` 时强制 png |
| `--watermark` / `--no-watermark` | boolean | 否 | `false` | 默认不加水印；需要水印时显式传 `--watermark` |

### `layers`

| 参数 | 类型 | 必填 | 默认值 | 取值范围 / 说明 |
| --- | --- | --- | --- | --- |
| `--image` | string | 是 | — | 待拆分图片，单张，仅支持 jpeg/png；本地路径或 HTTP(S) 链接 |
| `--prompt` | string | 否 | 无 | 可选拆分提示词；空字符串会被忽略 |
| `--size` | string | 否 | `auto` | `auto`、`1K`、`1.5K`、`2K`（不支持自定义宽x高） |
| `--max-images` | integer | 否 | `30` | 2–100 的整数 |
| `--ocr` | boolean | 否 | `false` | 启用富文本 OCR |

### `describe`

仅接受 `--pretty`，输出能力清单，不读取 API Key、不发起请求，退出码固定为 0。

## 返回 JSON

### 成功

所有成功结果都是一个 JSON 对象，包含 `"ok": true` 与 `"command"`。

- `generate`：

  | 字段 | 类型 | 说明 |
  | --- | --- | --- |
  | `ok` | boolean | 固定 `true` |
  | `command` | string | `"generate"` |
  | `model` | string | 实际使用的模型 |
  | `images` | array | 图片列表 |
  | `images[].url` | string | 图片链接（约 24 小时有效） |
  | `images[].size` | string | 输出尺寸 |
  | `images[].output_format` | string | `png` / `jpeg` |
  | `images[].background` | string | `auto` / `opaque` / `transparent` |
  | `images[].local_path` | string \| null | 仅当传入 `--out` 时存在；下载失败为 `null` |

- `layers`：

  | 字段 | 类型 | 说明 |
  | --- | --- | --- |
  | `ok` | boolean | 固定 `true` |
  | `command` | string | `"layers"` |
  | `model` | string | 实际使用的模型 |
  | `base_image` | object | 底图，结构同下 |
  | `layers` | array | 除底图外的图层，按 `z_index` 升序 |

  `base_image` 与 `layers[]` 的元素结构一致：

  | 字段 | 类型 | 说明 |
  | --- | --- | --- |
  | `is_base` | boolean | 是否为底图 |
  | `z_index` | integer | 层级，缺失时补 0 |
  | `url` | string | 图片链接（约 24 小时有效） |
  | `size` | string | 输出尺寸 |
  | `name` | string | 图层名；底图缺省为 `底图`，其余缺省为 `图层 N` |
  | `description` | string | 图层描述，缺失为空字符串 |
  | `bounding_box` | object \| null | 图层位置信息 |
  | `text_recognition` | object \| null | OCR 结果（启用 `--ocr` 时） |
  | `local_path` | string \| null | 仅当传入 `--out` 时存在；下载失败为 `null` |

- `--dry-run` 时额外包含 `dry_run: true`、`base_url`、`endpoint` 与 `request`（规范化后的请求体）。

### 失败

```json
{
  "ok": false,
  "command": "generate",
  "error": {
    "type": "validation",
    "message": "图片尺寸需为 1K、1.5K、2K 或 宽x高。",
    "status": null,
    "code": null
  }
}
```

`error.type` 取值与含义：

| `type` | 含义 | 退出码 |
| --- | --- | --- |
| `validation` | 参数或请求校验失败 | 2 |
| `config` | 配置错误（缺少 API Key、API 地址非法） | 3 |
| `upstream` | 上游接口返回错误或响应异常 | 4 |
| `network` | 网络不可达或超时 | 5 |

`error.status` 为 HTTP 状态码（无则为 `null`），`error.code` 为上游错误码（无则为 `null`）。错误信息中出现 API Key 时会被替换为 `[已隐藏]`。

### 退出码

| 退出码 | 含义 |
| --- | --- |
| 0 | 成功 |
| 2 | 参数或校验错误 |
| 3 | 配置错误（缺少 API Key / API 地址非法） |
| 4 | 上游接口错误 |
| 5 | 网络或超时 |

## 错误处理与重试建议

- **2（参数/校验）**：不要重试。按 `error.message` 修改参数，例如尺寸格式、宽高比、像素范围、参考图数量或格式、`--max-images` 范围。
- **3（配置）**：不要重试。检查 `--api-key` / `ARK_API_KEY` / 项目根目录 `.env`，或确认 `--base-url` 为合法的 `http(s)://` 地址。
- **4（上游）**：按 `error.message` 与 `error.code` 判断：限流（HTTP 429）可等待后重试；内容审核/敏感提示词需改提示词或换图，重试无用；额度不足或未开通需处理后重试。
- **5（网络/超时）**：可重试，建议指数退避（如 2s、4s、8s）并限制次数；`--timeout` 默认 300 秒，大图或复杂参考图可适当调大。

**注意重复计费**：图片生成按调用计费。网络超时或连接中断时，上游可能已经完成生成，盲目重试会产生额外费用。建议先确认业务是否允许重复，再决定重试次数；批量任务务必记录每次调用的参数与结果。

## Python 导入用法

```python
from seedream_tool import SeedreamError, decompose_layers, generate_image

try:
    result = generate_image(
        "一只橘猫坐在窗台上，晨光",
        images=["./assets/ref.png"],   # 可选，本地路径或 URL，最多 10 张
        size="2K",
        background="auto",
        watermark=False,
    )
    for item in result["images"]:
        print(item["url"])
except SeedreamError as exc:
    # exc.kind: validation / config / upstream / network
    print(exc.kind, exc.message, exc.status, exc.code)

# 图层拆分
try:
    layers = decompose_layers("./poster.png", max_images=30, ocr=True)
    print(layers["base_image"]["url"], len(layers["layers"]))
except SeedreamError as exc:
    print(exc.kind, exc.message)
```

两个函数都支持 `model`、`api_key`、`base_url`、`timeout` 关键字参数，未传时按「环境变量 > `.env` > 默认值」解析。需要落盘时可配合 `download_file(url, out_dir, prefix="seedream", index=1)`，失败返回 `None`。

## Agent 接入

推荐把本工具当作「返回结构化 JSON 的纯函数」使用，流程固定为四步：

1. **了解能力**：执行 `python3 -m seedream_tool describe`，解析 `commands`、`defaults`、`exit_codes`，据此决定参数，不要硬编码模型或地址。
2. **预检参数**：加上 `--dry-run` 执行一次，确认返回 `ok: true` 且 `request` 符合预期；此步不消耗费用、不需要 Key。
3. **正式调用**：去掉 `--dry-run`，需要本地文件时加 `--out <目录>`。
4. **解析结果**：只读取 stdout 的 JSON，按 `ok`、`error.type` 与退出码分支处理。

流程清单（伪代码）：

```text
caps = run(["python3", "-m", "seedream_tool", "describe"])        # 读能力的 JSON
plan = decide(caps)                                               # 选模型、尺寸、是否 --out

dry = run([..., "generate", "--prompt", p, "--size", "2K", "--dry-run"])
if dry.exit_code != 0 or not dry.json.ok: 修复参数后重试 dry-run

real = run([..., "generate", "--prompt", p, "--size", "2K", "--out", out_dir])
if real.exit_code == 0:           读取 real.json["images"][*]["local_path"]
elif real.exit_code == 2:         改参数，不重试
elif real.exit_code == 3:         修配置，不重试
elif real.exit_code == 4:         按 error.message / error.code 决定（限流可等待，审核/额度不可重试）
elif real.exit_code == 5:         指数退避重试（注意可能已计费）
```

接入约束：

- **只读 stdout，不解析自然语言**：stdout 始终是单个 JSON 对象（`--pretty` 只是缩进不同），不要用正则从文案里抠 URL。
- **用退出码判断成败**，不要只看输出文本；`ok` 与退出码含义一致。
- **用 `--out` 拿本地文件**：返回的 `url` 约 24 小时过期，需要持久化时应依赖 `local_path`，并检查其不为 `null`。
- 不要在命令行里明文传 `--api-key`（会进入 shell 历史与进程列表），优先用环境变量或 `.env`。
- 不要并发无上限地调用；`layers` 单次输出图片数受 `--max-images` 限制。

## 费用与数据提醒

- 每次实际调用 `generate` / `layers` 都会请求上游接口并**产生费用**；`describe` 与 `--dry-run` 不产生费用。
- 返回的图片链接**约 24 小时过期**，请用 `--out` 立即落盘或自行转存。
- 参考图会以 Base64 内联到请求体中，请求体上限 64 MB，请控制图片数量与体积。
- **不要把 API Key 写进命令历史、日志或提交到仓库**；工具输出中的密钥会被替换为 `[已隐藏]`，但请仍避免在脚本中打印原始 Key。建议把 `.env` 加入 `.gitignore`（当前 `.gitignore` 尚未包含该条目）。

## 与 `server.py` 的关系

本工具是从项目根目录的 `server.py` 中抽取出的**独立实现**，调用逻辑与参数校验规则等价，但代码独立维护，不修改也不依赖 `server.py`；网页端可继续独立运行，二者互不影响。
