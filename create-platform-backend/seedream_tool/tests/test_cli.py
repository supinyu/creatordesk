"""seedream_tool.cli 的单元测试。

通过 cli.main([...]) 直接调用，捕获 stdout。所有网络原语都被 mock，
不会发起任何真实请求。
"""
import contextlib
import io
import json
import os
import sys
import unittest
from pathlib import Path
from unittest import mock

sys.path.insert(0, str(Path(__file__).resolve().parents[2]))

from seedream_tool import cli, client
from seedream_tool.client import SeedreamError

MISSING_ENV_FILE = Path("/nonexistent/seedream_tool_tests/.env")


def _run(argv):
    buffer = io.StringIO()
    with contextlib.redirect_stdout(buffer):
        code = cli.main(argv)
    return code, json.loads(buffer.getvalue())


class CliTestBase(unittest.TestCase):
    def setUp(self):
        opener_patch = mock.patch.object(
            client, "build_opener", side_effect=AssertionError("测试不得发起真实网络请求"))
        opener_patch.start()
        self.addCleanup(opener_patch.stop)
        urlopen_patch = mock.patch.object(
            client, "urlopen", side_effect=AssertionError("测试不得发起真实网络请求"))
        urlopen_patch.start()
        self.addCleanup(urlopen_patch.stop)


class DescribeTests(CliTestBase):
    def test_describe_outputs_capability_document(self):
        code, document = _run(["describe"])
        self.assertEqual(code, 0)
        self.assertIs(document["ok"], True)
        self.assertEqual(
            set(document["commands"]), {"generate", "layers", "describe"})
        self.assertIn("exit_codes", document)
        self.assertIn("endpoint", document)
        self.assertIn("generate", document["commands"])
        self.assertIn("params", document["commands"]["generate"])


class DryRunTests(CliTestBase):
    def test_dry_run_never_calls_upstream(self):
        with mock.patch.object(
                client, "call_upstream", side_effect=AssertionError("dry-run 不应发请求")):
            code, document = _run(["generate", "--prompt", "一只猫", "--dry-run"])
        self.assertEqual(code, 0)
        self.assertIs(document["ok"], True)
        self.assertIs(document["dry_run"], True)
        self.assertEqual(document["request"]["prompt"], "一只猫")
        self.assertEqual(document["request"]["response_format"], "url")

    def test_layers_dry_run(self):
        with mock.patch.object(
                client, "call_upstream", side_effect=AssertionError("dry-run 不应发请求")):
            code, document = _run([
                "layers", "--image", "https://example.com/in.png", "--dry-run"])
        self.assertEqual(code, 0)
        self.assertIs(document["ok"], True)
        self.assertIs(document["request"]["layer_decomposition"], True)


class ValidationErrorTests(CliTestBase):
    def test_invalid_size_exits_2(self):
        code, document = _run(["generate", "--prompt", "x", "--size", "4K"])
        self.assertEqual(code, 2)
        self.assertIs(document["ok"], False)
        self.assertEqual(document["error"]["type"], "validation")
        self.assertEqual(document["command"], "generate")

    def test_missing_prompt_exits_2(self):
        code, document = _run(["generate"])
        self.assertEqual(code, 2)
        self.assertIs(document["ok"], False)
        self.assertEqual(document["error"]["type"], "validation")


class ConfigErrorTests(CliTestBase):
    def test_missing_api_key_exits_3_before_request(self):
        with mock.patch.object(client, "_ENV_FILE", MISSING_ENV_FILE):
            with mock.patch.dict(os.environ, {}, clear=True):
                code, document = _run(["generate", "--prompt", "x"])
        self.assertEqual(code, 3)
        self.assertIs(document["ok"], False)
        self.assertEqual(document["error"]["type"], "config")


