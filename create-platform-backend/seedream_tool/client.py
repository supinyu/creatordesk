"""Seedream 图片生成与图层拆分客户端（仅使用标准库，兼容 Python 3.9）。"""
import base64
import binascii
import json
import mimetypes
import os
import re
import socket
from pathlib import Path
from urllib.error import HTTPError, URLError
from urllib.parse import urlsplit
from urllib.request import Request, build_opener, HTTPRedirectHandler, urlopen

DEFAULT_BASE_URL = "https://ark.cn-beijing.volces.com/api/v3"
DEFAULT_MODEL = "doubao-seedream-5-5-261028"

IMAGE_TIMEOUT = 300
MAX_BODY = 64 * 1024 * 1024
MAX_IMAGE_BYTES = 30 * 1024 * 1024

IMAGE_FIELDS = frozenset({
    "model", "prompt", "image", "size", "output_format", "background",
    "response_format", "watermark", "layer_decomposition",
    "layer_decomposition_options",
})
IMAGE_MIMES = frozenset({
    "image/jpeg", "image/png", "image/webp", "image/bmp", "image/tiff",
    "image/gif", "image/heic", "image/heif",
})
LAYER_IMAGE_MIMES = frozenset({"image/jpeg", "image/png"})

ENDPOINT = "/images/generations"
USER_AGENT = "SeedreamTool/1.0"
_ENV_FILE = Path(__file__).resolve().parent.parent / ".env"


class SeedreamError(Exception):
    """工具统一错误；kind 为 validation / config / upstream / network。"""

    def __init__(self, kind, message, status=None, code=None):
        super().__init__(message)
        self.kind = kind
        self.message = message
        self.status = status
        self.code = code

    def to_dict(self):
        return {"type": self.kind, "message": self.message, "status": self.status, "code": self.code}

    def __str__(self):
        return self.message


def mask_secret(text, key):
    """把文本中出现的密钥替换为占位符。"""
    if not text or not key:
        return text
    return str(text).replace(key, "[已隐藏]")


def load_dotenv(path=None):
    """读取 KEY=VALUE 形式的 .env，返回 dict，不修改 os.environ。"""
    target = Path(path) if path is not None else _ENV_FILE
    try:
        lines = target.read_text(encoding="utf-8").splitlines()
    except OSError:
        return {}
    values = {}
    for line in lines:
        line = line.strip()
        if not line or line.startswith("#") or "=" not in line:
            continue
        if line.startswith("export "):
            line = line[len("export "):].lstrip()
        key, value = line.split("=", 1)
        key = key.strip()
        value = value.strip()
        if len(value) >= 2 and value[0] == value[-1] and value[0] in "\"'":
            value = value[1:-1]
        if key:
            values[key] = value
    return values


def _validated_base_url(raw):
    if not raw:
        return DEFAULT_BASE_URL
    raw = raw.strip()
    if not raw:
        return DEFAULT_BASE_URL
    if len(raw) > 512 or any(ord(ch) < 33 or ord(ch) > 126 for ch in raw):
        raise SeedreamError("config", "API 地址格式无效。")
    try:
        parsed = urlsplit(raw)
        hostname = parsed.hostname
    except ValueError:
        raise SeedreamError("config", "API 地址格式无效。") from None
    if (parsed.scheme not in {"https", "http"} or not hostname
            or parsed.username or parsed.password or parsed.query or parsed.fragment):
        raise SeedreamError(
            "config", "API 地址需为 http(s):// 开头的完整地址，且不能包含账号密码、查询参数或锚点。")
    return raw.rstrip("/")


def resolve_config(api_key=None, base_url=None, model=None, timeout=None):
    """按 参数 > 环境变量 > .env > 默认值 解析配置。"""
    dotenv = load_dotenv()

    def pick(value, env_name, default):
        for candidate in (value, os.environ.get(env_name), dotenv.get(env_name)):
            if isinstance(candidate, str):
                candidate = candidate.strip()
                if candidate:
                    return candidate
            elif candidate is not None:
                return candidate
        return default

    return {
        "api_key": pick(api_key, "ARK_API_KEY", ""),
        "base_url": _validated_base_url(pick(base_url, "ARK_BASE_URL", DEFAULT_BASE_URL)),
        "model": pick(model, "SEEDREAM_MODEL", DEFAULT_MODEL),
        "timeout": IMAGE_TIMEOUT if timeout is None else timeout,
    }


