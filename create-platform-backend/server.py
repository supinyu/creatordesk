#!/usr/bin/env python3
"""Seedance Studio FastAPI backend. Python 3.9+, TOS SDK for video uploads."""
import argparse
import asyncio
import base64
import hmac
import json
import mimetypes
import os
import re
import tempfile
from contextlib import asynccontextmanager
from pathlib import Path

import doubao_tts3_tool
import doubao_tts_tool
import file_store
import httpx
import studio_store
import wen_asr_tool
import wen_tts_tool
from fastapi import FastAPI, Request
from fastapi.exceptions import RequestValidationError
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse, Response
from starlette.concurrency import run_in_threadpool
from starlette.exceptions import HTTPException as StarletteHTTPException
from starlette.requests import ClientDisconnect

from server_tool import (
    NO_STORE_HEADERS,
    ApiError,
    error_response,
    json_response,
    load_dotenv,
    read_json,
    request_timeout,
    request_upstream,
    store_upload,
    validate_base_url,
    validate_image_request,
    validate_task,
)
from video_upload import MAX_VIDEO, validate_config, validate_container, upload_video

ROOT = Path(__file__).resolve().parent

load_dotenv(ROOT / ".env")
API_BASE = os.environ.get("ARK_BASE_URL", "").strip().rstrip("/") or "https://ark.cn-beijing.volces.com/api/v3"
SERVER_API_KEY = os.environ.get("ARK_API_KEY", "").strip()
VIDEO_MODEL = os.environ.get("SEEDANCE_MODEL", "").strip() or "doubao-seedance-2-5-260628"
IMAGE_MODEL = os.environ.get("SEEDREAM_MODEL", "").strip() or "doubao-seedream-5-5-261028"
# 页面展示用的模型名称，与模型 ID 解耦：改 .env 后重启即可，无需改代码。
VIDEO_MODEL_LABEL = os.environ.get("SEEDANCE_MODEL_LABEL", "").strip() or "Seedance 2.5"
IMAGE_MODEL_LABEL = os.environ.get("SEEDREAM_MODEL_LABEL", "").strip() or "Seedream 5.5"
VIDEO_TIMEOUT = 80
IMAGE_TIMEOUT = 300
ASR_TIMEOUT = 180
UPLOAD_READ_TIMEOUT = 60

# 部署相关配置。默认仍是本机单人使用；开放给多人时按需设置访问令牌与跨域白名单。
ACCESS_TOKEN = os.environ.get("STUDIO_ACCESS_TOKEN", "").strip()
ALLOW_SERVER_KEY = os.environ.get("STUDIO_ALLOW_SERVER_KEY", "1").strip().lower() not in {"0", "false", "no", "off"}
CORS_ORIGINS = [item.strip() for item in os.environ.get("STUDIO_CORS_ORIGINS", "").split(",") if item.strip()]

TTS_PROVIDERS = {
    "qwen": {"label": "Qwen TTS", "module": wen_tts_tool},
    "doubao": {"label": "豆包语音合成 2.0", "module": doubao_tts_tool},
    "doubao3": {"label": "豆包语音合成 3.0", "module": doubao_tts3_tool},
}
DEFAULT_TTS_PROVIDER = os.environ.get("TTS_PROVIDER", "").strip().lower()
if DEFAULT_TTS_PROVIDER not in TTS_PROVIDERS:
    DEFAULT_TTS_PROVIDER = "qwen"

# 语音识别服务商注册表；豆包先占位，接入后再把 available 改为 True 并补上 module。
ASR_PROVIDERS = {
    "qwen": {"label": "Qwen ASR", "module": wen_asr_tool, "available": True},
    "doubao": {"label": "豆包语音识别", "module": None, "available": False},
}
DEFAULT_ASR_PROVIDER = os.environ.get("ASR_PROVIDER", "").strip().lower()
if DEFAULT_ASR_PROVIDER not in ASR_PROVIDERS:
    DEFAULT_ASR_PROVIDER = "qwen"


def resolve_key(request):
    authorization = request.headers.get("authorization", "")
    key = authorization[7:].strip() if authorization.startswith("Bearer ") else ""
    # 浏览器未配置 Key 时，可显式请求使用 .env 中的默认 Key（部署可关闭）。
    if not key and ALLOW_SERVER_KEY and request.headers.get("x-seedance-server-key") == "1":
        key = SERVER_API_KEY
    if not key or len(key) > 4096:
        raise ApiError(401, "请先配置有效的 API Key。")
    return key


