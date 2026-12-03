"""seedream_tool.client 的单元测试。

所有网络路径（call_upstream / build_opener / urlopen）均被 mock，
不会发起任何真实请求。
"""
import io
import json
import os
import sys
import tempfile
import unittest
from pathlib import Path
from unittest import mock
from urllib.error import HTTPError, URLError

sys.path.insert(0, str(Path(__file__).resolve().parents[2]))

from seedream_tool import client
from seedream_tool.client import (
    DEFAULT_BASE_URL,
    DEFAULT_MODEL,
    IMAGE_TIMEOUT,
    MAX_IMAGE_BYTES,
    SeedreamError,
    build_generate_request,
    call_upstream,
    decompose_layers,
    generate_image,
    resolve_config,
    to_image_input,
    validate_image_request,
)

# 最小的 1x1 PNG（可用标准库解码）。
PNG_1PX_B64 = (
    "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg=="
)
PNG_DATA_URL = "data:image/png;base64," + PNG_1PX_B64
MISSING_ENV_FILE = Path(tempfile.gettempdir()) / "seedream_tool_tests_no_such.env"


def _prompt_payload(**extra):
    payload = {"model": "doubao-seedream-test", "prompt": "一只猫"}
    payload.update(extra)
    return payload


def _layer_payload(**extra):
    payload = {
        "model": "doubao-seedream-test",
        "image": PNG_DATA_URL,
        "layer_decomposition": True,
        "output_format": "png",
        "size": "auto",
        "layer_decomposition_options": {"max_images": 30, "text_recognition": False},
    }
    payload.update(extra)
    return payload


class SeedreamClientTestBase(unittest.TestCase):
    """基线：把 _ENV_FILE 指向不存在的文件，避免读取项目根目录的真实 .env。"""

    def setUp(self):
        env_patch = mock.patch.object(client, "_ENV_FILE", MISSING_ENV_FILE)
        env_patch.start()
        self.addCleanup(env_patch.stop)

    def assert_validation_error(self, func, *args, **kwargs):
        with self.assertRaises(SeedreamError) as ctx:
            func(*args, **kwargs)
        self.assertEqual(ctx.exception.kind, "validation")
        return ctx.exception


class ValidateImageRequestTests(SeedreamClientTestBase):
    def test_rejects_unknown_field(self):
        self.assert_validation_error(
            validate_image_request, _prompt_payload(unknown_field="x"))

    def test_rejects_unsupported_size_preset(self):
        self.assert_validation_error(validate_image_request, _prompt_payload(size="4K"))

    def test_accepts_valid_width_height_size(self):
        validated = validate_image_request(_prompt_payload(size="1024x1024"))
        self.assertEqual(validated["size"], "1024x1024")

    def test_rejects_too_few_pixels(self):
        # 100*100 = 10000 < 921600
        self.assert_validation_error(validate_image_request, _prompt_payload(size="100x100"))

    def test_rejects_too_many_pixels(self):
        # 4000*4000 = 16000000 > 4624220
        self.assert_validation_error(validate_image_request, _prompt_payload(size="4000x4000"))

    def test_rejects_extreme_aspect_ratio(self):
        # 280*4500 = 1260000 在像素区间内，但 280*16 = 4480 < 4500
        self.assert_validation_error(validate_image_request, _prompt_payload(size="280x4500"))

    def test_rejects_webp_output_format(self):
        self.assert_validation_error(
            validate_image_request, _prompt_payload(output_format="webp"))

    def test_transparent_background_rejects_jpeg(self):
        error = self.assert_validation_error(
            validate_image_request,
            _prompt_payload(background="transparent", output_format="jpeg"))
        self.assertIn("png", error.message)

    def test_transparent_background_forces_png(self):
        validated = validate_image_request(_prompt_payload(background="transparent"))
        self.assertEqual(validated["output_format"], "png")
        self.assertEqual(validated["background"], "transparent")

    def test_rejects_string_watermark(self):
        self.assert_validation_error(validate_image_request, _prompt_payload(watermark="false"))

    # ---- 图层拆分校验 ----

    def test_layer_rejects_max_images_too_small(self):
        self.assert_validation_error(
            validate_image_request,
            _layer_payload(layer_decomposition_options={"max_images": 1}))

    def test_layer_rejects_string_max_images(self):
        self.assert_validation_error(
            validate_image_request,
            _layer_payload(layer_decomposition_options={"max_images": "30"}))

    def test_layer_rejects_string_text_recognition(self):
        self.assert_validation_error(
            validate_image_request,
            _layer_payload(layer_decomposition_options={"text_recognition": "yes"}))

    def test_layer_rejects_background_option(self):
        self.assert_validation_error(
            validate_image_request, _layer_payload(background="auto"))

    def test_layer_rejects_multiple_images(self):
        self.assert_validation_error(
            validate_image_request, _layer_payload(image=[PNG_DATA_URL, PNG_DATA_URL]))

    def test_layer_accepts_single_image_list(self):
        validated = validate_image_request(_layer_payload(image=[PNG_DATA_URL]))
        self.assertEqual(validated["image"], PNG_DATA_URL)
        self.assertTrue(validated["layer_decomposition"])
        self.assertEqual(validated["output_format"], "png")


