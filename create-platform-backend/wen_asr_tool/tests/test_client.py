"""wen_asr_tool.client 的单元测试：替换 httpx.post，不产生真实网络请求。"""
import base64
import os
import unittest
from unittest import mock

import httpx

from wen_asr_tool import client
from wen_asr_tool.client import AsrError, build_srt, format_for_mime, transcribe_audio

TEST_KEY = "test-asr-key"
TEST_BASE = "https://asr.example.com/api/v1"
TEST_MODEL = "qwen-audio-3.1-asr-flash"
AUDIO = b"RIFFfake-wav-bytes"

STATE = {"calls": [], "response": None}


class FakeResponse:
    def __init__(self, status_code=200, payload=None, invalid_json=False):
        self.status_code = status_code
        self.payload = payload
        self.invalid_json = invalid_json

    def json(self):
        if self.invalid_json:
            raise ValueError("not json")
        return self.payload


def fake_post(url, **kwargs):
    """记录调用参数的假 httpx.post。"""
    STATE["calls"].append({"url": url, "kwargs": kwargs})
    response = STATE["response"]
    if isinstance(response, Exception):
        raise response
    return response


def sentences_payload():
    return {
        "output": {
            "text": "第一句第二句",
            "duration": 6228,
            "sentences": [
                {"text": " 第一句 ", "begin_time": 160, "end_time": 6080, "speaker_id": 0},
                {"text": "第二句", "begin_time": "6080", "end_time": "7000"},
            ],
        },
        "usage": {"input_tokens": 0, "output_tokens": 16},
    }


class AsrErrorTest(unittest.TestCase):
    def test_constructor_forms(self):
        default = AsrError("出错了。")
        self.assertEqual(default.status, 502)
        self.assertEqual(default.message, "出错了。")
        positional = AsrError(415, "格式不支持。")
        self.assertEqual(positional.status, 415)
        self.assertEqual(positional.message, "格式不支持。")


class FormatForMimeTest(unittest.TestCase):
    def test_known_types(self):
        self.assertEqual(format_for_mime("audio/wav"), "wav")
        self.assertEqual(format_for_mime("audio/x-m4a"), "m4a")
        self.assertEqual(format_for_mime("video/quicktime"), "mov")
        self.assertEqual(format_for_mime(" AUDIO/MP3 ; charset=binary"), "mp3")

    def test_unsupported(self):
        for mime in ("audio/x-ms-wma", "application/octet-stream", "", None):
            with self.subTest(mime=mime):
                with self.assertRaises(AsrError) as ctx:
                    format_for_mime(mime)
                self.assertEqual(ctx.exception.status, 415)
                self.assertIn("音频格式暂不支持", ctx.exception.message)


class BuildSrtTest(unittest.TestCase):
    def test_empty_segments(self):
        self.assertEqual(build_srt([]), "")

    def test_format_and_blank_lines(self):
        srt = build_srt([
            {"index": 9, "startMs": 160, "endMs": 6080, "text": "第一句"},
            {"index": 9, "startMs": 6080, "endMs": 7000, "text": " 第二句\n换行  "},
        ])
        self.assertEqual(
            srt,
            "1\n00:00:00,160 --> 00:00:06,080\n第一句\n"
            "\n"
            "2\n00:00:06,080 --> 00:00:07,000\n第二句 换行\n",
        )
        self.assertTrue(srt.endswith("\n"))
        self.assertNotIn("\n\n\n", srt)

    def test_hour_boundary_and_rounding(self):
        srt = build_srt([{"index": 1, "startMs": 3661001, "endMs": 3661500.6, "text": "边界"}])
        self.assertEqual(srt, "1\n01:01:01,001 --> 01:01:01,501\n边界\n")

    def test_zero_length_protected(self):
        srt = build_srt([{"index": 1, "startMs": 0, "endMs": 0, "text": "兜底"}])
        self.assertEqual(srt, "1\n00:00:00,000 --> 00:00:00,001\n兜底\n")

        srt = build_srt([{"index": 1, "startMs": 1200, "endMs": 1000, "text": "倒挂"}])
        self.assertEqual(srt, "1\n00:00:01,200 --> 00:00:01,201\n倒挂\n")


