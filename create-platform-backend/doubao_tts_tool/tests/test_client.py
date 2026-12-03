"""doubao_tts_tool.client 的单元测试：替换 httpx.stream，不产生真实网络请求。"""
import base64
import json
import os
import unittest
from unittest import mock

from doubao_tts_tool import client
from doubao_tts_tool.client import TtsError, synthesize_speech, validate_request

TEST_KEY = "test-doubao-key"
TEST_ENDPOINT = "https://tts.example.com/api/v3/tts/unidirectional"
TEST_RESOURCE_ID = "seed-tts-2.0"
TEST_MODEL = "seed-tts-2.0-standard"
TEST_SPEAKER = "zh_female_vv_uranus_bigtts"

CHUNK_ONE = b"ID3-first"
CHUNK_TWO = b"-second"


class FakeResponse:
    def __init__(self, status_code=200, lines=()):
        self.status_code = status_code
        self.lines = list(lines)

    def iter_lines(self):
        return iter(self.lines)


class FakeStream:
    """记录调用参数的假 httpx.stream 上下文管理器。"""

    calls = []
    response = None

    def __init__(self, method, url, **kwargs):
        self.method = method
        self.url = url
        self.kwargs = kwargs
        FakeStream.calls.append(self)

    def __enter__(self):
        return FakeStream.response

    def __exit__(self, exc_type, exc, tb):
        return False


def sse_line(code, data=None, message=None):
    event = {"code": code}
    if data is not None:
        event["data"] = data
    if message is not None:
        event["message"] = message
    return json.dumps(event)