class BuildGenerateRequestTests(SeedreamClientTestBase):
    def test_response_format_is_always_url(self):
        payload = build_generate_request("一只猫")
        self.assertEqual(payload["response_format"], "url")
        self.assertEqual(payload["model"], DEFAULT_MODEL)

    def test_single_image_is_string(self):
        payload = build_generate_request("一只猫", images=[PNG_DATA_URL])
        self.assertIsInstance(payload["image"], str)
        self.assertTrue(payload["image"].startswith("data:image/png;base64,"))

    def test_multiple_images_is_list(self):
        payload = build_generate_request("一只猫", images=[PNG_DATA_URL, PNG_DATA_URL])
        self.assertIsInstance(payload["image"], list)
        self.assertEqual(len(payload["image"]), 2)

    def test_no_images_omits_key(self):
        payload = build_generate_request("一只猫", images=[])
        self.assertNotIn("image", payload)

    def test_watermark_disabled_by_default(self):
        self.assertIs(build_generate_request("一只猫")["watermark"], False)
        self.assertIs(build_generate_request("一只猫", watermark=True)["watermark"], True)


class ToImageInputTests(SeedreamClientTestBase):
    def test_local_png_becomes_data_url(self):
        with tempfile.TemporaryDirectory() as tmp:
            path = Path(tmp) / "tiny.png"
            import base64
            path.write_bytes(base64.b64decode(PNG_1PX_B64))
            result = to_image_input(str(path))
        self.assertTrue(result.startswith("data:image/png;base64,"))

    def test_missing_path_raises_validation(self):
        with tempfile.TemporaryDirectory() as tmp:
            missing = str(Path(tmp) / "nope.png")
            error = self.assert_validation_error(to_image_input, missing)
        self.assertIn(missing, error.message)

    def test_oversized_file_raises_validation(self):
        with tempfile.TemporaryDirectory() as tmp:
            path = Path(tmp) / "huge.png"
            # 稀疏文件，避免真正写入 30 MB。
            with open(path, "wb") as handle:
                handle.truncate(MAX_IMAGE_BYTES + 1)
            self.assert_validation_error(to_image_input, str(path))

    def test_unsupported_suffix_raises_validation(self):
        with tempfile.TemporaryDirectory() as tmp:
            path = Path(tmp) / "note.txt"
            path.write_text("hello", encoding="utf-8")
            self.assert_validation_error(to_image_input, str(path))


class GenerateImageTests(SeedreamClientTestBase):
    def test_returns_normalized_images(self):
        upstream_result = {
            "data": [{"url": "https://example.com/a.png", "size": "2048x2048"}]
        }
        with mock.patch.object(client, "call_upstream", return_value=upstream_result) as upstream:
            result = generate_image("一只猫", model="doubao-seedream-test", api_key="sk-test")
        self.assertEqual(result["model"], "doubao-seedream-test")
        self.assertEqual(len(result["images"]), 1)
        image = result["images"][0]
        self.assertEqual(image["url"], "https://example.com/a.png")
        self.assertEqual(image["size"], "2048x2048")
        self.assertEqual(image["output_format"], "png")
        self.assertEqual(image["background"], "auto")
        payload = upstream.call_args[0][0]
        self.assertEqual(payload["response_format"], "url")

    def test_empty_data_raises_upstream_error(self):
        with mock.patch.object(client, "call_upstream", return_value={"data": []}):
            with self.assertRaises(SeedreamError) as ctx:
                generate_image("一只猫", model="doubao-seedream-test", api_key="sk-test")
        self.assertEqual(ctx.exception.kind, "upstream")


class DecomposeLayersTests(SeedreamClientTestBase):
    def test_sorts_layers_and_fills_defaults(self):
        upstream_result = {
            "data": [
                {"url": "https://example.com/layer-2.png", "z_index": 2, "name": "树枝",
                 "bounding_box": {"x": 5, "y": 5, "width": 10, "height": 10}},
                {"url": "https://example.com/base.png"},
                {"url": "https://example.com/layer-1.png", "z_index": 1,
                 "bounding_box": {"x": 0, "y": 0, "width": 10, "height": 10}},
            ]
        }
        with mock.patch.object(client, "call_upstream", return_value=upstream_result) as upstream:
            result = decompose_layers(
                PNG_DATA_URL, model="doubao-seedream-test", api_key="sk-test")

        self.assertEqual(result["model"], "doubao-seedream-test")
        self.assertTrue(result["base_image"]["is_base"])
        self.assertEqual(result["base_image"]["url"], "https://example.com/base.png")
        self.assertEqual(result["base_image"]["name"], "底图")

        layers = result["layers"]
        self.assertEqual([layer["url"] for layer in layers], [
            "https://example.com/layer-1.png",
            "https://example.com/layer-2.png",
        ])
        self.assertEqual(layers[0]["z_index"], 1)
        self.assertEqual(layers[1]["z_index"], 2)
        self.assertEqual(layers[0]["name"], "图层 1")
        self.assertEqual(layers[1]["name"], "树枝")
        self.assertIsNone(result["base_image"]["bounding_box"])
        self.assertEqual(layers[0]["bounding_box"], {"x": 0, "y": 0, "width": 10, "height": 10})

        payload = upstream.call_args[0][0]
        self.assertTrue(payload["layer_decomposition"])
        self.assertEqual(payload["layer_decomposition_options"],
                         {"max_images": 30, "text_recognition": False})


