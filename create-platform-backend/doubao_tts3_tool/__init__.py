"""doubao_tts3_tool：豆包语音合成 3.0（火山引擎）独立工具包。"""
from .client import (
    DEFAULT_ENDPOINT,
    DEFAULT_LANGUAGE_CODE,
    DEFAULT_MODEL,
    DEFAULT_SPEAKER,
    FALLBACK_VOICE_PRESETS,
    RATE_MAX,
    RATE_MIN,
    TEXT_LIMIT,
    TtsError,
    VOICE_PRESETS,
    VOLUME_MAX,
    VOLUME_MIN,
    resolve_config,
    synthesize_speech,
    synthesize_speech_with_timeline,
    validate_request,
)

__version__ = "1.0.0"

__all__ = [
    "DEFAULT_ENDPOINT",
    "DEFAULT_LANGUAGE_CODE",
    "DEFAULT_MODEL",
    "DEFAULT_SPEAKER",
    "FALLBACK_VOICE_PRESETS",
    "RATE_MAX",
    "RATE_MIN",
    "TEXT_LIMIT",
    "TtsError",
    "VOICE_PRESETS",
    "VOLUME_MAX",
    "VOLUME_MIN",
    "resolve_config",
    "synthesize_speech",
    "synthesize_speech_with_timeline",
    "validate_request",
    "__version__",
]
