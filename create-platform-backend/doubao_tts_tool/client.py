"""豆包语音合成大模型 2.0 客户端（火山引擎 HTTP 单向流式接口）。"""
import base64
import json
import os
import re
import uuid
from collections.abc import Mapping
from pathlib import Path

import httpx

DEFAULT_ENDPOINT = "https://openspeech.bytedance.com/api/v3/tts/unidirectional"
DEFAULT_RESOURCE_ID = "seed-tts-2.0"
DEFAULT_MODEL = "seed-tts-2.0-standard"
DEFAULT_SPEAKER = "zh_female_vv_uranus_bigtts"

TEXT_LIMIT = 2000
RATE_MIN = 0.5
RATE_MAX = 2.0
VOLUME_MIN = 0
VOLUME_MAX = 100

REQUEST_FIELDS = frozenset({"text", "voice", "rate", "volume", "model"})

# 音色以火山引擎控制台实际可用为准；此处仅列出默认预设，也可直接填写其他音色 ID。
VOICE_PRESETS = (
    {"value": "zh_female_vv_uranus_bigtts", "label": "Vivi 2.0 · 女声（默认）"},
    {"value": "zh_female_xiaohe_uranus_bigtts", "label": "小何 2.0 · 女声"},
    {"value": "zh_female_tuanzi_uranus_bigtts", "label": "团子 2.0 · 女声"},
    {"value": "zh_male_yunzhou_uranus_bigtts", "label": "云舟 2.0 · 男声"},
    {"value": "zh_male_xiaotian_uranus_bigtts", "label": "小天 2.0 · 男声"},
)

VOICE_PATTERN = r"[A-Za-z0-9_.-]{1,64}"
_ENV_FILE = Path(__file__).resolve().parent.parent / ".env"
_TIMEOUT = 120.0


class TtsError(Exception):
    """语音合成业务错误，携带可直接返回给前端的 HTTP 状态码与中文消息。"""

    def __init__(self, message, status=502):
        # 兼容 TtsError("...", status=503) 与 TtsError(503, "...") 两种写法。
        if isinstance(message, int) and isinstance(status, str):
            message, status = status, message
        super().__init__(message)
        self.status = int(status)
        self.message = str(message)


def load_env(path=None):
    """读取 KEY=VALUE 形式的 .env，只补充 os.environ 中不存在的键；重复调用无副作用。"""
    target = Path(path) if path is not None else _ENV_FILE
    try:
        lines = target.read_text(encoding="utf-8").splitlines()
    except OSError:
        return
    for line in lines:
        line = line.strip()
        if not line or line.startswith("#") or "=" not in line:
            continue
        if line.startswith("export "):
            line = line[len("export "):].lstrip()
        key, value = line.split("=", 1)
        key = key.strip()
        value = re.split(r"\s+#", value.strip(), 1)[0].strip()
        if len(value) >= 2 and value[0] == value[-1] and value[0] in "\"'":
            value = value[1:-1]
        if key and key not in os.environ:
            os.environ[key] = value


load_env()


def resolve_config():
    """读取豆包语音合成配置；缺省时回退到默认值。"""
    def pick(name, default):
        value = os.environ.get(name)
        if isinstance(value, str):
            value = value.strip()
            if value:
                return value
        return default

    api_key = pick("DOUBAO_TTS_API_KEY", "")
    return {
        "has_key": bool(api_key),
        "endpoint": pick("DOUBAO_TTS_ENDPOINT", DEFAULT_ENDPOINT),
        "resource_id": pick("DOUBAO_TTS_RESOURCE_ID", DEFAULT_RESOURCE_ID),
        "model": pick("DOUBAO_TTS_MODEL", DEFAULT_MODEL),
        "speaker": pick("DOUBAO_TTS_SPEAKER", DEFAULT_SPEAKER),
    }


