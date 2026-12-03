"""wen_tts_tool.client 的单元测试：注入假 dashscope 模块，不产生真实网络请求。"""
import os
import sys
import types
import unittest
from unittest import mock

from wen_tts_tool import client
from wen_tts_tool.client import TtsError, synthesize_speech, validate_request

FAKE_AUDIO = b"ID3fake-mp3"
TEST_WS_URL = "wss://tts.example.com/api-ws/v1/inference"


class FakeSpeechSynthesizer:
    """记录构造参数与合成文本的假 SpeechSynthesizer。"""

    instances = []
    result = FAKE_AUDIO
    error = None

    def __init__(self, model=None, voice=None, speech_rate=None, volume=None):
        self.model = model
        self.voice = voice
        self.speech_rate = speech_rate
        self.volume = volume
        FakeSpeechSynthesizer.instances.append(self)

    def call(self, text):
        self.text = text
        if FakeSpeechSynthesizer.error is not None:
            raise FakeSpeechSynthesizer.error
        return FakeSpeechSynthesizer.result


def fake_modules():
    dashscope = types.ModuleType("dashscope")
    audio = types.ModuleType("dashscope.audio")
    tts_v2 = types.ModuleType("dashscope.audio.tts_v2")
    tts_v2.SpeechSynthesizer = FakeSpeechSynthesizer
    audio.tts_v2 = tts_v2
    dashscope.audio = audio
    return dashscope, {
        "dashscope": dashscope,
        "dashscope.audio": audio,
        "dashscope.audio.tts_v2": tts_v2,
    }


class MissingDependencyTest(unittest.TestCase):
    def test_missing_api_key(self):
        env = {key: value for key, value in os.environ.items() if key != "DASHSCOPE_API_KEY"}
        with mock.patch.dict(os.environ, env, clear=True):
            with self.assertRaises(TtsError) as ctx:
                synthesize_speech("你好")
        self.assertEqual(ctx.exception.status, 503)
        self.assertIn("DASHSCOPE_API_KEY", ctx.exception.message)

    def test_missing_dashscope(self):
        with mock.patch.dict(os.environ, {"DASHSCOPE_API_KEY": "test-key"}, clear=False):
            with mock.patch.dict(sys.modules, {"dashscope": None}):
                with self.assertRaises(TtsError) as ctx:
                    synthesize_speech("你好")
        self.assertEqual(ctx.exception.status, 503)
        self.assertIn("dashscope", ctx.exception.message)


class TtsErrorTest(unittest.TestCase):
    def test_constructor_forms(self):
        default = TtsError("出错了。")
        self.assertEqual(default.status, 502)
        self.assertEqual(default.message, "出错了。")
        keyword = TtsError("配置缺失。", status=503)
        self.assertEqual(keyword.status, 503)
        self.assertEqual(keyword.message, "配置缺失。")
        positional = TtsError(503, "配置缺失。")
        self.assertEqual(positional.status, 503)
        self.assertEqual(positional.message, "配置缺失。")


class ValidateRequestTest(unittest.TestCase):
    def setUp(self):
        patcher = mock.patch.dict(os.environ, {"TTS_VOICE": "longanhuan_v3.1"}, clear=False)
        patcher.start()
        self.addCleanup(patcher.stop)

    def test_defaults_and_text_trimmed(self):
        result = validate_request({"text": "  你好，世界。  "})
        self.assertEqual(result, {
            "text": "你好，世界。",
            "voice": "longanhuan_v3.1",
            "rate": 1.0,
            "volume": 50,
            "model": None,
        })

    def test_text_at_limit(self):
        result = validate_request({"text": "字" * client.TEXT_LIMIT})
        self.assertEqual(len(result["text"]), client.TEXT_LIMIT)

    def test_not_an_object(self):
        for payload in ([], "text", 1, None):
            with self.subTest(payload=payload):
                with self.assertRaises(ValueError):
                    validate_request(payload)

    def test_text_invalid(self):
        for text in ("", "   ", "字" * (client.TEXT_LIMIT + 1), None, 123, ["你好"]):
            with self.subTest(text=type(text)):
                with self.assertRaises(ValueError):
                    validate_request({"text": text})

    def test_voice_invalid(self):
        for voice in ("bad voice", "龙安欢", "a" * 65, "voice;drop", 123):
            with self.subTest(voice=voice):
                with self.assertRaises(ValueError):
                    validate_request({"text": "你好", "voice": voice})

    def test_voice_custom_and_blank(self):
        self.assertEqual(validate_request({"text": "你好", "voice": " longhua_v3.1 "})["voice"], "longhua_v3.1")
        self.assertEqual(validate_request({"text": "你好", "voice": "  "})["voice"], "longanhuan_v3.1")

    def test_rate_invalid(self):
        for rate in (0.4, 2.1, -1, "1.0", True, [1]):
            with self.subTest(rate=rate):
                with self.assertRaises(ValueError):
                    validate_request({"text": "你好", "rate": rate})

    def test_rate_bounds(self):
        self.assertEqual(validate_request({"text": "你好", "rate": 0.5})["rate"], 0.5)
        self.assertEqual(validate_request({"text": "你好", "rate": 2})["rate"], 2.0)

    def test_volume_invalid(self):
        for volume in (3.5, -1, 101, "50", True, None):
            with self.subTest(volume=volume):
                with self.assertRaises(ValueError):
                    validate_request({"text": "你好", "volume": volume})

    def test_volume_bounds(self):
        self.assertEqual(validate_request({"text": "你好", "volume": 0})["volume"], 0)
        self.assertEqual(validate_request({"text": "你好", "volume": 100})["volume"], 100)

    def test_unknown_field(self):
        with self.assertRaises(ValueError) as ctx:
            validate_request({"text": "你好", "speed": 1})
        self.assertIn("不支持的字段", str(ctx.exception))

    def test_model_custom_and_blank(self):
        self.assertEqual(
            validate_request({"text": "你好", "model": "qwen3-tts-flash"})["model"],
            "qwen3-tts-flash",
        )
        for model in ("", "   "):
            with self.subTest(model=model):
                self.assertIsNone(validate_request({"text": "你好", "model": model})["model"])

    def test_model_defaults_to_none(self):
        self.assertIsNone(validate_request({"text": "你好"})["model"])

    def test_model_invalid(self):
        for model in ("bad model!", 123, True):
            with self.subTest(model=model):
                with self.assertRaises(ValueError) as ctx:
                    validate_request({"text": "你好", "model": model})
                self.assertIn("模型", str(ctx.exception))


