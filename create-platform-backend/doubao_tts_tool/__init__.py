"""doubao_tts_tool：豆包语音合成大模型 2.0（火山引擎）独立工具包。"""
from .client import (
    DEFAULT_ENDPOINT,
    DEFAULT_MODEL,
    DEFAULT_RESOURCE_ID,
    DEFAULT_SPEAKER,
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
    "DEFAULT_ENDPOINT",
    "DEFAULT_MODEL",
    "DEFAULT_RESOURCE_ID",
    "DEFAULT_SPEAKER",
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
