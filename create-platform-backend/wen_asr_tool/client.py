"""Qwen ASR 语音识别客户端（阿里云百炼 DashScope 同步多模态生成接口）。"""
import base64
import os
import re
from pathlib import Path

import httpx

DEFAULT_BASE_URL = "https://llm-498hyr6wqx4k9637.cn-beijing.maas.aliyuncs.com/api/v1"
DEFAULT_MODEL = "qwen-audio-3.1-asr-flash"

# 模型以百炼控制台实际可用为准；此处仅列出默认预设，也可直接填写其他模型 ID。
MODEL_PRESETS = [
    {"value": "qwen-audio-3.1-asr-flash", "label": "Qwen Audio 3.1 ASR Flash"},
]

MAX_AUDIO = 20 * 1024 * 1024

UNSUPPORTED_FORMAT_MESSAGE = "音频格式暂不支持，请上传 WAV / MP3 / M4A / AAC / OGG / FLAC / WEBM。"
SIZE_MESSAGE = "音频大小需大于 0 且不超过 20 MB。"

# 上传的 MIME 与 DashScope parameters.format 的对应关系。
ACCEPTED_TYPES = {
    "audio/wav": "wav",
    "audio/x-wav": "wav",
    "audio/mpeg": "mp3",
    "audio/mp3": "mp3",
    "audio/mp4": "m4a",
    "audio/x-m4a": "m4a",
    "audio/m4a": "m4a",
    "audio/aac": "aac",
    "audio/ogg": "ogg",
    "audio/opus": "opus",
    "audio/flac": "flac",
    "audio/x-flac": "flac",
    "audio/webm": "webm",
    "video/mp4": "mp4",
    "video/quicktime": "mov",
}

GENERATION_PATH = "/services/aigc/multimodal-generation/generation"
_TIMEOUT = 150.0
_ENV_FILE = Path(__file__).resolve().parent.parent / ".env"


class AsrError(Exception):
    """语音识别业务错误，携带可直接返回给前端的 HTTP 状态码与中文消息。"""

    def __init__(self, message, status=502):
        # 兼容 AsrError("...", status=503) 与 AsrError(503, "...") 两种写法。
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
    """读取语音识别配置；缺省时回退到默认值。"""
    def pick(name, default):
        value = os.environ.get(name)
        if isinstance(value, str):
            value = value.strip()
            if value:
                return value
        return default

    # 未单独配置 ASR Key 时，复用 Qwen TTS 的百炼 Key。
    api_key = pick("ASR_API_KEY", "") or pick("DASHSCOPE_API_KEY", "")
    return {
        "api_key": api_key,
        "base_url": pick("ASR_BASE_URL", DEFAULT_BASE_URL).rstrip("/"),
        "model": pick("ASR_MODEL", DEFAULT_MODEL),
        "has_key": bool(api_key),
    }


def _base_mime(mime):
    """去掉 MIME 参数并转小写，得到可写入 Data URI 的基础类型。"""
    return str(mime or "").split(";")[0].strip().lower()


def format_for_mime(mime):
    """把上传的 MIME 归一化为 DashScope 的音频格式标识，不支持的类型抛 415。"""
    fmt = ACCEPTED_TYPES.get(_base_mime(mime))
    if not fmt:
        raise AsrError(415, UNSUPPORTED_FORMAT_MESSAGE)
    return fmt


def _upstream_message(payload):
    """从上游响应中提取可读的错误描述。"""
    if not isinstance(payload, dict):
        return ""
    message = payload.get("message")
    if not message:
        error = payload.get("error")
        if isinstance(error, dict):
            message = error.get("message") or error.get("code")
        elif isinstance(error, str):
            message = error
    if not message:
        message = payload.get("code")
    return str(message).strip() if message not in (None, "") else ""


def _failure_message(payload, fallback, key):
    """拼装不包含密钥的上游失败消息，过长时截断。"""
    detail = _upstream_message(payload) or fallback
    if key:
        detail = detail.replace(key, "[已隐藏]")
    return "语音识别服务调用失败：" + detail[:200]


def _coerce_ms(value, default=0):
    """把毫秒时间戳（数字或数字字符串）转成整数，无法解析时用默认值。"""
    if isinstance(value, bool):
        return default
    if isinstance(value, (int, float)):
        return int(value)
    if isinstance(value, str):
        try:
            return int(float(value.strip()))
        except ValueError:
            return default
    return default


def _round_ms(value):
    """把毫秒时间戳四舍五入为整数，无法解析时按 0。"""
    if isinstance(value, bool):
        return 0
    if isinstance(value, (int, float)):
        return int(round(value))
    if isinstance(value, str):
        try:
            return int(round(float(value.strip())))
        except ValueError:
            return 0
    return 0


def _clean_text(value):
    """去掉首尾空白，并把内部换行替换为空格，避免破坏字幕行结构。"""
    return str(value or "").replace("\r\n", " ").replace("\r", " ").replace("\n", " ").strip()