def _validate_image(value, allowed_mimes, label):
    if not isinstance(value, str) or not value:
        raise ValueError(f"{label}地址无效。")
    if value.startswith("data:"):
        match = re.fullmatch(r"data:([^;,]+);base64,([A-Za-z0-9+/]*={0,2})", value)
        if not match or match[1] not in allowed_mimes:
            raise ValueError(f"{label}编码或文件类型无效。")
        try:
            raw = base64.b64decode(match[2], validate=True)
        except (ValueError, binascii.Error):
            raise ValueError(f"{label} Base64 编码无效。") from None
        if not 0 < len(raw) <= MAX_IMAGE_BYTES:
            raise ValueError(f"{label}需大于 0 且不超过 30 MB。")
        return value
    if any(ord(ch) < 33 or ord(ch) == 127 for ch in value):
        raise ValueError(f"{label}需使用有效的 HTTP(S) 链接。")
    try:
        parsed = urlsplit(value)
        parsed.port
    except ValueError:
        raise ValueError(f"{label}需使用有效的 HTTP(S) 链接。") from None
    if (parsed.scheme not in {"https", "http"} or not parsed.hostname
            or parsed.username is not None or parsed.password is not None):
        raise ValueError(f"{label}需使用无账号密码的 HTTP(S) 链接。")
    return value


def _validate_image_size(size, layer=False):
    presets = {"auto", "1K", "1.5K", "2K"} if layer else {"1K", "1.5K", "2K"}
    if isinstance(size, str) and size in presets:
        return size
    if layer or not isinstance(size, str):
        raise ValueError("图片尺寸配置无效。")
    match = re.fullmatch(r"([1-9][0-9]*)x([1-9][0-9]*)", size)
    if not match:
        raise ValueError("图片尺寸需为 1K、1.5K、2K 或 宽x高。")
    width, height = map(int, match.groups())
    pixels = width * height
    if not 921600 <= pixels <= 4624220:
        raise ValueError("图片总像素需在 921600–4624220 之间。")
    if width * 16 < height or height * 16 < width:
        raise ValueError("图片宽高比需在 1/16–16 之间。")
    return size


