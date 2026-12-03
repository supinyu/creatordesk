"""豆包语音合成 3.0 客户端（火山引擎 HTTP 流式接口）。"""
import base64
import json
import os
import re
import uuid
from collections.abc import Mapping
from pathlib import Path
from urllib.parse import quote

import httpx

DEFAULT_ENDPOINT = "https://voice.cn-beijing.volces.com/api/v3/text-to-speech/{voice_id}/streaming"
DEFAULT_MODEL = "doubao-seed-tts-3.0"
DEFAULT_SPEAKER = "multi_female_tuanzi_v3_uranus_bigtts"
DEFAULT_LANGUAGE_CODE = "zh"

TEXT_LIMIT = 2000
RATE_MIN = 0.5
RATE_MAX = 2.0
VOLUME_MIN = 0
VOLUME_MAX = 100

REQUEST_FIELDS = frozenset({"text", "voice", "rate", "volume", "model"})

# 音色以火山引擎控制台实际可用为准；此处仅列出默认预设，也可通过 DOUBAO_TTS3_VOICES 覆盖。
FALLBACK_VOICE_PRESETS = (
    {"value": "multi_female_tuanzi_v3_uranus_bigtts", "label": "团子 3.0 · 女声（默认）"},
    {"value": "multi_male_taocheng_v3_uranus_bigtts", "label": "小天 3.0 · 男声"},
    {"value": "multi_male_m191_v3_uranus_bigtts", "label": "云舟 3.0 · 男声"},
    {"value": "multi_female_zhixingnv_v3_uranus_bigtts", "label": "知性女声 3.0"},
    {"value": "multi_female_wenrouxiaoya_v3_uranus_bigtts", "label": "温柔小雅 3.0"},
    {"value": "multi_female_vv_xi_v3_uranus_bigtts", "label": "Vivi 3.0 · 女声"},
    {"value": "multi_female_xiaohe_taiwan_v3_uranus_bigtts", "label": "小何 3.0 · 女声"},
    {"value": "multi_male_qingcang_v3_uranus_bigtts", "label": "擎苍 3.0 · 男声"},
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


def _parse_voices(raw):
    """解析「音色ID|显示名,音色ID|显示名」；无有效项时回退默认预设。"""
    voices = []
    for item in raw.split(","):
        item = item.strip()
        if not item or "|" not in item:
            continue
        value, label = item.split("|", 1)
        value = value.strip()
        label = label.strip()
        if not value:
            continue
        voices.append({"value": value, "label": label or value})
    if not voices:
        return [dict(item) for item in FALLBACK_VOICE_PRESETS]
    return voices


def resolve_config():
    """读取豆包语音合成 3.0 配置；缺省时回退到默认值。"""
    def pick(name, default):
        value = os.environ.get(name)
        if isinstance(value, str):
            value = value.strip()
            if value:
                return value
        return default

    api_key = pick("DOUBAO_TTS3_API_KEY", "")
    return {
        "has_key": bool(api_key),
        "endpoint": pick("DOUBAO_TTS3_ENDPOINT", DEFAULT_ENDPOINT),
        "model": pick("DOUBAO_TTS3_MODEL", DEFAULT_MODEL),
        "speaker": pick("DOUBAO_TTS3_SPEAKER", DEFAULT_SPEAKER),
        "language_code": pick("DOUBAO_TTS3_LANGUAGE_CODE", DEFAULT_LANGUAGE_CODE),
        "voices": _parse_voices(pick("DOUBAO_TTS3_VOICES", "")),
    }


# 供 server.py 通过 module.VOICE_PRESETS 读取。
VOICE_PRESETS = resolve_config()["voices"]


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


def _request_body(text, voice, model, language_code, speed, volume, enable_subtitle=False):
    body = {
        "text": text,
        "model_id": model,
        "language_code": language_code,
        "output_format": {"format": "mp3", "sample_rate": 24000, "bit_rate": 64000},
        "voice_settings": {"speed": speed, "volume": volume},
    }
    if enable_subtitle:
        body["enable_subtitle"] = True
    return body


# alignment 事件中字词时间的字段名在不同版本文档里略有差异，这里全部兼容。
_WORD_TEXT_KEYS = ("word", "text")
_WORD_START_KEYS = ("start_time", "startTime", "begin_time", "beginTime")
_WORD_END_KEYS = ("end_time", "endTime")


def _pick_number(item, keys):
    """按候选字段名取出非负数字；取不到返回 None。"""
    for key in keys:
        value = item.get(key)
        if isinstance(value, bool):
            continue
        if isinstance(value, (int, float)) and value >= 0:
            return float(value), isinstance(value, int)
    return None


def _parse_alignment(event):
    """把 alignment 事件解析为 [{text, start, end}]（原始单位，尚未换算毫秒）。"""
    words = event.get("words")
    if not isinstance(words, list):
        return []
    entries = []
    for item in words:
        if not isinstance(item, dict):
            continue
        text = next(
            (item[key] for key in _WORD_TEXT_KEYS if isinstance(item.get(key), str) and item[key].strip()),
            "",
        )
        start = _pick_number(item, _WORD_START_KEYS)
        if not text or start is None:
            continue
        end = _pick_number(item, _WORD_END_KEYS)
        entries.append({
            "text": text,
            "start": start[0],
            "end": end[0] if end is not None else start[0],
            # 秒级时间戳通常是浮点（0.185），毫秒级通常是整数（185）。
            "integer": start[1] and (end is None or end[1]),
        })
    return entries


def _normalize_timeline(entries):
    """统一换算为毫秒。

    官方文档未标明单位：既有接口返回秒（浮点，如 0.185），也有返回毫秒（整数）的版本。
    数值超过 1000 或全部为整数时按毫秒处理（本服务文本上限 2000 字，音频时长不会超过 1000 秒）。
    """
    if not entries:
        return []
    max_value = max(item["end"] for item in entries)
    as_milliseconds = max_value >= 1000 or all(item["integer"] for item in entries)
    scale = 1.0 if as_milliseconds else 1000.0
    return [
        {
            "text": item["text"],
            "startMs": int(round(item["start"] * scale)),
            "endMs": int(round(item["end"] * scale)),
        }
        for item in entries
    ]


def _decode_chunk(data):
    try:
        return base64.b64decode(data)
    except (ValueError, TypeError):
        raise TtsError(502, "豆包语音合成 3.0 返回了无法解析的音频数据，请稍后重试。") from None


def _error_message(event):
    """提取错误事件中的可展示信息，优先 error.message，其次 error.code。"""
    error = event.get("error")
    if isinstance(error, dict):
        for field in ("message", "code"):
            value = error.get(field)
            if value is not None and str(value).strip():
                return str(value).strip()
    elif error:
        return str(error).strip()
    return "未知错误"


def _upstream_detail(response):
    """尝试从非 2xx 响应体中解析错误事件，失败时返回空字符串。"""
    try:
        for line in response.iter_lines():
            if not line or not line.strip():
                continue
            try:
                event = json.loads(line)
            except (ValueError, TypeError):
                continue
            if isinstance(event, dict) and event.get("event") == "error":
                return _error_message(event)
    except httpx.HTTPError:
        return ""
    return ""


def _synthesize(text, voice=None, rate=None, volume=None, model=None, api_key=None,
                enable_subtitle=False):
    """调用豆包语音合成 3.0，返回 (MP3 字节, 字词时间戳原始列表)；不打印文本、音色或密钥。"""
    config = resolve_config()
    key = (api_key or "").strip() or os.environ.get("DOUBAO_TTS3_API_KEY", "").strip()
    if not key:
        raise TtsError(
            503,
            "未配置豆包语音合成 3.0 API Key，请在「API 配置 → 语音合成」填写或设置 DOUBAO_TTS3_API_KEY",
        )

    voice_id = (voice or "").strip() or config["speaker"]
    model_id = (model or "").strip() or config["model"]
    speed = 1.0 if rate is None else float(rate)
    loudness = _clamp((50 if volume is None else volume) / 50, 0.5, 2.0)
    body = _request_body(
        text, voice_id, model_id, config["language_code"], speed, loudness, enable_subtitle)

    headers = {
        "X-Api-Key": key,
        "X-Request-Id": str(uuid.uuid4()),
        "Content-Type": "application/json",
        "Accept": "application/json",
    }
    url = config["endpoint"].replace("{voice_id}", quote(voice_id, safe=""))

    chunks = []
    words = []
    try:
        with httpx.stream(
            "POST", url, headers=headers, json=body, timeout=_TIMEOUT
        ) as response:
            if not 200 <= response.status_code < 300:
                detail = _upstream_detail(response)
                message = f"豆包语音合成 3.0 请求失败（HTTP {response.status_code}）"
                if detail:
                    message = f"{message}：{detail}"
                raise TtsError(502, message)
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
                kind = event.get("event")
                if kind == "audio":
                    data = event.get("audio")
                    if data:
                        chunks.append(_decode_chunk(data))
                    continue
                if kind == "alignment":
                    if enable_subtitle:
                        words.extend(_parse_alignment(event))
                    continue
                if kind == "final":
                    if event.get("is_final") is True or event.get("reason") == "TTS_STREAM_FINAL_REASON_CLOSED":
                        break
                    continue
                if kind == "error":
                    raise TtsError(502, f"豆包语音合成 3.0 失败：{_error_message(event)}")
    except httpx.HTTPError:
        raise TtsError(502, "豆包语音合成 3.0 服务连接失败，请稍后重试。") from None

    if not chunks:
        raise TtsError(502, "豆包语音合成 3.0 返回了空音频，请稍后重试")
    return b"".join(chunks), words


def synthesize_speech(text, voice=None, rate=None, volume=None, model=None, api_key=None):
    """调用豆包语音合成 3.0，成功返回 MP3 字节。"""
    audio, _ = _synthesize(text, voice, rate, volume, model, api_key)
    return audio


def synthesize_speech_with_timeline(text, voice=None, rate=None, volume=None, model=None,
                                    api_key=None):
    """开启字幕时间戳合成，返回音频与字词级时间戳（毫秒）。"""
    audio, words = _synthesize(text, voice, rate, volume, model, api_key, enable_subtitle=True)
    timeline = _normalize_timeline(words)
    return {
        "audio": audio,
        "timeline": timeline,
        "durationMs": timeline[-1]["endMs"] if timeline else 0,
    }