def _make_segment(index, begin, end, text):
    start = max(0, _coerce_ms(begin))
    stop = max(start + 1, _coerce_ms(end))
    return {"index": index, "startMs": start, "endMs": stop, "text": text}


def _normalize_segments(output, text):
    """按 sentences → sentence → 完整文本 的优先级生成分段。"""
    segments = []
    sentences = output.get("sentences")
    if isinstance(sentences, list):
        for item in sentences:
            if not isinstance(item, dict):
                continue
            segment_text = _clean_text(item.get("text"))
            if not segment_text:
                continue
            segments.append(_make_segment(
                len(segments) + 1, item.get("begin_time"), item.get("end_time"), segment_text))

    if not segments:
        sentence = output.get("sentence")
        if isinstance(sentence, dict):
            segment_text = _clean_text(sentence.get("text"))
            if segment_text:
                segments.append(_make_segment(
                    1, sentence.get("begin_time"), sentence.get("end_time"), segment_text))

    if not segments:
        # 上游只有完整文本时给一条 0 起点分段，交由 build_srt 保护零长度。
        segments.append({"index": 1, "startMs": 0, "endMs": 0, "text": text})
    return segments


def _resolve_duration(output, segments):
    """优先使用上游时长字段，其次取所有分段的末尾时间。"""
    for field in ("duration", "audio_duration", "duration_in_milliseconds"):
        value = output.get(field)
        if isinstance(value, (int, float)) and not isinstance(value, bool):
            return int(value)
    return max((item["endMs"] for item in segments), default=0)


def _format_timestamp(ms):
    """把毫秒渲染为 SRT 的 HH:MM:SS,mmm。"""
    total = max(0, int(round(ms)))
    hours, remainder = divmod(total, 3600000)
    minutes, remainder = divmod(remainder, 60000)
    seconds, millis = divmod(remainder, 1000)
    return f"{hours:02d}:{minutes:02d}:{seconds:02d},{millis:03d}"


def build_srt(segments):
    """把分段渲染成 SRT 字幕文本：序号重排、条目间空行、零长度至少 1 ms。"""
    if not segments:
        return ""
    blocks = []
    for index, segment in enumerate(segments, start=1):
        start = max(0, _round_ms(segment.get("startMs")))
        end = _round_ms(segment.get("endMs"))
        if end <= start:
            end = start + 1
        # 连续空白（含换行）压缩为单个空格，避免破坏 SRT 结构。
        text = " ".join(str(segment.get("text") or "").split())
        blocks.append(f"{index}\n{_format_timestamp(start)} --> {_format_timestamp(end)}\n{text}\n")
    return "\n".join(blocks)


def transcribe_audio(audio, mime, model=None, api_key=None):
    """调用 Qwen ASR 识别音频，返回文本、句级分段与 SRT；不打印音频内容或密钥。"""
    if not audio or len(audio) > MAX_AUDIO:
        raise AsrError(413, SIZE_MESSAGE)

    config = resolve_config()
    key = (api_key or "").strip() or config["api_key"]
    if not key:
        raise AsrError(
            503, "语音识别未配置 API Key，请在 .env 中设置 ASR_API_KEY 或 DASHSCOPE_API_KEY。")

    fmt = format_for_mime(mime)
    base_mime = _base_mime(mime)
    model_name = (model or "").strip() or config["model"]

    data_uri = "data:" + base_mime + ";base64," + base64.b64encode(audio).decode("ascii")
    body = {
        "model": model_name,
        "input": {"messages": [{"role": "user", "content": [
            {"type": "input_audio", "input_audio": {"data": data_uri}},
        ]}]},
        "parameters": {"format": fmt, "speaker_diarization_enabled": True},
    }
    headers = {
        "Authorization": "Bearer " + key,
        "Content-Type": "application/json",
        "X-DashScope-SSE": "disable",
    }

    try:
        response = httpx.post(
            config["base_url"] + GENERATION_PATH, headers=headers, json=body, timeout=_TIMEOUT)
    except httpx.HTTPError:
        raise AsrError(502, "语音识别服务连接失败，请稍后重试。") from None

    try:
        payload = response.json()
    except ValueError:
        payload = None

    if response.status_code != 200:
        raise AsrError(
            502, _failure_message(payload, f"HTTP {response.status_code}", key))
    if not isinstance(payload, dict):
        raise AsrError(502, "语音识别服务返回了无法解析的数据，请稍后重试。")
    if payload.get("code"):
        raise AsrError(502, _failure_message(payload, "", key))

    output = payload.get("output") or {}
    if not isinstance(output, dict):
        output = {}
    text = str(output.get("text") or "").strip()
    if not text:
        raise AsrError(502, "语音识别未返回有效文本，请确认音频包含清晰语音。")

    segments = _normalize_segments(output, text)
    usage = payload.get("usage")
    if not isinstance(usage, dict):
        usage = {}

    return {
        "model": model_name,
        "text": text,
        "segments": segments,
        "durationMs": _resolve_duration(output, segments),
        "srt": build_srt(segments),
        "usage": usage,
    }