def _validated_request(body):
    if not isinstance(body, dict):
        raise ValueError("请求必须为 JSON 对象。")
    unknown = set(body) - IMAGE_FIELDS
    if unknown:
        raise ValueError("包含不支持的字段：" + ", ".join(sorted(map(str, unknown))) + "。")
    if not isinstance(body.get("model"), str) or not re.fullmatch(r"[a-zA-Z0-9_.-]{1,160}", body["model"]):
        raise ValueError("请填写有效的模型 ID 或 Endpoint ID。")
    response_format = body.get("response_format", "url")
    if response_format != "url":
        raise ValueError("图片响应格式仅支持 url。")
    layer = body.get("layer_decomposition", False)
    if type(layer) is not bool:
        raise ValueError("图层拆分配置无效。")
    validated = {"model": body["model"], "response_format": "url"}

    if layer:
        if "background" in body or "watermark" in body:
            raise ValueError("图层拆分不支持背景或水印配置。")
        if "prompt" in body:
            prompt = body["prompt"]
            if not isinstance(prompt, str):
                raise ValueError("拆分提示词需为字符串。")
            if prompt.strip():
                validated["prompt"] = prompt
        image = body.get("image")
        if isinstance(image, list):
            if len(image) != 1:
                raise ValueError("图层拆分必须且只能提供一张图片。")
            image = image[0]
        if not isinstance(image, str):
            raise ValueError("图层拆分必须且只能提供一张图片。")
        validated["image"] = _validate_image(image, LAYER_IMAGE_MIMES, "拆分图片")
        if "size" in body:
            validated["size"] = _validate_image_size(body["size"], layer=True)
        output_format = body.get("output_format", "png")
        if output_format != "png":
            raise ValueError("图层拆分输出格式仅支持 png。")
        options = body.get("layer_decomposition_options", {})
        if not isinstance(options, dict):
            raise ValueError("图层拆分选项无效。")
        unknown_options = set(options) - {"max_images", "text_recognition"}
        if unknown_options:
            raise ValueError("图层拆分包含不支持的选项。")
        max_images = options.get("max_images", 30)
        if type(max_images) is not int or not 2 <= max_images <= 100:
            raise ValueError("最大输出图片数需为 2–100 的整数。")
        text_recognition = options.get("text_recognition", False)
        if type(text_recognition) is not bool:
            raise ValueError("富文本 OCR 配置无效。")
        validated.update({
            "layer_decomposition": True,
            "output_format": "png",
            "layer_decomposition_options": {
                "max_images": max_images,
                "text_recognition": text_recognition,
            },
        })
        return validated

    if "layer_decomposition_options" in body:
        raise ValueError("仅图层拆分支持 layer_decomposition_options。")
    prompt = body.get("prompt")
    if not isinstance(prompt, str) or not prompt.strip():
        raise ValueError("请填写非空提示词。")
    validated["prompt"] = prompt
    if "layer_decomposition" in body:
        validated["layer_decomposition"] = False
    if "image" in body:
        image = body["image"]
        if isinstance(image, str):
            validated["image"] = _validate_image(image, IMAGE_MIMES, "图片")
        elif isinstance(image, list):
            if len(image) > 10:
                raise ValueError("参考图片最多 10 张。")
            images = [
                _validate_image(item, IMAGE_MIMES, f"第 {index} 张图片")
                for index, item in enumerate(image, 1)
            ]
            if images:
                validated["image"] = images
        else:
            raise ValueError("图片需为链接字符串或字符串数组。")
    if "size" in body:
        validated["size"] = _validate_image_size(body["size"])
    output_format = body.get("output_format")
    if "output_format" in body:
        if not isinstance(output_format, str) or output_format not in {"png", "jpeg"}:
            raise ValueError("图片输出格式仅支持 png 或 jpeg。")
        validated["output_format"] = output_format
    background = body.get("background")
    if "background" in body:
        if not isinstance(background, str) or background not in {"auto", "opaque", "transparent"}:
            raise ValueError("图片背景仅支持 auto、opaque 或 transparent。")
        validated["background"] = background
    if background == "transparent":
        if output_format not in {None, "png"}:
            raise ValueError("透明背景必须使用 png 输出格式。")
        validated["output_format"] = "png"
    if "watermark" in body:
        if type(body["watermark"]) is not bool:
            raise ValueError("水印配置必须为布尔值。")
        validated["watermark"] = body["watermark"]
    return validated


def validate_image_request(body):
    """校验图片生成/图层拆分请求，返回规范化后的 payload。"""
    try:
        return _validated_request(body)
    except SeedreamError:
        raise
    except ValueError as exc:
        raise SeedreamError("validation", str(exc)) from None


def to_image_input(source, layer=False):
    """把 data URL、HTTP(S) URL 或本地文件路径转为可作为 image 的字符串。"""
    allowed = LAYER_IMAGE_MIMES if layer else IMAGE_MIMES
    label = "拆分图片" if layer else "图片"
    if not isinstance(source, str) or not source:
        raise SeedreamError("validation", f"{label}地址无效。")
    try:
        if source.startswith("data:") or source.startswith(("http://", "https://")):
            return _validate_image(source, allowed, label)
    except ValueError as exc:
        raise SeedreamError("validation", str(exc)) from None

    try:
        path = Path(source).expanduser()
    except (OSError, ValueError):
        raise SeedreamError("validation", f"{label}路径无效：{source}。") from None
    if not path.exists():
        raise SeedreamError("validation", f"{label}文件不存在：{source}。")
    if not path.is_file():
        raise SeedreamError("validation", f"{label}路径不是文件：{source}。")

    mime = mimetypes.guess_type(str(path))[0]
    if not mime:
        raise SeedreamError("validation", f"无法识别{label}类型：{source}。")
    if mime not in allowed:
        raise SeedreamError("validation", f"{label}格式不支持：{mime}。")
    try:
        size = path.stat().st_size
    except OSError:
        raise SeedreamError("validation", f"无法读取{label}文件：{source}。") from None
    if size <= 0:
        raise SeedreamError("validation", f"{label}文件为空：{source}。")
    if size > MAX_IMAGE_BYTES:
        raise SeedreamError("validation", f"{label}文件超过 30 MB 限制：{source}。")
    try:
        raw = path.read_bytes()
    except OSError:
        raise SeedreamError("validation", f"无法读取{label}文件：{source}。") from None
    return "data:%s;base64,%s" % (mime, base64.b64encode(raw).decode("ascii"))


