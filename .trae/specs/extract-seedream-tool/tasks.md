# Tasks

- [x] Task 1: 搭建 `seedream_tool` 包骨架与配置解析
  - [x] SubTask 1.1: 创建 `seedream_tool/__init__.py`，导出 `generate_image`、`decompose_layers`、`SeedreamError` 及配置常量
  - [x] SubTask 1.2: 实现配置解析（命令行 > 环境变量 > 项目根 `.env` > 默认值），默认模型 `doubao-seedream-5-5-261028`、默认地址 `https://ark.cn-beijing.volces.com/api/v3`
  - [x] SubTask 1.3: 实现错误类型划分：`validation`、`config`、`upstream`、`network`

- [x] Task 2: 迁移校验与上游调用逻辑
  - [x] SubTask 2.1: 从 `server.py` 迁移 `validate_image_request` 及其依赖的图片、尺寸校验规则，保持字段白名单与错误语义一致
  - [x] SubTask 2.2: 实现仅用标准库的 `upstream` 调用：禁止跨主机重定向、JSON 收发、300 秒超时、64 MB 请求体上限
  - [x] SubTask 2.3: 实现本地文件转 data URL（MIME 按扩展名，单张 ≤ 30 MB），以及 HTTP(S) 链接校验
  - [x] SubTask 2.4: 实现错误脱敏与分类（HTTP 状态、上游错误码、超时、连接失败）

- [x] Task 3: 实现结果归一化与下载
  - [x] SubTask 3.1: 图片生成结果归一化为 `images[]`（`url`、`size`、`output_format`）
  - [x] SubTask 3.2: 图层结果归一化为 `base_image` + `layers[]`（按 `z_index` 升序，保留 `bounding_box`、`text_recognition`、`name`、`description`），缺失字段降级不报错
  - [x] SubTask 3.3: 实现 `--out` 下载：保存到指定目录并回填 `local_path`，下载失败不影响主结果

- [x] Task 4: 实现命令行入口
  - [x] SubTask 4.1: `generate` 子命令：`--prompt`、可重复 `--image`、`--size`、`--format`、`--background`、`--watermark/--no-watermark`、`--model`
  - [x] SubTask 4.2: `layers` 子命令：`--image`、可选 `--prompt`、`--size`、`--max-images`、`--ocr`
  - [x] SubTask 4.3: 公共参数 `--api-key`、`--base-url`、`--timeout`、`--out`、`--dry-run`、`--pretty`
  - [x] SubTask 4.4: `describe` 子命令输出能力清单 JSON；`__main__.py` 支持 `python3 -m seedream_tool`
  - [x] SubTask 4.5: 统一 stdout 输出单行 JSON，错误走同一结构，退出码 0/2/3/4/5

- [x] Task 5: 编写 `seedream_tool/README.md`
  - [x] SubTask 5.1: 说明目录结构、零依赖特性、配置方式（参数 / 环境变量 / `.env`）
  - [x] SubTask 5.2: 给出图片生成、图层拆分、`describe`、`--dry-run` 的可复制命令与示例输出
  - [x] SubTask 5.3: 给出返回字段表、退出码表、错误处理与重试建议、费用与 24 小时链接提醒
  - [x] SubTask 5.4: 给出 Python 导入用法与 Agent 推荐调用流程

- [x] Task 6: 补充自动化测试并验证
  - [x] SubTask 6.1: 在 `seedream_tool/tests/test_seedream_tool.py` 覆盖校验规则、请求体构造、图层归一化、错误脱敏
  - [x] SubTask 6.2: 覆盖 CLI 退出码、`describe`、`--dry-run` 与配置优先级
  - [x] SubTask 6.3: 执行 `python3 -m unittest discover -s tests` 与 `python3 -m seedream_tool describe`，确认无真实网络与计费请求

# Task Dependencies
- Task 2 依赖 Task 1。
- Task 3 依赖 Task 2。
- Task 4 依赖 Task 2 与 Task 3。
- Task 5、Task 6 依赖 Task 4；两者可并行。