def resolve_base(request):
    try:
        return validate_base_url(request.headers.get("x-ark-base", "").strip(), API_BASE)
    except ValueError as exc:
        raise ApiError(400, str(exc)) from None


def resolve_tts_key(request):
    """读取用户自填的 TTS Key；留空返回 None 以回退 .env 默认值。不记录日志。"""
    key = (request.headers.get("x-tts-key") or "").strip()
    if not key:
        return None
    if len(key) > 200 or any(ord(ch) < 33 or ord(ch) > 126 for ch in key):
        raise ApiError(400, "语音合成 API Key 格式无效。")
    return key


def resolve_tts_provider(value):
    """把请求中的服务商标识规范化为 qwen / doubao / doubao3；缺省用 .env 默认值。"""
    if value is None:
        return DEFAULT_TTS_PROVIDER
    if not isinstance(value, str):
        raise ApiError(400, "不支持的语音合成服务商，请选择 qwen、doubao 或 doubao3。")
    provider = value.strip().lower()
    if not provider:
        return DEFAULT_TTS_PROVIDER
    if provider not in TTS_PROVIDERS:
        raise ApiError(400, "不支持的语音合成服务商，请选择 qwen、doubao 或 doubao3。")
    return provider


def resolve_asr_key(request):
    """读取用户自填的 ASR Key；留空返回 None 以回退 .env 默认值。不记录日志。"""
    key = (request.headers.get("x-asr-key") or "").strip()
    if not key:
        return None
    if len(key) > 200 or any(ord(ch) < 33 or ord(ch) > 126 for ch in key):
        raise ApiError(400, "语音识别 API Key 格式无效。")
    return key


def resolve_asr_provider(value):
    """把请求中的服务商标识规范化为 qwen / doubao；缺省用 .env 默认值。"""
    if value is None:
        return DEFAULT_ASR_PROVIDER
    if not isinstance(value, str):
        raise ApiError(400, "不支持的语音识别服务商，请选择 qwen 或 doubao。")
    provider = value.strip().lower()
    if not provider:
        return DEFAULT_ASR_PROVIDER
    if provider not in ASR_PROVIDERS:
        raise ApiError(400, "不支持的语音识别服务商，请选择 qwen 或 doubao。")
    return provider


def resolve_asr_model(value):
    """校验可选的 ASR 模型名；留空返回 None 以使用 .env 默认模型。"""
    if value is None:
        return None
    if not isinstance(value, str):
        raise ApiError(400, "语音识别模型名无效。")
    model = value.strip()
    if not model:
        return None
    if not re.fullmatch(r"[A-Za-z0-9_.-]{1,100}", model):
        raise ApiError(400, "语音识别模型名无效。")
    return model


@asynccontextmanager
async def lifespan(application):
    application.state.client = httpx.AsyncClient(
        timeout=request_timeout(VIDEO_TIMEOUT),
        limits=httpx.Limits(max_connections=200, max_keepalive_connections=50),
        follow_redirects=False,
    )
    try:
        yield
    finally:
        await application.state.client.aclose()


app = FastAPI(
    title="Seedance Studio API",
    version="1.0",
    docs_url=None,
    redoc_url=None,
    openapi_url=None,
    lifespan=lifespan,
)


@app.middleware("http")
async def access_token_guard(request, call_next):
    """部署时可选开启访问令牌；/api/health 与 CORS 预检不校验。"""
    path = request.url.path
    if ACCESS_TOKEN and path.startswith("/api") and path != "/api/health" and request.method != "OPTIONS":
        token = request.headers.get("x-studio-token", "")
        if not hmac.compare_digest(token, ACCESS_TOKEN):
            return error_response(401, "访问令牌无效或缺失。")
    response = await call_next(request)
    if path.startswith("/api"):
        for name, value in NO_STORE_HEADERS.items():
            response.headers.setdefault(name, value)
    return response


if CORS_ORIGINS:
    app.add_middleware(
        CORSMiddleware,
        allow_origins=CORS_ORIGINS,
        allow_credentials=False,
        allow_methods=["GET", "POST", "PUT", "DELETE", "OPTIONS"],
        allow_headers=[
            "authorization", "content-type", "x-ark-base",
            "x-seedance-server-key", "x-studio-token", "x-tos-config", "x-tts-key", "x-asr-key",
        ],
        max_age=600,
    )


@app.exception_handler(ApiError)
async def api_error_handler(request, exc):
    return error_response(exc.status, exc.message)