def _image_list(images):
    if images is None:
        return []
    if isinstance(images, str):
        return [images]
    return [item for item in images if isinstance(item, str) and item]


def build_generate_request(prompt, images=None, size="2K", output_format="png",
                           background="auto", watermark=False, model=None):
    """构造图片生成请求并通过校验。"""
    sources = _image_list(images)
    payload = {
        "model": model or DEFAULT_MODEL,
        "prompt": prompt,
        "size": size,
        "output_format": output_format,
        "background": background,
        "watermark": watermark,
        "response_format": "url",
    }
    if sources:
        converted = [to_image_input(source) for source in sources]
        payload["image"] = converted[0] if len(converted) == 1 else converted
    return validate_image_request(payload)


def build_layers_request(image, prompt=None, size="auto", max_images=30, ocr=False, model=None):
    """构造图层拆分请求并通过校验。"""
    payload = {
        "model": model or DEFAULT_MODEL,
        "image": to_image_input(image, layer=True),
        "layer_decomposition": True,
        "output_format": "png",
        "size": size,
        "layer_decomposition_options": {
            "max_images": max_images,
            "text_recognition": ocr,
        },
        "response_format": "url",
    }
    if isinstance(prompt, str) and prompt.strip():
        payload["prompt"] = prompt
    return validate_image_request(payload)


class _NoRedirect(HTTPRedirectHandler):
    def redirect_request(self, req, fp, code, msg, headers, newurl):
        # 不跟随重定向，避免把 Authorization 转发到其他主机。
        return None


def _parse_http_error(exc, key):
    code = None
    try:
        result = json.loads(exc.read(1024 * 1024))
        error = result.get("error") or {}
        message = error.get("message") or "API 接口返回错误。"
        code = error.get("code")
        if code:
            message = f"{message} ({code})"
    except Exception:
        message = f"API 请求失败（HTTP {exc.code}）。"
        code = None
    return SeedreamError("upstream", mask_secret(str(message), key), status=exc.code, code=code)


def call_upstream(payload, api_key, base_url=None, timeout=IMAGE_TIMEOUT):
    """POST /images/generations 并返回解析后的 JSON。"""
    key = (api_key or "").strip()
    if not key:
        raise SeedreamError("config", "请配置 ARK_API_KEY 或在 .env 中设置。")
    base = _validated_base_url(base_url)
    data = json.dumps(payload, ensure_ascii=False).encode("utf-8")
    if len(data) > MAX_BODY:
        raise SeedreamError("validation", "请求超过 64 MB，请减少附件或使用素材链接。")
    request = Request(base + ENDPOINT, data=data, method="POST", headers={
        "Authorization": "Bearer " + key,
        "Content-Type": "application/json",
        "Accept": "application/json",
        "User-Agent": USER_AGENT,
    })
    try:
        with build_opener(_NoRedirect()).open(request, timeout=timeout) as response:
            raw = response.read()
        return json.loads(raw)
    except HTTPError as exc:
        raise _parse_http_error(exc, key) from None
    except (URLError, TimeoutError, socket.timeout):
        raise SeedreamError("network", "无法连接 API 服务，请检查网络和 API 地址。") from None
    except Exception:
        raise SeedreamError("upstream", "接口响应异常，请稍后重试。") from None


def _is_image_url(url):
    if not isinstance(url, str) or not url:
        return False
    if url.startswith("data:"):
        return bool(re.fullmatch(r"data:image/[^;,]+;base64,[A-Za-z0-9+/]*={0,2}", url))
    if any(ord(ch) < 33 or ord(ch) == 127 for ch in url):
        return False
    try:
        parsed = urlsplit(url)
        parsed.port
    except ValueError:
        return False
    return (parsed.scheme in {"https", "http"} and bool(parsed.hostname)
            and parsed.username is None and parsed.password is None)


