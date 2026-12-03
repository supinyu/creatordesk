# Checklist

## 后端

- [x] `tts_tool/` 为独立文件夹，`server.py` 仅通过 `from tts_tool import ...` 调用，未把合成逻辑写进 `server.py`
- [x] `.env` 包含 `DASHSCOPE_API_KEY`、`DASHSCOPE_WS_URL`、`TTS_MODEL`、`TTS_VOICE`，且代码中无硬编码密钥
- [x] `requirements.txt` 包含 `dashscope`，且未安装 `dashscope` 时 `import server` 仍成功
- [x] `GET /api/audio/config` 返回模型、默认音色、预设音色、文本长度与语速/音量范围，且不含密钥
- [x] `POST /api/audio/speech` 成功时返回 `Content-Type: audio/mpeg` 的 MP3 字节
- [x] 文本为空/超 2000 字符、音色非法、语速或音量越界时返回 400 与统一错误结构
- [x] 未配置 `DASHSCOPE_API_KEY` 时返回 503 且提示修改 `.env`；合成异常返回 502
- [x] 合成在线程池执行，服务端日志不包含文本、音色或密钥
- [x] `tts_tool/tests` 与 `test_api.py` 全部通过，且不产生真实网络请求

## 前端

- [x] 首页展示视频、图片、语音合成三张卡片，宽屏三列、中等屏两列、窄屏单列
- [x] 点击语音合成卡片进入 `/audio`，侧边导航与移动端抽屉均出现「语音合成」并提供当前位置高亮
- [x] `/audio` 页面可输入文本、选择预设或自定义音色、调节语速（0.5–2.0）与音量（0–100）
- [x] 生成成功后可直接播放并下载 MP3；加载中按钮禁用，失败时展示中文错误且保留文本
- [x] 文本草稿刷新后恢复；刷新页面后音频结果清空（不写入 localStorage）
- [x] 离开 `/audio` 后 blob URL 被释放
- [x] 语音卡片与页面使用 `--brand-audio` 强调色，深浅色主题下文字对比正常
- [x] `npm run lint` 与 `npm run build`（或 `tsc --noEmit`）无新增报错

## 文档

- [x] `README.md` 说明语音合成的 `.env` 配置、接口契约与使用步骤