def validate_request(payload):
    """校验语音合成请求，返回规范化后的 {"text", "voice", "rate", "volume", "model"}。"""
    if not isinstance(payload, Mapping):
        raise ValueError("请求必须为 JSON 对象。")
    unknown = set(payload) - REQUEST_FIELDS
    if unknown:
        raise ValueError("包含不支持的字段：" + ", ".join(sorted(map(str, unknown))) + "。")

    text = payload.get("text")
    if not isinstance(text, str) or not 1 <= len(text.strip()) <= TEXT_LIMIT:
        raise ValueError(f"请填写 1–{TEXT_LIMIT} 字符的待合成文本。")
    text = text.strip()

    voice = payload.get("voice")
    if voice is not None and not isinstance(voice, str):
        raise ValueError("音色 ID 需为字符串。")
    voice = (voice or "").strip()
    if not voice:
        voice = resolve_config()["speaker"]
    if not re.fullmatch(VOICE_PATTERN, voice):
        raise ValueError("音色 ID 仅支持字母、数字、下划线、点和连字符，长度 1–64。")

    rate = payload.get("rate", 1.0)
    if isinstance(rate, bool) or not isinstance(rate, (int, float)) or not RATE_MIN <= rate <= RATE_MAX:
        raise ValueError(f"语速需为 {RATE_MIN}–{RATE_MAX} 之间的数字。")

    volume = payload.get("volume", 50)
    if type(volume) is not int or not VOLUME_MIN <= volume <= VOLUME_MAX:
        raise ValueError(f"音量需为 {VOLUME_MIN}–{VOLUME_MAX} 的整数。")

    model = payload.get("model")
    if isinstance(model, str):
        model = model.strip()
        if not model:
            model = None
    elif model is not None:
        raise ValueError("模型 ID 仅支持字母、数字、下划线、点和连字符，长度 1–64。")
    if model is not None and not re.fullmatch(VOICE_PATTERN, model):
        raise ValueError("模型 ID 仅支持字母、数字、下划线、点和连字符，长度 1–64。")

    return {"text": text, "voice": voice, "rate": float(rate), "volume": volume, "model": model}


def _clamp(value, low, high):
    return max(low, min(high, value))


def _request_body(text, speaker, speech_rate, loudness_rate, model):
    audio_params = {
        "format": "mp3",
        "sample_rate": 24000,
        "speech_rate": speech_rate,
        "loudness_rate": loudness_rate,
    }
    req_params = {"text": text, "speaker": speaker, "audio_params": audio_params}
    if model:
        req_params["model"] = model
    return {"req_params": req_params}


def _decode_chunk(data):
    try:
        return base64.b64decode(data)
    except (ValueError, TypeError):
        raise TtsError(502, "豆包语音合成返回了无法解析的音频数据，请稍后重试。") from None


def synthesize_speech(text, voice=None, rate=None, volume=None, model=None, api_key=None):
    """调用豆包语音合成 2.0，成功返回 MP3 字节；不打印文本、音色或密钥。"""
    config = resolve_config()
    key = (api_key or "").strip() or os.environ.get("DOUBAO_TTS_API_KEY", "").strip()
    if not key:
        raise TtsError(
            503,
            "未配置豆包语音合成 API Key，请在「API 配置 → 语音合成」填写或设置 DOUBAO_TTS_API_KEY",
        )

    speaker = (voice or "").strip() or config["speaker"]
    speech_rate = _clamp(int(round(((1.0 if rate is None else rate) - 1) * 100)), -50, 100)
    loudness_rate = _clamp(int(50 if volume is None else volume) - 50, -50, 100)
    body = _request_body(text, speaker, speech_rate, loudness_rate, model)

    headers = {
        "X-Api-Key": key,
        "X-Api-Resource-Id": config["resource_id"],
        "X-Api-Request-Id": str(uuid.uuid4()),
        "Content-Type": "application/json",
        "Accept": "application/json",
    }

    chunks = []
    try:
        with httpx.stream(
            "POST", config["endpoint"], headers=headers, json=body, timeout=_TIMEOUT
        ) as response:
            if not 200 <= response.status_code < 300:
                raise TtsError(502, f"豆包语音合成请求失败（HTTP {response.status_code}）")
            for line in response.iter_lines():
                if not line or not line.strip():
                    continue
                try:
                    event = json.loads(line)
                except (ValueError, TypeError):
                    # 容忍非 JSON 行与流结束时的残缺行。
                    continue
                if not isinstance(event, dict):
                    continue
                code = event.get("code")
                if code == 0:
                    data = event.get("data")
                    if data:
                        chunks.append(_decode_chunk(data))
                    continue
                if code == 20000000:
                    break
                message = event.get("message")
                detail = str(message).strip() if message else ""
                if detail:
                    raise TtsError(502, f"豆包语音合成失败：{detail}")
                raise TtsError(502, f"豆包语音合成失败（错误码 {code}）。")
    except httpx.HTTPError:
        raise TtsError(502, "豆包语音合成服务连接失败，请稍后重试。") from None

    if not chunks:
        raise TtsError(502, "豆包语音合成返回了空音频，请稍后重试")
    return b"".join(chunks)