@app.exception_handler(StarletteHTTPException)
async def http_error_handler(request, exc):
    default_messages = {404: "不存在此接口。", 405: "不支持此请求方法。"}
    message = exc.detail if isinstance(exc.detail, str) and exc.detail != "Not Found" else None
    return error_response(exc.status_code, message or default_messages.get(exc.status_code, "请求失败。"))


@app.exception_handler(RequestValidationError)
async def validation_error_handler(request, exc):
    return error_response(422, "请求参数无效。")


@app.exception_handler(Exception)
async def unhandled_error_handler(request, exc):
    # 不记录请求体、提示词、素材链接或密钥。
    return error_response(500, "服务内部错误，请稍后重试。")


@app.get("/api/health")
async def health():
    return json_response(200, {"ok": True})


@app.get("/api/config")
async def config():
    tts_config = wen_tts_tool.resolve_config()
    doubao_config = doubao_tts_tool.resolve_config()
    doubao3_config = doubao_tts3_tool.resolve_config()
    asr_config = wen_asr_tool.resolve_config()
    return json_response(200, {
        "hasKey": bool(SERVER_API_KEY) and ALLOW_SERVER_KEY,
        "baseUrl": API_BASE,
        "videoModel": VIDEO_MODEL,
        "imageModel": IMAGE_MODEL,
        "videoModelLabel": VIDEO_MODEL_LABEL,
        "imageModelLabel": IMAGE_MODEL_LABEL,
        "hasTtsKey": bool(tts_config["api_key"]),
        "ttsModel": tts_config["model"],
        "ttsVoice": tts_config["voice"],
        "ttsProvider": DEFAULT_TTS_PROVIDER,
        "hasDoubaoKey": doubao_config["has_key"],
        "doubaoModel": doubao_config["model"],
        "doubaoSpeaker": doubao_config["speaker"],
        "hasDoubao3Key": doubao3_config["has_key"],
        "doubao3Model": doubao3_config["model"],
        "doubao3Speaker": doubao3_config["speaker"],
        "asrProvider": DEFAULT_ASR_PROVIDER,
        "hasAsrKey": bool(asr_config["has_key"]),
        "asrModel": asr_config["model"],
    })


@app.get("/api/connection")
async def connection(request: Request):
    key = resolve_key(request)
    base = resolve_base(request)
    await request_upstream(request, "GET", "/contents/generations/tasks?page_size=1", key, base=base)
    return json_response(200, {"ok": True})


@app.post("/api/tasks")
async def create_task(request: Request):
    key = resolve_key(request)
    base = resolve_base(request)
    body = await read_json(request)
    try:
        payload = validate_task(body)
    except ValueError as exc:
        raise ApiError(400, str(exc)) from None
    result = await request_upstream(request, "POST", "/contents/generations/tasks", key, payload, base=base)
    return json_response(200, result)


@app.get("/api/tasks/{task_id}")
async def get_task(task_id: str, request: Request):
    if not re.fullmatch(r"[a-zA-Z0-9_-]{1,160}", task_id):
        raise ApiError(404, "不存在此接口。")
    key = resolve_key(request)
    base = resolve_base(request)
    result = await request_upstream(request, "GET", "/contents/generations/tasks/" + task_id, key, base=base)
    return json_response(200, result)


@app.post("/api/images/generations")
async def image_generation(request: Request):
    key = resolve_key(request)
    base = resolve_base(request)
    body = await read_json(request)
    try:
        payload = validate_image_request(body)
    except ValueError as exc:
        raise ApiError(400, str(exc)) from None
    result = await request_upstream(
        request, "POST", "/images/generations", key, payload, base=base, timeout=IMAGE_TIMEOUT
    )
    return json_response(200, result)


