"""wen_asr_tool：Qwen ASR（阿里云百炼 DashScope）语音识别与 SRT 生成独立工具包。"""
from .client import (
    ACCEPTED_TYPES,
    DEFAULT_BASE_URL,
    DEFAULT_MODEL,
    MAX_AUDIO,
    MODEL_PRESETS,
    AsrError,
    build_srt,
    format_for_mime,
    load_env,
    resolve_config,
    transcribe_audio,
)

__version__ = "1.0.0"

__all__ = [
    "ACCEPTED_TYPES",
    "DEFAULT_BASE_URL",
    "DEFAULT_MODEL",
    "MAX_AUDIO",
    "MODEL_PRESETS",
    "AsrError",
    "build_srt",
    "format_for_mime",
    "load_env",
    "resolve_config",
    "transcribe_audio",
    "__version__",
]