class GenerateSuccessTests(CliTestBase):
    IMAGE = {
        "url": "https://example.com/a.png",
        "size": "2K",
        "output_format": "png",
        "background": "auto",
    }

    def test_success_outputs_images(self):
        result = {"model": "m", "images": [dict(self.IMAGE)]}
        with mock.patch.object(cli, "generate_image", return_value=result):
            code, document = _run(["generate", "--prompt", "一只猫"])
        self.assertEqual(code, 0)
        self.assertIs(document["ok"], True)
        self.assertEqual(document["command"], "generate")
        self.assertEqual(document["model"], "m")
        self.assertEqual(document["images"][0]["url"], "https://example.com/a.png")
        self.assertNotIn("local_path", document["images"][0])

    def test_out_attaches_local_path(self):
        result = {"model": "m", "images": [dict(self.IMAGE)]}
        local = "/tmp/xxx/seedream-1.png"
        with mock.patch.object(cli, "generate_image", return_value=result):
            with mock.patch.object(cli, "download_file", return_value=local) as download:
                code, document = _run([
                    "generate", "--prompt", "一只猫", "--out", "/tmp/xxx"])
        self.assertEqual(code, 0)
        self.assertIs(document["ok"], True)
        self.assertEqual(document["images"][0]["local_path"], local)
        self.assertEqual(download.call_args[0][0], "https://example.com/a.png")


class LayersSuccessTests(CliTestBase):
    def test_layers_outputs_base_image_and_layers(self):
        result = {
            "model": "m",
            "base_image": {
                "is_base": True, "z_index": 0, "url": "https://example.com/base.png",
                "size": "auto", "name": "底图", "description": "",
                "bounding_box": None, "text_recognition": None,
            },
            "layers": [
                {
                    "is_base": False, "z_index": 1, "url": "https://example.com/layer-1.png",
                    "size": "auto", "name": "图层 1", "description": "",
                    "bounding_box": {"x": 0, "y": 0, "width": 10, "height": 10},
                    "text_recognition": None,
                },
                {
                    "is_base": False, "z_index": 2, "url": "https://example.com/layer-2.png",
                    "size": "auto", "name": "图层 2", "description": "",
                    "bounding_box": {"x": 5, "y": 5, "width": 10, "height": 10},
                    "text_recognition": None,
                },
            ],
        }
        with mock.patch.object(cli, "decompose_layers", return_value=result):
            code, document = _run([
                "layers", "--image", "https://example.com/in.png", "--size", "auto"])
        self.assertEqual(code, 0)
        self.assertIs(document["ok"], True)
        self.assertEqual(document["command"], "layers")
        self.assertEqual(document["base_image"]["url"], "https://example.com/base.png")
        self.assertTrue(document["base_image"]["is_base"])
        self.assertEqual(len(document["layers"]), 2)
        self.assertEqual(document["layers"][1]["url"], "https://example.com/layer-2.png")


class UpstreamErrorTests(CliTestBase):
    def test_upstream_error_exits_4(self):
        error = SeedreamError("upstream", "boom", status=400)
        with mock.patch.object(cli, "generate_image", side_effect=error):
            code, document = _run(["generate", "--prompt", "x"])
        self.assertEqual(code, 4)
        self.assertIs(document["ok"], False)
        self.assertEqual(document["error"]["type"], "upstream")
        self.assertEqual(document["error"]["status"], 400)
        self.assertEqual(document["error"]["message"], "boom")

    def test_network_error_exits_5(self):
        error = SeedreamError("network", "无法连接")
        with mock.patch.object(cli, "generate_image", side_effect=error):
            code, document = _run(["generate", "--prompt", "x"])
        self.assertEqual(code, 5)
        self.assertEqual(document["error"]["type"], "network")

    def test_output_never_contains_api_key(self):
        secret = "sk-test-secret"
        error = SeedreamError("upstream", "请求失败：" + secret, status=400)
        with mock.patch.object(cli, "generate_image", side_effect=error):
            buffer = io.StringIO()
            with contextlib.redirect_stdout(buffer):
                code = cli.main([
                    "generate", "--prompt", "x", "--api-key", secret])
        output = buffer.getvalue()
        self.assertEqual(code, 4)
        self.assertNotIn(secret, output)
        self.assertIn("[已隐藏]", output)


if __name__ == "__main__":
    unittest.main()
