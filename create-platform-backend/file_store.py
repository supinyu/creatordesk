"""下载落盘：把远程文件、文本与原始字节原子写入项目 outputs 目录。"""
import os
import re
import tempfile
from datetime import datetime
from pathlib import Path
from urllib.parse import urlsplit

import httpx

from server_tool import ApiError, request_timeout

ROOT = Path(__file__).resolve().parent
OUTPUT_DIR = ROOT / "outputs"

KINDS = ("video", "image", "layers", "audio", "subtitle")
DEFAULT_EXTENSIONS = {"subtitle": "srt", "audio": "mp3"}
MAX_BYTES = 100 * 1024 * 1024
MAX_REMOTE_BYTES = 512 * 1024 * 1024
MAX_INDEX_FILES = 5000
REMOTE_TIMEOUT = 900
CHUNK_SIZE = 1024 * 1024

CONTENT_TYPE_EXTENSIONS = {
    "video/mp4": "mp4",
    "video/quicktime": "mov",
    "video/webm": "webm",
    "image/png": "png",
    "image/jpeg": "jpg",
    "image/webp": "webp",
    "image/gif": "gif",
    "image/bmp": "bmp",
    "image/tiff": "tiff",
    "audio/mpeg": "mp3",
    "audio/mp3": "mp3",
    "audio/wav": "wav",
    "audio/x-wav": "wav",
    "audio/mp4": "m4a",
    "audio/aac": "aac",
    "audio/ogg": "ogg",
    "audio/flac": "flac",
    "text/plain": "txt",
    "application/json": "json",
    "application/zip": "zip",
}

_INVALID_SLUG = re.compile(r"[^A-Za-z0-9._-]+")
_EXTENSION = re.compile(r"[A-Za-z0-9]{1,8}")


def _kind_dir(kind):
    """校验 kind 白名单并返回 outputs 下对应目录（未创建）。"""
    if kind not in KINDS:
        raise ApiError(400, "不支持的文件类型，仅支持 video、image、layers、audio、subtitle。")
    return OUTPUT_DIR / kind


def _clean_name(filename):
    """取文件名最后一段，去掉路径分隔符、`..` 与控制字符。"""
    raw = "" if filename is None else str(filename)
    return raw.replace("\\", "/").rsplit("/", 1)[-1].replace("..", "")


def _filename_extension(filename):
    name = _clean_name(filename)
    if "." not in name:
        return None
    extension = name.rsplit(".", 1)[1].lower()
    return extension if _EXTENSION.fullmatch(extension) else None


def _content_type_extension(content_type):
    mime = (content_type or "").split(";")[0].strip().lower()
    return CONTENT_TYPE_EXTENSIONS.get(mime)


def _url_extension(url):
    if not url:
        return None
    extension = Path(urlsplit(url).path).suffix.lstrip(".").lower()
    return extension if _EXTENSION.fullmatch(extension) else None


def _slug(filename, kind):
    """只保留 [A-Za-z0-9._-]；清洗后为空时回退为 kind。"""
    stem = _clean_name(filename)
    if "." in stem:
        stem = stem.rsplit(".", 1)[0]
    stem = _INVALID_SLUG.sub("", stem).strip(".-_")[:60]
    return stem or kind


def _resolve_target(kind, filename, content_type=None, url=None):
    """推导扩展名并返回 (目标目录, 最终文件路径)，同时做路径穿越校验。"""
    directory = _kind_dir(kind)
    extension = (
        _filename_extension(filename)
        or _content_type_extension(content_type)
        or _url_extension(url)
        or DEFAULT_EXTENSIONS.get(kind)
        or "bin"
    )
    name = f"{datetime.now().strftime('%Y%m%d-%H%M%S')}-{_slug(filename, kind)}.{extension}"
    directory.mkdir(parents=True, exist_ok=True)
    base = directory.resolve()
    target = (base / name).resolve()
    if target.parent != base:
        raise ApiError(400, "文件名无效。")
    return base, target


def _remove(path):
    try:
        os.unlink(path)
    except OSError:
        pass


def _write_atomic(target, chunks):
    """同目录临时文件写入后 os.replace，失败时删除临时文件；文件权限 0600。"""
    fd, temp_path = tempfile.mkstemp(prefix=".tmp-", suffix=".part", dir=str(target.parent))
    try:
        with os.fdopen(fd, "wb") as handle:
            for chunk in chunks:
                handle.write(chunk)
            handle.flush()
            os.fsync(handle.fileno())
        os.chmod(temp_path, 0o600)
        os.replace(temp_path, target)
    except BaseException:
        _remove(temp_path)
        raise


def _result(target):
    return {"path": target.relative_to(ROOT).as_posix(), "size": target.stat().st_size}


