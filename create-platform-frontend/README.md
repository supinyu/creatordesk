# Seedance 创作台（Next.js 前端）

Seedance 2.5 视频创作 + Seedream 5.5 图片创作的工作台前端。所有模型请求都经 Next.js 的 `/api/[...path]` 代理转发到 FastAPI 后端（`../server.py`），密钥、TOS 配置与作品记录保存在浏览器本地。

## 技术栈

- Next.js 16.4.6（App Router，启用 `cacheComponents`）
- React 19 + TypeScript
- Tailwind CSS v4 + shadcn/ui + lucide-react
- 后端：父目录 `server.py`（FastAPI，转发火山方舟 API，默认 `127.0.0.1:8875`）

## 启动

需要两个终端。先启动后端（在父目录）：

```bash
# 终端 A：任选一种
pnpm run backend          # 等价于 ../.venv/bin/python ../server.py
python3 ../server.py
python3 ../server.py --host 0.0.0.0 --port 8875   # 局域网 / 服务器部署
```

后端默认监听 `http://127.0.0.1:8875`。首次使用需按下节说明配置 API Key（也可在父目录 `.env` 中提供 `ARK_API_KEY`）。

再启动前端：

```bash
# 终端 B
pnpm run dev
```

打开 `http://localhost:3000`（3000 被占用时 Next.js 会改用 3001）。

其他脚本：`pnpm run lint`（eslint）、`pnpm run build`、`pnpm run start`。

### 环境变量

| 变量 | 默认值 | 说明 |
| --- | --- | --- |
| `SEEDANCE_BACKEND_URL` | `http://127.0.0.1:8875` | 前端代理 `/api/*` 指向的后端地址；后端换端口时在 `create-platform-frontend/.env.local` 中覆盖。 |
| `STUDIO_ACCESS_TOKEN` | 空 | 后端开启访问令牌时填写同值，代理会为每个 `/api/*` 请求附加 `X-Studio-Token`；仅服务端可见。 |

部署到服务器时建议 `pnpm run build` + `pnpm start`，并保证反向代理的超时 ≥ 300 秒、上传大小 ≥ 210 MB。

## 页面结构

| 路由 | 说明 |
| --- | --- |
| `/` | 创作入口：选择视频 / 图片模式，展示最近作品 |
| `/video` | Seedance 2.5 视频创作：提示词、参考图/音频/视频、画幅、时长、画质、音频开关、任务轮询 |
| `/image` | Seedream 5.5 图片生成与图层分离两个页签 |
| `/image?tab=layers` | 直接进入「图层分离」页签 |
| `/library` | 我的作品：视频、图片、图层记录，支持按类型筛选 |

`/video` 与 `/image` 支持通过查询参数预填，例如 `/video?prompt=...`、`/image?prompt=...&ratio=16:9&resolution=2K`、`/image?tab=layers&source=<图片地址>`。

## API Key 与 TOS 配置

点击右上角「API 配置」：

- **API Key / 模型 / API 地址**：视频默认 `doubao-seedance-2-5-260628`，图片默认 `doubao-seedream-5-5-261028`，API 地址默认 `https://ark.cn-beijing.volces.com/api/v3`。留空 Key 时使用后端 `.env` 中的 `ARK_API_KEY`。
- **存储位置**：勾选「记住 API Key」写入 `localStorage`，否则仅 `sessionStorage`（关闭标签页即失效）。本地存储键均以 `seedance.studio.` 开头：`.config`、`.storage`、`.jobs`、`.imageRecords`、`.draft`、`.updatedAt`。
- **TOS 配置**（Bucket / Region / AccessKeyId / SecretAccessKey）：只保存在 `sessionStorage`，关闭浏览器即清除。配置后本地视频先上传到该存储桶再提交生成。

生成结果链接由方舟返回，24 小时内有效，请及时下载。

## 常见问题

- **页面提示 502「无法连接后端服务」**：后端未启动或端口不一致。先在父目录运行 `python3 ../server.py` 或 `pnpm run backend`，并用 `curl http://127.0.0.1:8875/api/config` 确认；若后端换了端口，设置 `SEEDANCE_BACKEND_URL`。
- **接口返回 401「访问令牌无效或缺失」**：后端设置了 `STUDIO_ACCESS_TOKEN`，在 Next.js 侧配置同名环境变量后重启 `pnpm start` / `pnpm run dev`。
- **测试连接返回 401 / 未配置 Key**：属于 Key 缺失的正常提示，填写 API Key 或后端 `.env` 的 `ARK_API_KEY` 即可。
- **视频参考素材上传失败**：本地视频需要先在「API 配置 → TOS 配置」填写存储桶与密钥；未配置时只能使用公网可访问的素材链接。
- **生成需要真实计费**：实际调用会产生费用，且需账号已开通对应模型与画质（如 4K）权限。
