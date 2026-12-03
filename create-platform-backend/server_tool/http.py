"""JSON 请求读取、上游 API 转发与上传流写入。"""
import json

import httpx
from starlette.requests import ClientDisconnect

from .responses import ApiError

MAX_BODY = 64 * 1024 * 1024
DEFAULT_TIMEOUT = 80


def request_timeout(read_timeout):
    return httpx.Timeout(connect=15.0, read=read_timeout, write=read_timeout, pool=30.0)


async def read_json(request):
    length_header = request.headers.get("content-length", "")
    declared = int(length_header) if length_header.isdigit() else None
    if declared is not None and (declared <= 0 or declared > MAX_BODY):
        raise ApiError(413, "请求大小无效或超过 64 MB，请减少附件。")
    if not request.headers.get("content-type", "").startswith("application/json"):
        raise ApiError(415, "请发送 JSON 请求。")
    raw = bytearray()
    try:
        async for chunk in request.stream():
            raw.extend(chunk)
            if len(raw) > MAX_BODY:
                raise ApiError(413, "请求大小无效或超过 64 MB，请减少附件。")
    except ClientDisconnect:
        raise ApiError(400, "请求已中断，请重试。") from None
    if not raw:
        raise ApiError(413, "请求大小无效或超过 64 MB，请减少附件。")
    try:
        return json.loads(raw)
    except (ValueError, UnicodeError):
        raise ApiError(400, "请求必须为 JSON 对象。") from None


async def request_upstream(request, method, path, key, payload=None, *, base, timeout=DEFAULT_TIMEOUT):
    data = json.dumps(payload, ensure_ascii=False).encode() if payload is not None else None
    if data and len(data) > MAX_BODY:
        raise ApiError(400, "请求超过 64 MB，请减少附件或使用素材链接。")
    headers = {
        "Authorization": "Bearer " + key,
        "Content-Type": "application/json",
        "Accept": "application/json",
        "User-Agent": "SeedanceStudio/1.0",
    }
    try:
        response = await request.app.state.client.request(
            method, base + path, content=data, headers=headers, timeout=request_timeout(timeout)
        )
    except httpx.HTTPError:
        raise ApiError(502, "无法连接 API 服务，请检查网络和 API 地址；若正在提交，请先到对应平台控制台确认任务是否已创建。") from None

    if response.status_code >= 400:
        message = f"API 请求失败（HTTP {response.status_code}）。"
        try:
            result = response.json()
            if isinstance(result, dict):
                error = result.get("error")
                if isinstance(error, dict):
                    message = error.get("message") or "API 接口返回错误。"
                    if error.get("code"):
                        message = f"{message} ({error['code']})"
                elif isinstance(error, str):
                    message = error
        except ValueError:
            pass
        status = response.status_code if 400 <= response.status_code <= 599 else 502
        raise ApiError(status, message.replace(key, "[已隐藏]"))

    try:
        return response.json()
    except ValueError:
        raise ApiError(502, "接口响应异常，请稍后重试。") from None


async def store_upload(request, stream, length):
    written = 0
    async for chunk in request.stream():
        written += len(chunk)
        if written > length:
            raise ApiError(413, "视频大小需大于 0 且不超过 200 MB。")
        stream.write(chunk)
    return written
