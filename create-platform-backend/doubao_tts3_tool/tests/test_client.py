"""doubao_tts3_tool.client 的单元测试：替换 httpx.stream，不产生真实网络请求。"""
import base64
import json
import os
import unittest
from unittest import mock

from doubao_tts3_tool import client
from doubao_tts3_tool.client import (
    TtsError,
    resolve_config,
    synthesize_speech,
    synthesize_speech_with_timeline,
    validate_request,
)

TEST_KEY = "test-doubao3-key"
TEST_ENDPOINT = "https://tts.example.com/api/v3/text-to-speech/{voice_id}/streaming"
TEST_MODEL = "doubao-seed-tts-3.0"
TEST_SPEAKER = "multi_female_tuanzi_v3_uranus_bigtts"
TEST_LANGUAGE_CODE = "zh"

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


def audio_line(data):
    return json.dumps({"event": "audio", "audio": base64.b64encode(data).decode()})


def final_line(is_final=True, reason="TTS_STREAM_FINAL_REASON_CLOSED"):
    event = {"event": "final", "reason": reason}
    if is_final is not None:
        event["is_final"] = is_final
    return json.dumps(event)


def error_line(message=None, code=None):
    error = {}
    if message is not None:
        error["message"] = message
    if code is not None:
        error["code"] = code
    return json.dumps({"event": "error", "error": error})


def alignment_line(text, words):
    return json.dumps({"event": "alignment", "text": text, "words": words}, ensure_ascii=False)


