"""wen_tts_tool：Qwen TTS（阿里云百炼 DashScope）语音合成独立工具包。"""
from .client import (
    DEFAULT_MODEL,
    DEFAULT_VOICE,
    DEFAULT_WS_URL,
    RATE_MAX,
    RATE_MIN,
    TEXT_LIMIT,
    TtsError,
    VOICE_PRESETS,
    VOLUME_MAX,
    VOLUME_MIN,
    resolve_config,
    synthesize_speech,
    validate_request,
)

__version__ = "1.0.0"

__all__ = [
    "DEFAULT_MODEL",
    "DEFAULT_VOICE",
    "DEFAULT_WS_URL",
    "RATE_MAX",
    "RATE_MIN",
    "TEXT_LIMIT",
    "TtsError",
    "VOICE_PRESETS",
    "VOLUME_MAX",
    "VOLUME_MIN",
    "resolve_config",
    "synthesize_speech",
    "validate_request",
    "__version__",
]
