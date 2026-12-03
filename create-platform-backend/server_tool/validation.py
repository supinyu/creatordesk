"""请求参数校验：视频任务、图片生成与 API 地址。"""
import base64
import binascii
import re
from urllib.parse import urlsplit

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
MAX_IMAGE_BYTES = 30 * 1024 * 1024


def validate_base_url(raw, default_base):
    if not raw:
        return default_base
    # Header values are ASCII; reject control characters and oversized input.
    if len(raw) > 512 or any(ord(ch) < 33 or ord(ch) > 126 for ch in raw):
        raise ValueError("API 地址格式无效。")
    parsed = urlsplit(raw)
    if (parsed.scheme not in {"https", "http"} or not parsed.hostname
            or parsed.username or parsed.password or parsed.query or parsed.fragment):
        raise ValueError("API 地址需为 http(s):// 开头的完整地址，且不能包含账号密码、查询参数或锚点。")
    return raw.rstrip("/")


def validate_task(body):
    if not isinstance(body, dict):
        raise ValueError("请求必须为 JSON 对象。")
    if not isinstance(body.get("model"), str) or not re.fullmatch(r"[a-zA-Z0-9_.-]{1,160}", body["model"]):
        raise ValueError("请填写有效的模型 ID 或 Endpoint ID。")
    content = body.get("content")
    if not isinstance(content, list) or not 1 <= len(content) <= 51:
        raise ValueError("请提供提示词或参考素材，最多 50 个参考素材。")
    counts = {"image": 0, "video": 0, "audio": 0, "text": 0}
    validated = []
    mimes = {
        "image": {"image/jpeg", "image/png", "image/webp", "image/gif", "image/bmp", "image/tiff"},
        "audio": {"audio/mpeg", "audio/mp3", "audio/wav", "audio/x-wav"},
    }
    for item in content:
        if not isinstance(item, dict):
            raise ValueError("参考素材格式无效。")
        kind = item.get("type")
        if kind == "text":
            text = item.get("text")
            if not isinstance(text, str) or not text.strip() or len(text) > 3000:
                raise ValueError("提示词需为 1–3000 字符。")
            counts["text"] += 1
            if counts["text"] > 1:
                raise ValueError("仅允许一段提示词。")
            validated.append({"type": "text", "text": text})
            continue
        if kind not in {"image_url", "audio_url", "video_url"}:
            raise ValueError("仅支持图片、音频、视频参考。")
        category = kind.split("_")[0]
        counts[category] += 1
        if counts[category] > (30 if category == "image" else 10):
            raise ValueError("参考素材数量超过模型限制。")
        obj = item.get(kind)
        url = obj.get("url") if isinstance(obj, dict) else None
        if not isinstance(url, str):
            raise ValueError("缺少素材地址。")
        if url.startswith("data:"):
            if category == "video":
                raise ValueError("视频请使用可公开访问的链接。")
            match = re.fullmatch(r"data:([^;,]+);base64,([A-Za-z0-9+/=]+)", url)
            if not match or match[1] not in mimes[category]:
                raise ValueError("附件编码或文件类型无效。")
            try:
                raw = base64.b64decode(match[2], validate=True)
            except (ValueError, binascii.Error):
                raise ValueError("附件 Base64 编码无效。")
            if not 0 < len(raw) < (30 if category == "image" else 15) * 1024 * 1024:
                raise ValueError("附件大小超过限制。")
        else:
            parsed = urlsplit(url)
            is_public_url = parsed.scheme in {"https", "http"} and parsed.hostname and not parsed.username and not parsed.password
            is_asset = bool(re.fullmatch(r"asset://[a-zA-Z0-9_-]+", url))
            if not is_public_url and not is_asset:
                raise ValueError("素材需使用有效的公网链接或 asset:// 素材 ID。")
        validated.append({"type": kind, kind: {"url": url}, "role": "reference_" + category})
    ratio = body.get("ratio", "16:9")
    if ratio not in {"16:9", "9:16", "1:1", "4:3", "3:4", "21:9", "adaptive"}:
        raise ValueError("不支持此视频画幅。")
    duration = body.get("duration", 10)
    if type(duration) is not int or duration != -1 and not 4 <= duration <= 30:
        raise ValueError("视频时长需为 4–30 秒，或 -1（智能时长）。")
    resolution = body.get("resolution", "720p")
    # Premium 4K uses the same model and task API; permission is checked upstream.
    if resolution not in {"480p", "720p", "1080p", "4k"}:
        raise ValueError("不支持此视频画质。")
    audio = body.get("generate_audio", True)
    if type(audio) is not bool:
        raise ValueError("音频配置无效。")
    return {"model": body["model"], "content": validated, "ratio": ratio,
            "duration": duration, "resolution": resolution, "generate_audio": audio}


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


def validate_image_request(body):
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