class MissingKeyTest(unittest.TestCase):
    def test_missing_api_key(self):
        with mock.patch.dict(os.environ, {}, clear=True):
            with self.assertRaises(TtsError) as ctx:
                synthesize_speech("你好")
        self.assertEqual(ctx.exception.status, 503)
        self.assertIn("DOUBAO_TTS3_API_KEY", ctx.exception.message)
        self.assertIn("3.0", ctx.exception.message)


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
        patcher = mock.patch.dict(os.environ, {"DOUBAO_TTS3_SPEAKER": TEST_SPEAKER}, clear=True)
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
            validate_request({"text": "你好", "voice": " multi_male_taocheng_v3_uranus_bigtts "})["voice"],
            "multi_male_taocheng_v3_uranus_bigtts",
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
            validate_request({"text": "你好", "model": TEST_MODEL})["model"],
            TEST_MODEL,
        )
        for model in ("", "   "):
            with self.subTest(model=model):
                self.assertIsNone(validate_request({"text": "你好", "model": model})["model"])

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
        self.stream_patch = mock.patch("doubao_tts3_tool.client.httpx.stream", FakeStream)
        self.stream_patch.start()
        self.addCleanup(self.stream_patch.stop)
        env_patch = mock.patch.dict(os.environ, {
            "DOUBAO_TTS3_API_KEY": TEST_KEY,
            "DOUBAO_TTS3_ENDPOINT": TEST_ENDPOINT,
            "DOUBAO_TTS3_MODEL": TEST_MODEL,
            "DOUBAO_TTS3_SPEAKER": TEST_SPEAKER,
            "DOUBAO_TTS3_LANGUAGE_CODE": TEST_LANGUAGE_CODE,
        }, clear=True)
        env_patch.start()
        self.addCleanup(env_patch.stop)

    def test_success_aggregates_chunks_and_maps_params(self):
        FakeStream.response = FakeResponse(lines=[
            audio_line(CHUNK_ONE),
            "",
            "not-json",
            audio_line(CHUNK_TWO),
            final_line(),
        ])
        audio = synthesize_speech("早上好", voice="multi_male_taocheng_v3_uranus_bigtts", rate=1.25, volume=80)
        self.assertEqual(audio, CHUNK_ONE + CHUNK_TWO)
        self.assertEqual(len(FakeStream.calls), 1)
        call = FakeStream.calls[0]
        self.assertEqual(call.method, "POST")
        self.assertEqual(
            call.url,
            "https://tts.example.com/api/v3/text-to-speech/"
            "multi_male_taocheng_v3_uranus_bigtts/streaming",
        )
        self.assertEqual(call.kwargs["headers"]["X-Api-Key"], TEST_KEY)
        self.assertTrue(call.kwargs["headers"]["X-Request-Id"])
        self.assertEqual(call.kwargs["headers"]["Content-Type"], "application/json")
        self.assertEqual(call.kwargs["headers"]["Accept"], "application/json")
        body = call.kwargs["json"]
        self.assertEqual(body["text"], "早上好")
        self.assertEqual(body["model_id"], TEST_MODEL)
        self.assertEqual(body["language_code"], TEST_LANGUAGE_CODE)
        self.assertEqual(body["output_format"], {
            "format": "mp3",
            "sample_rate": 24000,
            "bit_rate": 64000,
        })
        self.assertEqual(body["voice_settings"]["speed"], 1.25)
        self.assertAlmostEqual(body["voice_settings"]["volume"], 1.6)
        self.assertNotIn("enable_subtitle", body)

    def test_default_params_and_volume_clamped(self):
        FakeStream.response = FakeResponse(lines=[audio_line(CHUNK_ONE)])
        synthesize_speech("你好")
        body = FakeStream.calls[-1].kwargs["json"]
        self.assertEqual(body["voice_settings"]["speed"], 1.0)
        self.assertEqual(body["voice_settings"]["volume"], 1.0)
        self.assertEqual(body["model_id"], TEST_MODEL)
        self.assertEqual(
            FakeStream.calls[-1].url,
            f"https://tts.example.com/api/v3/text-to-speech/{TEST_SPEAKER}/streaming",
        )

        synthesize_speech("你好", volume=0)
        self.assertEqual(FakeStream.calls[-1].kwargs["json"]["voice_settings"]["volume"], 0.5)

        synthesize_speech("你好", volume=100, rate=2.0)
        body = FakeStream.calls[-1].kwargs["json"]
        self.assertEqual(body["voice_settings"]["volume"], 2.0)
        self.assertEqual(body["voice_settings"]["speed"], 2.0)

    def test_voice_id_is_url_encoded(self):
        FakeStream.response = FakeResponse(lines=[audio_line(CHUNK_ONE)])
        synthesize_speech("你好", voice="a b/c")
        self.assertEqual(
            FakeStream.calls[-1].url,
            "https://tts.example.com/api/v3/text-to-speech/a%20b%2Fc/streaming",
        )

    def test_custom_model_and_api_key(self):
        FakeStream.response = FakeResponse(lines=[audio_line(CHUNK_ONE)])
        synthesize_speech("你好", model="custom-model", api_key="sk-override")
        self.assertEqual(FakeStream.calls[-1].kwargs["json"]["model_id"], "custom-model")
        self.assertEqual(FakeStream.calls[-1].kwargs["headers"]["X-Api-Key"], "sk-override")

    def test_final_event_stops_stream(self):
        FakeStream.response = FakeResponse(lines=[
            audio_line(CHUNK_ONE),
            final_line(),
            audio_line(CHUNK_TWO),
        ])
        self.assertEqual(synthesize_speech("你好"), CHUNK_ONE)

    def test_final_event_with_is_final_only(self):
        FakeStream.response = FakeResponse(lines=[
            audio_line(CHUNK_ONE),
            final_line(reason=None),
            audio_line(CHUNK_TWO),
        ])
        self.assertEqual(synthesize_speech("你好"), CHUNK_ONE)

    def test_error_event_with_message(self):
        FakeStream.response = FakeResponse(lines=[error_line(message="invalid speaker")])
        with self.assertRaises(TtsError) as ctx:
            synthesize_speech("你好")
        self.assertEqual(ctx.exception.status, 502)
        self.assertIn("豆包语音合成 3.0 失败", ctx.exception.message)
        self.assertIn("invalid speaker", ctx.exception.message)

    def test_error_event_with_code(self):
        FakeStream.response = FakeResponse(lines=[error_line(code="TTS_ERROR_CODE")])
        with self.assertRaises(TtsError) as ctx:
            synthesize_speech("你好")
        self.assertEqual(ctx.exception.status, 502)
        self.assertIn("TTS_ERROR_CODE", ctx.exception.message)

    def test_non_2xx_status(self):
        FakeStream.response = FakeResponse(status_code=500)
        with self.assertRaises(TtsError) as ctx:
            synthesize_speech("你好")
        self.assertEqual(ctx.exception.status, 502)
        self.assertIn("HTTP 500", ctx.exception.message)

    def test_non_2xx_status_with_error_detail(self):
        FakeStream.response = FakeResponse(
            status_code=400, lines=[error_line(message="invalid voice id")])
        with self.assertRaises(TtsError) as ctx:
            synthesize_speech("你好")
        self.assertEqual(ctx.exception.status, 502)
        self.assertIn("HTTP 400", ctx.exception.message)
        self.assertIn("invalid voice id", ctx.exception.message)

    def test_empty_audio(self):
        FakeStream.response = FakeResponse(lines=[final_line()])
        with self.assertRaises(TtsError) as ctx:
            synthesize_speech("你好")
        self.assertEqual(ctx.exception.status, 502)
        self.assertIn("空音频", ctx.exception.message)

    def test_error_message_excludes_text_and_key(self):
        FakeStream.response = FakeResponse(lines=[error_line(message="invalid speaker")])
        with self.assertRaises(TtsError) as ctx:
            synthesize_speech("这是一段不应出现在错误里的文本")
        self.assertNotIn("这是一段不应出现在错误里的文本", ctx.exception.message)
        self.assertNotIn(TEST_KEY, ctx.exception.message)


