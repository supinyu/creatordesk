"""Qwen TTS 语音合成客户端（阿里云百炼 DashScope WebSocket 通道）。"""
import os
import re
from collections.abc import Mapping
from pathlib import Path

DEFAULT_WS_URL = "wss://llm-498hyr6wqx4k9637.cn-beijing.maas.aliyuncs.com/api-ws/v1/inference"
DEFAULT_MODEL = "qwen-audio-3.1-tts-plus"
DEFAULT_VOICE = "longanhuan_v3.1"

TEXT_LIMIT = 2000
RATE_MIN = 0.5
RATE_MAX = 2.0
VOLUME_MIN = 0
VOLUME_MAX = 100

REQUEST_FIELDS = frozenset({"text", "voice", "rate", "volume", "model"})

# 音色以百炼控制台实际可用为准；此处仅列出默认预设，也可直接填写其他音色 ID。
VOICE_PRESETS = [
    {"value": "longanhuan_v3.1", "label": "龙安欢 · 女声（默认）"},
    {"value": "longxiaochun_v3.1", "label": "龙小淳 · 女声"},
    {"value": "longhua_v3.1", "label": "龙华 · 男声"},
    {"value": "longshu_v3.1", "label": "龙书 · 男声"},
]

VOICE_PATTERN = r"[A-Za-z0-9_.-]{1,64}"
_ENV_FILE = Path(__file__).resolve().parent.parent / ".env"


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
    """读取语音合成配置；缺省时回退到默认值。"""
    def pick(name, default):
        value = os.environ.get(name)
        if isinstance(value, str):
            value = value.strip()
            if value:
                return value
        return default

    api_key = pick("DASHSCOPE_API_KEY", "")
    return {
        "api_key": api_key,
        "ws_url": pick("DASHSCOPE_WS_URL", DEFAULT_WS_URL),
        "model": pick("TTS_MODEL", DEFAULT_MODEL),
        "voice": pick("TTS_VOICE", DEFAULT_VOICE),
        "has_key": bool(api_key),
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
        voice = resolve_config()["voice"]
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


def _mask(text, secret):
    if not secret:
        return text
    return str(text).replace(secret, "[已隐藏]")


def synthesize_speech(text, voice=None, rate=None, volume=None, model=None, api_key=None):
    """调用 DashScope 合成语音，成功返回 MP3 字节；不打印文本、音色或密钥。"""
    config = resolve_config()
    key = (api_key or "").strip() or config["api_key"]
    if not key:
        raise TtsError(
            "语音合成未配置：请在项目根目录 .env 中设置 DASHSCOPE_API_KEY 后重启后端服务。", status=503)

    try:
        import dashscope
        from dashscope.audio.tts_v2 import SpeechSynthesizer
    except ImportError:
        raise TtsError(
            "未安装 dashscope，请执行 .venv/bin/pip install -r requirements.txt 后重启后端服务。",
            status=503,
        ) from None

    dashscope.api_key = key
    dashscope.base_websocket_api_url = config["ws_url"]

    try:
        synthesizer = SpeechSynthesizer(
            model=model or config["model"],
            voice=voice or config["voice"],
            speech_rate=1.0 if rate is None else rate,
            volume=50 if volume is None else volume,
        )
        audio = synthesizer.call(text)
    except Exception as exc:
        reason = _mask(str(exc)[:200], key).strip()
        message = "语音合成服务调用失败，请稍后重试或检查音色 ID 是否可用。"
        if reason:
            message = f"{message}（{reason}）"
        raise TtsError(502, message) from None

    if not isinstance(audio, bytes) or not audio:
        raise TtsError(502, "语音合成未返回音频数据，请稍后重试。")
    return audio