@app.post("/api/uploads/video")
async def upload_reference_video(request: Request):
    resolve_key(request)
    length_header = request.headers.get("content-length", "")
    length = int(length_header) if length_header.isdigit() else 0
    if not 0 < length <= MAX_VIDEO:
        raise ApiError(413, "视频大小需大于 0 且不超过 200 MB。")
    mime = request.headers.get("content-type", "").split(";")[0].strip()
    if mime not in {"video/mp4", "video/quicktime"}:
        raise ApiError(415, "视频仅支持 MP4 / MOV。")
    try:
        config = json.loads(request.headers.get("x-tos-config", ""))
    except (ValueError, UnicodeError):
        raise ApiError(400, "视频上传存储配置无效。") from None
    try:
        config = validate_config(config)
    except ValueError as exc:
        raise ApiError(400, str(exc)) from None

    # 流式落盘，避免把整段视频读入内存；临时文件在成功与失败后都会删除。
    with tempfile.TemporaryFile() as stream:
        try:
            written = await asyncio.wait_for(store_upload(request, stream, length), UPLOAD_READ_TIMEOUT)
        except asyncio.TimeoutError:
            raise ApiError(408, "视频上传超时，请检查网络后重试。") from None
        except ClientDisconnect:
            raise ApiError(400, "视频上传中断，请重新选择文件。") from None
        if written != length:
            raise ApiError(400, "视频上传中断，请重新选择文件。")
        stream.seek(0)
        try:
            validate_container(stream, length)
        except ValueError as exc:
            raise ApiError(400, str(exc)) from None
        try:
            result = await run_in_threadpool(upload_video, stream, length, mime, config)
        except RuntimeError as exc:
            raise ApiError(502, str(exc)) from None
        except Exception:
            raise ApiError(502, "视频上传失败，请检查本地服务及存储配置。") from None
    return json_response(200, result)


@app.post("/api/files/save")
async def save_file(request: Request):
    """把远程 URL 或文本写入 outputs/<kind>/，返回相对路径与字节数。"""
    body = await read_json(request)
    if not isinstance(body, dict):
        raise ApiError(400, "请求必须为 JSON 对象。")
    kind = body.get("kind")
    filename = body.get("filename")
    url = body.get("url")
    text = body.get("text")
    if kind not in file_store.KINDS:
        raise ApiError(400, "不支持的文件类型，仅支持 video、image、layers、audio、subtitle。")
    if filename is not None and not isinstance(filename, str):
        raise ApiError(400, "文件名需为字符串。")
    if (url is None) == (text is None):
        raise ApiError(400, "请提供 url 或 text 之一。")
    if url is not None:
        if not isinstance(url, str) or not url.strip():
            raise ApiError(400, "远程地址需为 http:// 或 https:// 开头的完整链接。")
        result = await run_in_threadpool(file_store.save_remote, kind, url, filename)
    else:
        if not isinstance(text, str):
            raise ApiError(400, "文本内容无效。")
        result = await run_in_threadpool(file_store.save_text, kind, text, filename)
    return json_response(200, result)


@app.post("/api/files/upload")
async def upload_file(request: Request):
    """把请求体原始字节写入 outputs/<kind>/，上限 100MB。"""
    kind = request.query_params.get("kind")
    filename = request.query_params.get("filename") or None
    if kind not in file_store.KINDS:
        raise ApiError(400, "不支持的文件类型，仅支持 video、image、layers、audio、subtitle。")
    content_type = request.headers.get("content-type", "").split(";")[0].strip() or None
    length_header = request.headers.get("content-length", "")
    if length_header.isdigit() and int(length_header) > file_store.MAX_BYTES:
        raise ApiError(413, "文件大小不能超过 100 MB。")
    try:
        data = await request.body()
    except ClientDisconnect:
        raise ApiError(400, "文件上传中断，请重试。") from None
    if len(data) > file_store.MAX_BYTES:
        raise ApiError(413, "文件大小不能超过 100 MB。")
    result = await run_in_threadpool(file_store.save_bytes, kind, data, filename, content_type)
    return json_response(200, result)


@app.get("/api/files/index")
async def files_index():
    """列出 outputs 下已落盘的本地文件，供前端替换失效的临时链接。"""
    files = await run_in_threadpool(file_store.list_outputs)
    return json_response(200, {"files": files})


@app.get("/api/files/media")
async def files_media(request: Request):
    """按 outputs/<kind>/<filename> 流式返回本地文件，支持 Range 拖动播放。"""
    rel_path = request.query_params.get("path")
    path = await run_in_threadpool(file_store.resolve_media, rel_path)
    return FileResponse(
        path,
        media_type=mimetypes.guess_type(path.name)[0] or "application/octet-stream",
        headers={**NO_STORE_HEADERS, "Content-Disposition": "inline"},
    )


@app.get("/api/storage/{key}")
async def storage_read(key: str):
    result = await run_in_threadpool(studio_store.read, key)
    return json_response(200, result)