def _validate_url(url):
    if not isinstance(url, str):
        raise ApiError(400, "远程地址需为 http:// 或 https:// 开头的完整链接。")
    value = url.strip()
    if not value or len(value) > 4096 or any(ord(ch) < 33 or ord(ch) == 127 for ch in value):
        raise ApiError(400, "远程地址需为 http:// 或 https:// 开头的完整链接。")
    try:
        parsed = urlsplit(value)
        parsed.port
    except ValueError:
        raise ApiError(400, "远程地址需为 http:// 或 https:// 开头的完整链接。") from None
    if (parsed.scheme not in {"http", "https"} or not parsed.hostname
            or parsed.username is not None or parsed.password is not None):
        raise ApiError(400, "远程地址需为 http:// 或 https:// 开头的完整链接。")
    return value


def save_text(kind, text, filename=None):
    """把文本以 UTF-8 原子写入 outputs/<kind>/，返回 {"path", "size"}。"""
    _kind_dir(kind)
    if not isinstance(text, str):
        raise ApiError(400, "文本内容无效。")
    _, target = _resolve_target(kind, filename)
    _write_atomic(target, [text.encode("utf-8")])
    return _result(target)


def save_bytes(kind, data, filename=None, content_type=None):
    """把原始字节原子写入 outputs/<kind>/，单文件上限 100MB。"""
    _kind_dir(kind)
    if not isinstance(data, (bytes, bytearray)):
        raise ApiError(400, "文件内容无效。")
    if len(data) > MAX_BYTES:
        raise ApiError(413, "文件大小不能超过 100 MB。")
    _, target = _resolve_target(kind, filename, content_type)
    _write_atomic(target, [bytes(data)])
    return _result(target)


def save_remote(kind, url, filename=None, timeout=REMOTE_TIMEOUT):
    """用 httpx 流式下载远程文件写入 outputs/<kind>/，上限 512MB，超时默认 900 秒。"""
    _kind_dir(kind)
    url = _validate_url(url)
    try:
        with httpx.Client(
            timeout=request_timeout(timeout),
            follow_redirects=True,
            headers={"User-Agent": "SeedanceStudio/1.0"},
        ) as client:
            with client.stream("GET", url) as response:
                if response.status_code >= 400:
                    raise ApiError(502, f"远程文件下载失败（HTTP {response.status_code}）。")
                declared = response.headers.get("content-length", "")
                if declared.isdigit() and int(declared) > MAX_REMOTE_BYTES:
                    raise ApiError(413, "远程文件超过 512 MB，无法保存。")
                _, target = _resolve_target(kind, filename, response.headers.get("content-type"), url)

                def chunks():
                    total = 0
                    for chunk in response.iter_bytes(CHUNK_SIZE):
                        total += len(chunk)
                        if total > MAX_REMOTE_BYTES:
                            raise ApiError(413, "远程文件超过 512 MB，无法保存。")
                        yield chunk

                _write_atomic(target, chunks())
                return _result(target)
    except httpx.TimeoutException:
        raise ApiError(504, f"远程文件下载超时（{int(timeout)} 秒），请稍后重试。") from None
    except httpx.HTTPError:
        raise ApiError(502, "无法下载远程文件，请检查链接是否可访问。") from None


def list_outputs(limit=MAX_INDEX_FILES):
    """列出 outputs/<kind>/ 下已落盘的普通文件，按修改时间倒序，最多 limit 条。"""
    files = []
    for kind in KINDS:
        directory = OUTPUT_DIR / kind
        try:
            entries = list(os.scandir(directory))
        except OSError:
            continue
        for entry in entries:
            if entry.name.startswith("."):
                continue
            try:
                if not entry.is_file():
                    continue
                st = entry.stat()
            except OSError:
                continue
            files.append({
                "kind": kind,
                "path": Path(entry.path).relative_to(ROOT).as_posix(),
                "name": entry.name,
                "size": st.st_size,
                "mtime": int(st.st_mtime * 1000),
            })
    files.sort(key=lambda item: item["mtime"], reverse=True)
    return files[:limit]


def resolve_media(rel_path):
    """把 outputs/<kind>/<filename> 解析为真实文件路径，拒绝任何越界访问。"""
    if not isinstance(rel_path, str):
        raise ApiError(400, "文件路径无效。")
    raw = rel_path
    if (not raw or len(raw) > 512 or "\\" in raw
            or any(ord(ch) < 32 or ord(ch) == 127 for ch in raw)):
        raise ApiError(400, "文件路径无效。")
    parts = raw.split("/")
    if (len(parts) != 3 or parts[0] != "outputs" or parts[1] not in KINDS
            or not parts[2] or parts[2] in {".", ".."} or ".." in parts[2]):
        raise ApiError(400, "文件路径无效。")
    kind = parts[1]
    base = (OUTPUT_DIR / kind).resolve()
    target = (base / parts[2]).resolve()
    if target.parent != base:
        raise ApiError(400, "文件路径无效。")
    if not target.is_file():
        raise ApiError(404, "文件不存在。")
    return target