class SynthesizeWithTimelineTest(unittest.TestCase):
    def setUp(self):
        FakeStream.calls = []
        FakeStream.response = FakeResponse()
        stream_patch = mock.patch("doubao_tts3_tool.client.httpx.stream", FakeStream)
        stream_patch.start()
        self.addCleanup(stream_patch.stop)
        env_patch = mock.patch.dict(os.environ, {
            "DOUBAO_TTS3_API_KEY": TEST_KEY,
            "DOUBAO_TTS3_ENDPOINT": TEST_ENDPOINT,
            "DOUBAO_TTS3_MODEL": TEST_MODEL,
            "DOUBAO_TTS3_SPEAKER": TEST_SPEAKER,
            "DOUBAO_TTS3_LANGUAGE_CODE": TEST_LANGUAGE_CODE,
        }, clear=True)
        env_patch.start()
        self.addCleanup(env_patch.stop)

    def test_enables_subtitle_and_parses_seconds(self):
        FakeStream.response = FakeResponse(lines=[
            alignment_line("你好。", [
                {"word": "你", "start_time": 0.025, "end_time": 0.185},
                {"word": "好", "start_time": 0.185, "end_time": 0.42},
            ]),
            audio_line(CHUNK_ONE),
            alignment_line("再见。", [
                {"word": "再", "start_time": 0.42, "end_time": 0.6},
            ]),
            final_line(),
        ])
        result = synthesize_speech_with_timeline("你好。再见。")
        self.assertTrue(FakeStream.calls[-1].kwargs["json"]["enable_subtitle"])
        self.assertEqual(result["audio"], CHUNK_ONE)
        self.assertEqual(result["timeline"], [
            {"text": "你", "startMs": 25, "endMs": 185},
            {"text": "好", "startMs": 185, "endMs": 420},
            {"text": "再", "startMs": 420, "endMs": 600},
        ])
        self.assertEqual(result["durationMs"], 600)

    def test_parses_milliseconds_and_alternate_keys(self):
        FakeStream.response = FakeResponse(lines=[
            alignment_line("Hi", [
                {"text": "Hi", "startTime": 120, "endTime": 460},
                {"text": "!", "beginTime": 460, "endTime": 520},
            ]),
            audio_line(CHUNK_ONE),
            final_line(),
        ])
        result = synthesize_speech_with_timeline("Hi!")
        self.assertEqual(result["timeline"], [
            {"text": "Hi", "startMs": 120, "endMs": 460},
            {"text": "!", "startMs": 460, "endMs": 520},
        ])

    def test_ignores_malformed_words(self):
        FakeStream.response = FakeResponse(lines=[
            alignment_line("你好", [
                {"word": "", "start_time": 0.1, "end_time": 0.2},
                {"start_time": 0.1},
                "bad-item",
                {"word": "好", "start_time": 0.2},
            ]),
            audio_line(CHUNK_ONE),
            final_line(),
        ])
        result = synthesize_speech_with_timeline("你好")
        self.assertEqual(result["timeline"], [{"text": "好", "startMs": 200, "endMs": 200}])

    def test_without_alignment_returns_empty_timeline(self):
        FakeStream.response = FakeResponse(lines=[audio_line(CHUNK_ONE), final_line()])
        result = synthesize_speech_with_timeline("你好")
        self.assertEqual(result["timeline"], [])
        self.assertEqual(result["durationMs"], 0)

    def test_synthesize_speech_skips_alignment(self):
        FakeStream.response = FakeResponse(lines=[
            alignment_line("你好", [{"word": "你", "start_time": 0.1, "end_time": 0.2}]),
            audio_line(CHUNK_ONE),
            final_line(),
        ])
        self.assertEqual(synthesize_speech("你好"), CHUNK_ONE)