@app.put("/api/storage/{key}")
async def storage_write(key: str, request: Request):
    body = await read_json(request)
    if not isinstance(body, dict) or "value" not in body:
        raise ApiError(400, "请求需包含 value 字段。")
    result = await run_in_threadpool(studio_store.write, key, body["value"])
    return json_response(200, result)


@app.delete("/api/storage/{key}")
async def storage_delete(key: str):
    result = await run_in_threadpool(studio_store.delete, key)
    return json_response(200, result)


@app.get("/api/audio/config")
async def audio_config(request: Request):
    provider = resolve_tts_provider(request.query_params.get("provider"))
    module = TTS_PROVIDERS[provider]["module"]
    config = module.resolve_config()
    return json_response(200, {
        "provider": provider,
        "providers": [{"id": key, "label": item["label"]} for key, item in TTS_PROVIDERS.items()],
        "hasKey": config["has_key"],
        "model": config["model"],
        "voice": config.get("voice") or config.get("speaker"),
        "voices": module.VOICE_PRESETS,
        "textLimit": module.TEXT_LIMIT,
        "rate": {"min": module.RATE_MIN, "max": module.RATE_MAX, "step": 0.1, "default": 1.0},
        "volume": {"min": module.VOLUME_MIN, "max": module.VOLUME_MAX, "step": 1, "default": 50},
        "supportsTimeline": hasattr(module, "synthesize_speech_with_timeline"),
    })


@app.post("/api/audio/speech")
async def audio_speech(request: Request):
    tts_key = resolve_tts_key(request)
    body = await read_json(request)
    if isinstance(body, dict):
        provider = resolve_tts_provider(body.get("provider"))
        payload = {key: value for key, value in body.items() if key != "provider"}
    else:
        provider = resolve_tts_provider(None)
        payload = body
    module = TTS_PROVIDERS[provider]["module"]
    try:
        params = module.validate_request(payload)
    except ValueError as exc:
        raise ApiError(400, str(exc)) from None
    try:
        audio = await asyncio.wait_for(
            run_in_threadpool(module.synthesize_speech, **params, api_key=tts_key), timeout=120)
    except asyncio.TimeoutError:
        raise ApiError(504, "语音合成超时（120 秒），请缩短文本后重试。") from None
    except module.TtsError as exc:
        raise ApiError(exc.status, exc.message) from None
    return Response(
        content=audio,
        media_type="audio/mpeg",
        headers={**NO_STORE_HEADERS, "Content-Disposition": 'inline; filename="speech.mp3"'},
    )


@app.post("/api/audio/speech/timeline")
async def audio_speech_timeline(request: Request):
    """返回音频（base64）与字词级时间戳；仅支持具备该能力的服务商（豆包 3.0）。"""
    tts_key = resolve_tts_key(request)
    body = await read_json(request)
    if not isinstance(body, dict):
        raise ApiError(400, "请求必须为 JSON 对象。")
    provider = resolve_tts_provider(body.get("provider"))
    module = TTS_PROVIDERS[provider]["module"]
    synthesize = getattr(module, "synthesize_speech_with_timeline", None)
    if synthesize is None:
        raise ApiError(400, "当前语音合成服务商不支持返回时间戳，请选择豆包语音合成 3.0。")
    payload = {key: value for key, value in body.items() if key != "provider"}
    try:
        params = module.validate_request(payload)
    except ValueError as exc:
        raise ApiError(400, str(exc)) from None
    try:
        result = await asyncio.wait_for(
            run_in_threadpool(synthesize, **params, api_key=tts_key), timeout=120)
    except asyncio.TimeoutError:
        raise ApiError(504, "语音合成超时（120 秒），请缩短文本后重试。") from None
    except module.TtsError as exc:
        raise ApiError(exc.status, exc.message) from None
    return json_response(200, {
        "format": "mp3",
        "mimeType": "audio/mpeg",
        "audio": base64.b64encode(result["audio"]).decode("ascii"),
        "timeline": result["timeline"],
        "durationMs": result["durationMs"],
    })


@app.get("/api/asr/config")
async def asr_config(request: Request):
    provider = resolve_asr_provider(request.query_params.get("provider"))
    entry = ASR_PROVIDERS[provider]
    if not entry["available"]:
        raise ApiError(501, "豆包语音识别尚未接入，请先使用 Qwen。")
    module = entry["module"]
    config_value = module.resolve_config()
    return json_response(200, {
        "provider": provider,
        "providers": [
            {"id": key, "label": item["label"], "available": item["available"]}
            for key, item in ASR_PROVIDERS.items()
        ],
        "hasKey": config_value["has_key"],
        "model": config_value["model"],
        "models": module.MODEL_PRESETS,
        "maxBytes": module.MAX_AUDIO,
        "acceptedTypes": sorted(module.ACCEPTED_TYPES),
        "timeout": ASR_TIMEOUT,
    })


