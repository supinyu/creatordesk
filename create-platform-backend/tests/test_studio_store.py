"""studio_store 画布键的读写与安全校验。运行：cd create-platform-backend && ../.venv/bin/python -m unittest discover tests"""
import os
import tempfile
import unittest
from pathlib import Path
from unittest import mock

import studio_store
from server_tool import ApiError

CANVAS_ID = "3f2b8c1e-5a7d-4e9f-9c3b-2d1e0f6a7b8c"


class CanvasKeyTest(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.env = mock.patch.dict(os.environ, {"STUDIO_DATA_DIR": self.tmp.name})
        self.env.start()

    def tearDown(self):
        self.env.stop()
        self.tmp.cleanup()

    def test_valid_keys(self):
        self.assertTrue(studio_store.is_valid_key("canvasIndex"))
        self.assertTrue(studio_store.is_valid_key(f"canvas.{CANVAS_ID}"))
        self.assertTrue(studio_store.is_valid_key("jobs"))

    def test_rejects_unsafe_canvas_ids(self):
        for key in (
            "canvas.",
            "canvas.short",
            "canvas.../../etc",
            "canvas.ABCDEFGH1",
            "canvas.abc/def12",
            "canvas.abc_def123",
            f"canvas.{'a' * 41}",
            "canvasx.abcdefgh",
            "other",
        ):
            with self.subTest(key=key):
                self.assertFalse(studio_store.is_valid_key(key))
                with self.assertRaises(ApiError):
                    studio_store.read(key)

    def test_canvas_roundtrip_and_delete(self):
        key = f"canvas.{CANVAS_ID}"
        self.assertIsNone(studio_store.read(key)["value"])
        doc = {"id": CANVAS_ID, "name": "测试画布", "nodes": [], "edges": []}
        studio_store.write(key, doc)
        self.assertEqual(studio_store.read(key)["value"], doc)
        self.assertTrue(Path(self.tmp.name, f"{key}.json").exists())
        self.assertTrue(studio_store.delete(key)["deleted"])
        self.assertIsNone(studio_store.read(key)["value"])
        self.assertFalse(studio_store.delete(key)["deleted"])

    def test_index_roundtrip(self):
        studio_store.write("canvasIndex", [{"id": CANVAS_ID, "name": "A"}])
        self.assertEqual(studio_store.read("canvasIndex")["value"][0]["id"], CANVAS_ID)

    def test_size_limit(self):
        with mock.patch.object(studio_store, "MAX_BYTES", 64):
            with self.assertRaises(ApiError) as ctx:
                studio_store.write(f"canvas.{CANVAS_ID}", {"blob": "x" * 100})
            self.assertEqual(ctx.exception.status, 413)


if __name__ == "__main__":
    unittest.main()
