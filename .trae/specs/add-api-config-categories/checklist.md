# Checklist

- [x] 配置弹窗包含「通用 / 视频模型 / 图像模型 / 语音合成 / TOS 存储」五个分类，桌面端为左侧导航、窄屏为顶部横向分类条
- [x] 切换分类不会丢失其他分类中已填写但未保存的内容
- [x] 各分类显示「已配置 / 未配置」状态标记，语音合成与 TOS 的状态依据实际填写值判断
- [x] 校验失败时自动定位到出错分类，错误以 `role="alert"` 呈现，且不会误报其他分类
- [x] 语音合成分类可填写 DashScope API Key、TTS 模型、默认音色；占位符显示服务端默认值
- [x] 保存后刷新页面，`remember` 开启时 TTS 配置保留在 localStorage，关闭时仅当前会话有效
- [x] 「清除配置」同时清除 TTS 配置并恢复服务端默认值
- [x] `POST /api/audio/speech` 使用 `X-TTS-Key` 覆盖服务端 `.env` 的 Key，并在请求体透传 `model`
- [x] 非法 `X-TTS-Key`（非 ASCII / 超长）返回 400 中文错误，且不发起上游调用
- [x] `GET /api/config` 返回 `hasTtsKey` / `ttsModel` / `ttsVoice`，响应中不包含任何 Key 明文
- [x] Next.js 代理转发 `x-tts-key`，后端 CORS 允许 `x-tts-key`
- [x] 语音合成页默认音色取自配置的 `ttsVoice`，非预设音色按自定义音色展示
- [x] 后端测试（`test_api.py`、`tts_tool/tests`）通过
- [x] 前端 `npm run lint` 与 `npx tsc --noEmit` 通过
- [x] 原有视频/图像/TOS 配置行为与文案提示保持不变