class MissingKeyTest(unittest.TestCase):
    def test_missing_api_key(self):
        with mock.patch.dict(os.environ, {}, clear=True):
            with self.assertRaises(TtsError) as ctx:
                synthesize_speech("你好")
        self.assertEqual(ctx.exception.status, 503)
        self.assertIn("DOUBAO_TTS_API_KEY", ctx.exception.message)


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
        patcher = mock.patch.dict(os.environ, {"DOUBAO_TTS_SPEAKER": TEST_SPEAKER}, clear=True)
        patcher.start()
        self.addCleanup(patcher.stop)

    def test_defaults_and_text_trimmed(self):
        result = validate_request({"text": "  你好，世界。  "})
        self.assertEqual(result, {
            "text": "你好，世界。",
            "voice": TEST_SPEAKER,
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
        for voice in ("bad voice", "中文音色", "a" * 65, "voice;drop", 123):
            with self.subTest(voice=voice):
                with self.assertRaises(ValueError):
                    validate_request({"text": "你好", "voice": voice})

    def test_voice_custom_and_blank(self):
        self.assertEqual(
            validate_request({"text": "你好", "voice": " zh_male_yunzhou_uranus_bigtts "})["voice"],
            "zh_male_yunzhou_uranus_bigtts",
        )
        self.assertEqual(validate_request({"text": "你好", "voice": "  "})["voice"], TEST_SPEAKER)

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
            validate_request({"text": "你好", "model": "seed-tts-2.0-standard"})["model"],
            "seed-tts-2.0-standard",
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
        FakeStream.calls = []
        FakeStream.response = FakeResponse()
        self.stream_patch = mock.patch("doubao_tts_tool.client.httpx.stream", FakeStream)
        self.stream_patch.start()
        self.addCleanup(self.stream_patch.stop)
        env_patch = mock.patch.dict(os.environ, {
            "DOUBAO_TTS_API_KEY": TEST_KEY,
            "DOUBAO_TTS_ENDPOINT": TEST_ENDPOINT,
            "DOUBAO_TTS_RESOURCE_ID": TEST_RESOURCE_ID,
            "DOUBAO_TTS_MODEL": TEST_MODEL,
            "DOUBAO_TTS_SPEAKER": TEST_SPEAKER,
        }, clear=True)
        env_patch.start()
        self.addCleanup(env_patch.stop)

    def test_success_aggregates_chunks_and_maps_params(self):
        FakeStream.response = FakeResponse(lines=[
            sse_line(0, base64.b64encode(CHUNK_ONE).decode()),
            "",
            "not-json",
            sse_line(0, base64.b64encode(CHUNK_TWO).decode()),
            sse_line(20000000),
        ])
        audio = synthesize_speech("早上好", voice="zh_male_xiaotian_uranus_bigtts", rate=1.25, volume=80)
        self.assertEqual(audio, CHUNK_ONE + CHUNK_TWO)
        self.assertEqual(len(FakeStream.calls), 1)
        call = FakeStream.calls[0]
        self.assertEqual(call.method, "POST")
        self.assertEqual(call.url, TEST_ENDPOINT)
        self.assertEqual(call.kwargs["headers"]["X-Api-Key"], TEST_KEY)
        self.assertEqual(call.kwargs["headers"]["X-Api-Resource-Id"], TEST_RESOURCE_ID)
        self.assertTrue(call.kwargs["headers"]["X-Api-Request-Id"])
        self.assertEqual(call.kwargs["headers"]["Content-Type"], "application/json")
        self.assertEqual(call.kwargs["headers"]["Accept"], "application/json")
        req_params = call.kwargs["json"]["req_params"]
        self.assertEqual(req_params["text"], "早上好")
        self.assertEqual(req_params["speaker"], "zh_male_xiaotian_uranus_bigtts")
        self.assertEqual(req_params["audio_params"], {
            "format": "mp3",
            "sample_rate": 24000,
            "speech_rate": 25,
            "loudness_rate": 30,
        })

    def test_default_params_and_rates_clamped(self):
        FakeStream.response = FakeResponse(lines=[sse_line(0, base64.b64encode(CHUNK_ONE).decode())])
        synthesize_speech("你好")
        req_params = FakeStream.calls[-1].kwargs["json"]["req_params"]
        self.assertEqual(req_params["speaker"], TEST_SPEAKER)
        self.assertEqual(req_params["audio_params"]["speech_rate"], 0)
        self.assertEqual(req_params["audio_params"]["loudness_rate"], 0)

        synthesize_speech("你好", rate=0.5, volume=0)
        audio_params = FakeStream.calls[-1].kwargs["json"]["req_params"]["audio_params"]
        self.assertEqual(audio_params["speech_rate"], -50)
        self.assertEqual(audio_params["loudness_rate"], -50)

        synthesize_speech("你好", rate=2.0, volume=100)
        audio_params = FakeStream.calls[-1].kwargs["json"]["req_params"]["audio_params"]
        self.assertEqual(audio_params["speech_rate"], 100)
        self.assertEqual(audio_params["loudness_rate"], 50)

    def test_model_only_when_provided(self):
        FakeStream.response = FakeResponse(lines=[sse_line(0, base64.b64encode(CHUNK_ONE).decode())])
        synthesize_speech("你好")
        self.assertNotIn("model", FakeStream.calls[-1].kwargs["json"]["req_params"])

        synthesize_speech("你好", model=TEST_MODEL)
        self.assertEqual(
            FakeStream.calls[-1].kwargs["json"]["req_params"]["model"], TEST_MODEL)

    def test_custom_api_key(self):
        FakeStream.response = FakeResponse(lines=[sse_line(0, base64.b64encode(CHUNK_ONE).decode())])
        synthesize_speech("你好", api_key="sk-override")
        self.assertEqual(FakeStream.calls[-1].kwargs["headers"]["X-Api-Key"], "sk-override")

    def test_upstream_error_code(self):
        FakeStream.response = FakeResponse(lines=[sse_line(3001, message="invalid speaker")])
        with self.assertRaises(TtsError) as ctx:
            synthesize_speech("你好")
        self.assertEqual(ctx.exception.status, 502)
        self.assertIn("豆包语音合成失败", ctx.exception.message)
        self.assertIn("invalid speaker", ctx.exception.message)

    def test_upstream_error_without_message(self):
        FakeStream.response = FakeResponse(lines=[sse_line(3002)])
        with self.assertRaises(TtsError) as ctx:
            synthesize_speech("你好")
        self.assertEqual(ctx.exception.status, 502)
        self.assertIn("3002", ctx.exception.message)

    def test_http_error(self):
        FakeStream.response = FakeResponse(status_code=500)
        with self.assertRaises(TtsError) as ctx:
            synthesize_speech("你好")
        self.assertEqual(ctx.exception.status, 502)
        self.assertIn("HTTP 500", ctx.exception.message)

    def test_empty_audio(self):
        FakeStream.response = FakeResponse(lines=[sse_line(20000000)])
        with self.assertRaises(TtsError) as ctx:
            synthesize_speech("你好")
        self.assertEqual(ctx.exception.status, 502)
        self.assertIn("空音频", ctx.exception.message)

    def test_error_message_excludes_text_and_key(self):
        FakeStream.response = FakeResponse(lines=[sse_line(3001, message="invalid speaker")])
        with self.assertRaises(TtsError) as ctx:
            synthesize_speech("这是一段不应出现在错误里的文本")
        self.assertNotIn("这是一段不应出现在错误里的文本", ctx.exception.message)
        self.assertNotIn(TEST_KEY, ctx.exception.message)


if __name__ == "__main__":
    unittest.main(verbosity=2)