def generate_image(prompt, images=None, size="2K", output_format="png", background="auto",
                   watermark=False, model=None, api_key=None, base_url=None, timeout=IMAGE_TIMEOUT):
    """生成图片，返回 {"model", "images": [{"url", "size", "output_format", "background"}]}。"""
    config = resolve_config(api_key=api_key, base_url=base_url, model=model, timeout=timeout)
    payload = build_generate_request(prompt, images, size=size, output_format=output_format,
                                     background=background, watermark=watermark, model=config["model"])
    result = call_upstream(payload, config["api_key"], config["base_url"], config["timeout"])
    data = result.get("data") if isinstance(result, dict) else None
    images_out = []
    for item in data if isinstance(data, list) else []:
        if not isinstance(item, dict):
            continue
        url = item.get("url")
        if not _is_image_url(url):
            continue
        images_out.append({
            "url": url,
            "size": item.get("size") or payload.get("size"),
            "output_format": item.get("output_format") or payload.get("output_format"),
            "background": item.get("background") or payload.get("background"),
        })
    if not images_out:
        raise SeedreamError("upstream", "接口未返回有效的图片链接。")
    return {"model": config["model"], "images": images_out}


def _layer_item(item, is_base, payload):
    z_index = item.get("z_index")
    if type(z_index) is not int:
        z_index = 0
    name = item.get("name")
    if not isinstance(name, str) or not name.strip():
        name = "底图" if is_base else ""
    description = item.get("description")
    if not isinstance(description, str):
        description = ""
    bounding_box = item.get("bounding_box")
    if not isinstance(bounding_box, dict):
        bounding_box = None
    text_recognition = item.get("text_recognition")
    if not isinstance(text_recognition, dict):
        text_recognition = None
    return {
        "is_base": is_base,
        "z_index": z_index,
        "url": item["url"],
        "size": item.get("size") or payload.get("size"),
        "name": name,
        "description": description,
        "bounding_box": bounding_box,
        "text_recognition": text_recognition,
    }


def decompose_layers(image, prompt=None, size="auto", max_images=30, ocr=False, model=None,
                     api_key=None, base_url=None, timeout=IMAGE_TIMEOUT):
    """拆分图层，返回 {"model", "base_image", "layers"}。"""
    config = resolve_config(api_key=api_key, base_url=base_url, model=model, timeout=timeout)
    payload = build_layers_request(image, prompt=prompt, size=size, max_images=max_images,
                                   ocr=ocr, model=config["model"])
    result = call_upstream(payload, config["api_key"], config["base_url"], config["timeout"])
    data = result.get("data") if isinstance(result, dict) else None
    items = [item for item in (data if isinstance(data, list) else [])
             if isinstance(item, dict) and _is_image_url(item.get("url"))]
    if not items:
        raise SeedreamError("upstream", "接口未返回有效的图层结果。")

    base_index = next((index for index, item in enumerate(items) if not isinstance(item.get("bounding_box"), dict)), None)
    if base_index is None:
        base_index = next((index for index, item in enumerate(items) if item.get("z_index") == 0), 0)
    base_item = _layer_item(items[base_index], True, payload)
    if not base_item["name"]:
        base_item["name"] = "底图"

    others = [item for index, item in enumerate(items) if index != base_index]
    others.sort(key=lambda item: item.get("z_index") if type(item.get("z_index")) is int else 0)
    layers = []
    for index, item in enumerate(others, 1):
        layer = _layer_item(item, False, payload)
        if not layer["name"]:
            layer["name"] = f"图层 {index}"
        layers.append(layer)
    return {"model": config["model"], "base_image": base_item, "layers": layers}


_EXT_BY_TYPE = {"image/png": "png", "image/jpeg": "jpeg", "image/webp": "webp", "image/gif": "gif"}
_EXT_BY_SUFFIX = {".png": "png", ".jpg": "jpeg", ".jpeg": "jpeg", ".webp": "webp", ".gif": "gif"}


def download_file(url, out_dir, prefix="seedream", index=1):
    """下载 http(s) 图片到 out_dir，失败返回 None。"""
    if not isinstance(url, str) or not _is_image_url(url) or url.startswith("data:"):
        return None
    try:
        directory = Path(out_dir).expanduser()
        directory.mkdir(parents=True, exist_ok=True)
        request = Request(url, headers={"User-Agent": USER_AGENT})
        with urlopen(request, timeout=60) as response:
            raw = response.read()
            content_type = (response.headers.get("Content-Type") or "").split(";")[0].strip().lower()
        suffix = Path(urlsplit(url).path).suffix.lower()
        ext = _EXT_BY_SUFFIX.get(suffix) or _EXT_BY_TYPE.get(content_type) or "png"
        target = directory / f"{prefix}-{index}.{ext}"
        target.write_bytes(raw)
        return str(target.resolve())
    except Exception:
        return None