class SynthesizeSpeechTest(unittest.TestCase):
    def setUp(self):
        FakeSpeechSynthesizer.instances = []
        FakeSpeechSynthesizer.result = FAKE_AUDIO
        FakeSpeechSynthesizer.error = None
        self.dashscope, modules = fake_modules()
        modules_patch = mock.patch.dict(sys.modules, modules)
        modules_patch.start()
        self.addCleanup(modules_patch.stop)
        env_patch = mock.patch.dict(os.environ, {
            "DASHSCOPE_API_KEY": "test-key",
            "DASHSCOPE_WS_URL": TEST_WS_URL,
            "TTS_MODEL": "qwen-audio-3.1-tts-plus",
            "TTS_VOICE": "longanhuan_v3.1",
        }, clear=False)
        env_patch.start()
        self.addCleanup(env_patch.stop)

    def test_success_returns_bytes_and_sets_dashscope(self):
        audio = synthesize_speech("早上好", voice="longhua_v3.1", rate=1.2, volume=60)
        self.assertEqual(audio, FAKE_AUDIO)
        self.assertEqual(self.dashscope.api_key, "test-key")
        self.assertEqual(self.dashscope.base_websocket_api_url, TEST_WS_URL)
        synth = FakeSpeechSynthesizer.instances[-1]
        self.assertEqual(synth.text, "早上好")
        self.assertEqual(synth.model, "qwen-audio-3.1-tts-plus")
        self.assertEqual(synth.voice, "longhua_v3.1")
        self.assertEqual(synth.speech_rate, 1.2)
        self.assertEqual(synth.volume, 60)

    def test_default_params(self):
        synthesize_speech("你好")
        synth = FakeSpeechSynthesizer.instances[-1]
        self.assertEqual(synth.voice, "longanhuan_v3.1")
        self.assertEqual(synth.speech_rate, 1.0)
        self.assertEqual(synth.volume, 50)

    def test_custom_model_and_api_key(self):
        synthesize_speech("你好", model="custom-model", api_key="sk-x")
        self.assertEqual(self.dashscope.api_key, "sk-x")
        synth = FakeSpeechSynthesizer.instances[-1]
        self.assertEqual(synth.model, "custom-model")

    def test_empty_audio(self):
        FakeSpeechSynthesizer.result = b""
        with self.assertRaises(TtsError) as ctx:
            synthesize_speech("你好")
        self.assertEqual(ctx.exception.status, 502)
        self.assertIn("未返回音频数据", ctx.exception.message)

    def test_call_failure_masks_key(self):
        FakeSpeechSynthesizer.error = RuntimeError("upstream rejected test-key")
        with self.assertRaises(TtsError) as ctx:
            synthesize_speech("你好")
        self.assertEqual(ctx.exception.status, 502)
        self.assertIn("语音合成服务调用失败", ctx.exception.message)
        self.assertIn("[已隐藏]", ctx.exception.message)
        self.assertNotIn("test-key", ctx.exception.message)


if __name__ == "__main__":
    unittest.main(verbosity=2)