class TranscribeAudioTest(unittest.TestCase):
    def setUp(self):
        STATE["calls"] = []
        STATE["response"] = FakeResponse(payload=sentences_payload())
        post_patch = mock.patch("wen_asr_tool.client.httpx.post", fake_post)
        post_patch.start()
        self.addCleanup(post_patch.stop)
        env_patch = mock.patch.dict(os.environ, {
            "ASR_API_KEY": TEST_KEY,
            "ASR_BASE_URL": TEST_BASE,
            "ASR_MODEL": TEST_MODEL,
        }, clear=True)
        env_patch.start()
        self.addCleanup(env_patch.stop)

    def test_request_url_headers_and_body(self):
        transcribe_audio(AUDIO, "audio/wav")
        self.assertEqual(len(STATE["calls"]), 1)
        call = STATE["calls"][0]
        self.assertEqual(
            call["url"], TEST_BASE + "/services/aigc/multimodal-generation/generation")
        headers = call["kwargs"]["headers"]
        self.assertEqual(headers["Authorization"], "Bearer " + TEST_KEY)
        self.assertEqual(headers["Content-Type"], "application/json")
        self.assertEqual(headers["X-DashScope-SSE"], "disable")
        self.assertEqual(call["kwargs"]["timeout"], 150.0)

        body = call["kwargs"]["json"]
        self.assertEqual(body["model"], TEST_MODEL)
        content = body["input"]["messages"][0]["content"][0]
        self.assertEqual(content["type"], "input_audio")
        data_uri = content["input_audio"]["data"]
        prefix = "data:audio/wav;base64,"
        self.assertTrue(data_uri.startswith(prefix))
        self.assertEqual(base64.b64decode(data_uri[len(prefix):]), AUDIO)
        self.assertEqual(body["parameters"]["format"], "wav")
        self.assertIs(body["parameters"]["speaker_diarization_enabled"], True)

    def test_mime_parameters_are_stripped_in_data_uri(self):
        transcribe_audio(AUDIO, "audio/mpeg; charset=binary", model="custom-asr")
        body = STATE["calls"][-1]["kwargs"]["json"]
        self.assertEqual(body["model"], "custom-asr")
        self.assertEqual(body["parameters"]["format"], "mp3")
        self.assertTrue(
            body["input"]["messages"][0]["content"][0]["input_audio"]["data"]
            .startswith("data:audio/mpeg;base64,"))

    def test_parses_sentences_segments_and_srt(self):
        result = transcribe_audio(AUDIO, "audio/wav")
        self.assertEqual(result["model"], TEST_MODEL)
        self.assertEqual(result["text"], "第一句第二句")
        self.assertEqual(result["segments"], [
            {"index": 1, "startMs": 160, "endMs": 6080, "text": "第一句"},
            {"index": 2, "startMs": 6080, "endMs": 7000, "text": "第二句"},
        ])
        self.assertEqual(result["durationMs"], 6228)
        self.assertEqual(result["usage"], {"input_tokens": 0, "output_tokens": 16})
        self.assertEqual(
            result["srt"],
            "1\n00:00:00,160 --> 00:00:06,080\n第一句\n"
            "\n"
            "2\n00:00:06,080 --> 00:00:07,000\n第二句\n",
        )

    def test_falls_back_to_single_sentence(self):
        STATE["response"] = FakeResponse(payload={
            "output": {"text": "只有一句", "sentence": {"text": "只有一句", "begin_time": 0, "end_time": 1200}},
        })
        result = transcribe_audio(AUDIO, "audio/wav")
        self.assertEqual(result["segments"], [
            {"index": 1, "startMs": 0, "endMs": 1200, "text": "只有一句"},
        ])
        self.assertEqual(result["durationMs"], 1200)
        self.assertEqual(result["usage"], {})

    def test_falls_back_to_full_text(self):
        STATE["response"] = FakeResponse(payload={"output": {"text": "完整文本"}})
        result = transcribe_audio(AUDIO, "audio/wav")
        self.assertEqual(result["segments"], [
            {"index": 1, "startMs": 0, "endMs": 0, "text": "完整文本"},
        ])
        self.assertEqual(result["durationMs"], 0)
        self.assertEqual(result["srt"], "1\n00:00:00,000 --> 00:00:00,001\n完整文本\n")

    def test_empty_text_raises_502(self):
        STATE["response"] = FakeResponse(payload={"output": {"text": "   "}})
        with self.assertRaises(AsrError) as ctx:
            transcribe_audio(AUDIO, "audio/wav")
        self.assertEqual(ctx.exception.status, 502)
        self.assertIn("未返回有效文本", ctx.exception.message)

    def test_http_error_includes_upstream_message(self):
        STATE["response"] = FakeResponse(
            status_code=500, payload={"error": {"message": "invalid audio data"}})
        with self.assertRaises(AsrError) as ctx:
            transcribe_audio(AUDIO, "audio/wav")
        self.assertEqual(ctx.exception.status, 502)
        self.assertIn("语音识别服务调用失败", ctx.exception.message)
        self.assertIn("invalid audio data", ctx.exception.message)

    def test_http_200_with_code_raises_502(self):
        STATE["response"] = FakeResponse(payload={"code": "InvalidParameter", "message": "bad format"})
        with self.assertRaises(AsrError) as ctx:
            transcribe_audio(AUDIO, "audio/wav")
        self.assertEqual(ctx.exception.status, 502)
        self.assertIn("bad format", ctx.exception.message)

    def test_connection_error(self):
        STATE["response"] = httpx.ConnectError("boom")
        with self.assertRaises(AsrError) as ctx:
            transcribe_audio(AUDIO, "audio/wav")
        self.assertEqual(ctx.exception.status, 502)
        self.assertIn("连接失败", ctx.exception.message)

    def test_missing_key(self):
        config = {"api_key": "", "base_url": TEST_BASE, "model": TEST_MODEL, "has_key": False}
        with mock.patch("wen_asr_tool.client.resolve_config", return_value=config):
            with self.assertRaises(AsrError) as ctx:
                transcribe_audio(AUDIO, "audio/wav")
        self.assertEqual(ctx.exception.status, 503)
        self.assertIn("ASR_API_KEY", ctx.exception.message)
        self.assertEqual(STATE["calls"], [])

    def test_audio_size_limits(self):
        for audio in (b"", b"x" * (client.MAX_AUDIO + 1)):
            with self.subTest(size=len(audio)):
                with self.assertRaises(AsrError) as ctx:
                    transcribe_audio(audio, "audio/wav")
                self.assertEqual(ctx.exception.status, 413)
        self.assertEqual(STATE["calls"], [])

    def test_error_message_excludes_key(self):
        STATE["response"] = FakeResponse(status_code=401, payload={"message": "bad key " + TEST_KEY})
        with self.assertRaises(AsrError) as ctx:
            transcribe_audio(AUDIO, "audio/wav")
        self.assertNotIn(TEST_KEY, ctx.exception.message)


if __name__ == "__main__":
    unittest.main(verbosity=2)