class CallUpstreamErrorTests(SeedreamClientTestBase):
    def test_http_error_masks_secret_and_sets_status(self):
        secret = "sk-secret-123456"
        body = json.dumps({
            "error": {"message": "Invalid key " + secret, "code": "AuthenticationError"}
        }).encode("utf-8")
        http_error = HTTPError(
            "https://example.com/api/v3/images/generations", 401, "Unauthorized", None,
            io.BytesIO(body))
        opener = mock.MagicMock()
        opener.open.side_effect = http_error

        with mock.patch.object(client, "build_opener", return_value=opener):
            with self.assertRaises(SeedreamError) as ctx:
                call_upstream({"model": "m"}, secret, "https://example.com/api/v3")

        error = ctx.exception
        self.assertEqual(error.kind, "upstream")
        self.assertEqual(error.status, 401)
        self.assertEqual(error.code, "AuthenticationError")
        self.assertNotIn(secret, error.message)
        self.assertIn("[已隐藏]", error.message)

    def test_network_error_kind(self):
        opener = mock.MagicMock()
        opener.open.side_effect = URLError("boom")
        with mock.patch.object(client, "build_opener", return_value=opener):
            with self.assertRaises(SeedreamError) as ctx:
                call_upstream({"model": "m"}, "sk-test", "https://example.com/api/v3")
        self.assertEqual(ctx.exception.kind, "network")


class ResolveConfigTests(SeedreamClientTestBase):
    def test_priority_param_over_env_over_dotenv_over_default(self):
        with tempfile.TemporaryDirectory() as tmp:
            env_path = Path(tmp) / ".env"
            env_path.write_text(
                "ARK_API_KEY=dotenv-key\n"
                "ARK_BASE_URL=https://dotenv.example.com/api/v3\n"
                "SEEDREAM_MODEL=dotenv-model\n",
                encoding="utf-8")
            with mock.patch.object(client, "_ENV_FILE", env_path):
                # 只有 .env
                with mock.patch.dict(os.environ, {}, clear=True):
                    config = resolve_config()
                    self.assertEqual(config["api_key"], "dotenv-key")
                    self.assertEqual(config["base_url"], "https://dotenv.example.com/api/v3")
                    self.assertEqual(config["model"], "dotenv-model")
                    self.assertEqual(config["timeout"], IMAGE_TIMEOUT)

                # 环境变量覆盖 .env
                with mock.patch.dict(
                        os.environ,
                        {"ARK_API_KEY": "env-key", "SEEDREAM_MODEL": "env-model"},
                        clear=True):
                    config = resolve_config()
                    self.assertEqual(config["api_key"], "env-key")
                    self.assertEqual(config["model"], "env-model")
                    # 未被环境变量覆盖的仍取 .env
                    self.assertEqual(config["base_url"], "https://dotenv.example.com/api/v3")

                    # 参数覆盖环境变量与 .env
                    config = resolve_config(
                        api_key="param-key",
                        base_url="https://param.example.com/api/v3",
                        model="param-model",
                        timeout=42)
                    self.assertEqual(config["api_key"], "param-key")
                    self.assertEqual(config["base_url"], "https://param.example.com/api/v3")
                    self.assertEqual(config["model"], "param-model")
                    self.assertEqual(config["timeout"], 42)

    def test_defaults_when_nothing_configured(self):
        with mock.patch.dict(os.environ, {}, clear=True):
            config = resolve_config()
        self.assertEqual(config["api_key"], "")
        self.assertEqual(config["base_url"], DEFAULT_BASE_URL)
        self.assertEqual(config["model"], DEFAULT_MODEL)
        self.assertEqual(config["timeout"], IMAGE_TIMEOUT)

    def test_invalid_base_url_raises_config_error(self):
        for bad in ("ftp://x", "http://u:p@h", "https://h/api?x=1", "not-a-url"):
            with self.subTest(base_url=bad):
                with self.assertRaises(SeedreamError) as ctx:
                    resolve_config(api_key="k", base_url=bad)
                self.assertEqual(ctx.exception.kind, "config")


if __name__ == "__main__":
    unittest.main()
