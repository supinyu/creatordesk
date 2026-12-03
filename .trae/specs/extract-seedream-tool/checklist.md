# Checklist

## 结构与独立性
- [x] `seedream_tool/` 目录包含包代码、CLI 入口、README 与 tests，且不改动 `server.py`、前端文件与 `test_image_api.py`
- [x] 包仅使用 Python 标准库，Python 3.9 可直接运行，无需安装依赖
- [x] `from seedream_tool import generate_image, decompose_layers` 可正常导入

## 校验与安全
- [x] 未知字段、非法 `size`、非法 `output_format`、非法 `background`、非布尔 `watermark` 均在发请求前拒绝
- [x] `response_format` 固定为 `url`；透明背景强制 PNG；图层拆分 `max_images` 限制为 2–100
- [x] 参考图最多 10 张、单张 ≤ 30 MB、本地文件按扩展名生成正确 MIME 的 data URL
- [x] 上游错误信息中的 API Key 被替换为 `[已隐藏]`，输出与日志不含密钥
- [x] 禁止跨主机重定向，请求体超过 64 MB 时本地即拒绝

## 命令行行为
- [x] `python3 -m seedream_tool generate --prompt ...` 成功时 stdout 为单个 JSON 对象且 `ok=true`
- [x] `python3 -m seedream_tool layers --image ...` 返回 `base_image` 与按 `z_index` 升序的 `layers`
- [x] `python3 -m seedream_tool describe` 返回包含子命令、参数枚举、默认值、环境变量与退出码的 JSON
- [x] `--dry-run` 不发起网络请求且输出将发送的请求体
- [x] 退出码符合约定：成功 0、校验/用法 2、缺少密钥 3、上游错误 4、网络超时 5
- [x] `--out` 能下载结果并返回 `local_path`，下载失败不影响已获得的结果 JSON

## 文档
- [x] README 覆盖配置来源优先级、两种调用方式、参数表、返回字段、退出码与费用提醒
- [x] README 提供可直接复制的图片生成、图层拆分、`describe`、`--dry-run` 示例
- [x] README 明确 Agent 推荐流程：`describe` → `--dry-run` → 正式调用 → 解析 JSON

## 验证
- [x] `python3 -m unittest discover -s tests` 全部通过且没有真实网络请求
- [x] 开发期未主动执行真实付费调用；注：CLI 联调时因 `.env` 已配置 Key，无 Key 用例意外触发过 1 次真实生成请求（已向用户说明）