@app.post("/api/asr/transcribe")
async def asr_transcribe(request: Request):
    provider = resolve_asr_provider(request.query_params.get("provider"))
    entry = ASR_PROVIDERS[provider]
    if not entry["available"]:
        raise ApiError(501, "豆包语音识别尚未接入，请先使用 Qwen。")
    module = entry["module"]
    model = resolve_asr_model(request.query_params.get("model"))
    asr_key = resolve_asr_key(request)

    length_header = request.headers.get("content-length", "")
    if not length_header.isdigit():
        raise ApiError(411, "缺少音频长度信息，请重新选择文件。")
    length = int(length_header)
    if not 0 < length <= module.MAX_AUDIO:
        raise ApiError(413, "音频大小需大于 0 且不超过 20 MB。")

    mime = request.headers.get("content-type", "").strip()
    if not mime:
        raise ApiError(415, "音频格式暂不支持，请上传 WAV / MP3 / M4A / AAC / OGG / FLAC / WEBM。")
    try:
        module.format_for_mime(mime)
    except module.AsrError as exc:
        raise ApiError(exc.status, exc.message) from None

    # 原始字节上传，边读边校验上限，避免超限音频进入内存与上游。
    async def read_body():
        chunks = []
        total = 0
        async for chunk in request.stream():
            total += len(chunk)
            if total > module.MAX_AUDIO:
                raise module.AsrError(413, "音频大小需大于 0 且不超过 20 MB。")
            chunks.append(chunk)
        return b"".join(chunks)

    try:
        audio = await asyncio.wait_for(read_body(), UPLOAD_READ_TIMEOUT)
    except asyncio.TimeoutError:
        raise ApiError(408, "音频上传超时，请检查网络后重试。") from None
    except ClientDisconnect:
        raise ApiError(400, "音频上传中断，请重新选择文件。") from None
    except module.AsrError as exc:
        raise ApiError(exc.status, exc.message) from None
    if len(audio) != length:
        raise ApiError(400, "音频上传中断，请重新选择文件。")

    try:
        result = await asyncio.wait_for(
            run_in_threadpool(
                module.transcribe_audio, audio, mime, model=model, api_key=asr_key),
            ASR_TIMEOUT,
        )
    except asyncio.TimeoutError:
        raise ApiError(504, "语音识别超时（180 秒），请缩短音频后重试。") from None
    except module.AsrError as exc:
        raise ApiError(exc.status, exc.message) from None
    return json_response(200, {**result, "provider": provider})


@app.api_route("/api/{path:path}", methods=["GET", "POST", "PUT", "PATCH", "DELETE", "HEAD", "OPTIONS"])
async def unknown_api(path: str):
    raise ApiError(404, "不存在此接口。")


@app.api_route("/{path:path}", methods=["GET", "POST", "PUT", "PATCH", "DELETE", "HEAD", "OPTIONS"])
async def not_found(path: str):
    raise ApiError(404, "未找到接口。前端请在 create-platform-frontend 目录运行 npm run dev 后访问 http://127.0.0.1:3000。")


def main():
    parser = argparse.ArgumentParser(description="启动 Seedance Studio 后端服务（FastAPI）")
    parser.add_argument("--host", default=os.environ.get("STUDIO_HOST", "127.0.0.1"))
    parser.add_argument("--port", type=int, default=int(os.environ.get("STUDIO_PORT", "8875")))
    parser.add_argument("--workers", type=int, default=int(os.environ.get("STUDIO_WORKERS", "1")))
    parser.add_argument("--reload", action="store_true", help="开发模式下自动重载（单进程）")
    args = parser.parse_args()
    import uvicorn

    print(f"Seedance Studio API 已启动：http://{args.host}:{args.port}", flush=True)
    print("按 Ctrl+C 停止。API Key 仅随请求转发，不保存到服务端。", flush=True)
    if args.reload:
        uvicorn.run("server:app", host=args.host, port=args.port, reload=True)
    elif args.workers > 1:
        uvicorn.run("server:app", host=args.host, port=args.port, workers=args.workers)
    else:
        uvicorn.run(app, host=args.host, port=args.port)


if __name__ == "__main__":
    main()