class VoicesConfigTest(unittest.TestCase):
    def test_voices_parsed_from_env(self):
        env = {
            "DOUBAO_TTS3_VOICES": (
                "voice_one|音色一, ,bad-item,voice_two|音色二,|空 ID,"
                "voice_three|"
            ),
        }
        with mock.patch.dict(os.environ, env, clear=True):
            config = resolve_config()
        self.assertEqual(config["voices"], [
            {"value": "voice_one", "label": "音色一"},
            {"value": "voice_two", "label": "音色二"},
            {"value": "voice_three", "label": "voice_three"},
        ])

    def test_voices_fallback_when_empty(self):
        with mock.patch.dict(os.environ, {"DOUBAO_TTS3_VOICES": " , no-pipe "}, clear=True):
            config = resolve_config()
        self.assertEqual(config["voices"], list(client.FALLBACK_VOICE_PRESETS))
        self.assertEqual(config["voices"][0]["value"], client.DEFAULT_SPEAKER)

    def test_voices_fallback_when_unset(self):
        with mock.patch.dict(os.environ, {}, clear=True):
            config = resolve_config()
        self.assertEqual(len(config["voices"]), len(client.FALLBACK_VOICE_PRESETS))
        self.assertEqual(config["voices"][0], {
            "value": "multi_female_tuanzi_v3_uranus_bigtts",
            "label": "团子 3.0 · 女声（默认）",
        })

    def test_module_voice_presets_exists(self):
        self.assertIsInstance(client.VOICE_PRESETS, list)
        self.assertTrue(client.VOICE_PRESETS)
        self.assertTrue(all(item.get("value") and item.get("label") for item in client.VOICE_PRESETS))

    def test_defaults(self):
        with mock.patch.dict(os.environ, {"DOUBAO_TTS3_API_KEY": "k"}, clear=True):
            config = resolve_config()
        self.assertTrue(config["has_key"])
        self.assertEqual(config["endpoint"], client.DEFAULT_ENDPOINT)
        self.assertEqual(config["model"], "doubao-seed-tts-3.0")
        self.assertEqual(config["language_code"], "zh")


if __name__ == "__main__":
    unittest.main(verbosity=2)
