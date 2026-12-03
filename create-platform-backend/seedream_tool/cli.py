"""seedream_tool 命令行入口：python3 -m seedream_tool <generate|layers|describe>。"""
import argparse
import json
import sys

from . import __version__
from .client import (
    DEFAULT_BASE_URL,
    DEFAULT_MODEL,
    ENDPOINT,
    IMAGE_TIMEOUT,
    SeedreamError,
    build_generate_request,
    build_layers_request,
    decompose_layers,
    download_file,
    generate_image,
    mask_secret,
    resolve_config,
)

_EXIT_CODES = {"validation": 2, "config": 3, "upstream": 4, "network": 5}


class _UsageError(Exception):
    pass


class _Parser(argparse.ArgumentParser):
    def error(self, message):
        raise _UsageError(message)


def _emit(document, pretty=False):
    print(json.dumps(document, ensure_ascii=False, indent=2 if pretty else None), flush=True)


def _error_document(command, error, secret=None):
    detail = error.to_dict()
    if secret:
        detail["message"] = mask_secret(detail["message"], secret)
        if isinstance(detail.get("code"), str):
            detail["code"] = mask_secret(detail["code"], secret)
    return {"ok": False, "command": command, "error": detail}


def _command_of(argv):
    for token in argv:
        if token in {"generate", "layers", "describe"}:
            return token
    return ""


def _add_common(parser):
    parser.add_argument("--api-key", help="火山方舟 API Key；缺省读取 ARK_API_KEY 或 .env。")
    parser.add_argument("--base-url", help=f"API 基础地址，默认 {DEFAULT_BASE_URL}。")
    parser.add_argument("--model", help=f"图片模型或 Endpoint ID，默认 {DEFAULT_MODEL}。")
    parser.add_argument("--timeout", type=int, default=IMAGE_TIMEOUT, help="请求超时秒数，默认 300。")
    parser.add_argument("--out", help="下载结果图片到指定目录。")
    parser.add_argument("--dry-run", action="store_true", help="只输出请求体，不读取 API Key、不发起请求。")
    parser.add_argument("--pretty", action="store_true", help="以两空格缩进输出 JSON。")


def _build_parser():
    parser = _Parser(prog="seedream_tool", description="调用火山方舟 Seedream 生成图片或拆分图层，输出 JSON。")
    subparsers = parser.add_subparsers(dest="command", required=True)

    generate = subparsers.add_parser("generate", help="根据提示词生成图片。")
    generate.add_argument("--prompt", required=True, help="图片生成提示词。")
    generate.add_argument("--image", action="append", help="参考图片：本地路径或 URL，可重复传入。")
    generate.add_argument("--size", default="2K", help="输出尺寸：1K、1.5K、2K 或 宽x高，默认 2K。")
    generate.add_argument("--format", dest="output_format", choices=["png", "jpeg"], default="png",
                          help="输出格式，默认 png。")
    generate.add_argument("--background", choices=["auto", "opaque", "transparent"], default="auto",
                          help="背景，默认 auto。")
    watermark = generate.add_mutually_exclusive_group()
    watermark.add_argument("--watermark", dest="watermark", action="store_true", help="添加水印（默认不添加）。")
    watermark.add_argument("--no-watermark", dest="watermark", action="store_false", help="不添加水印（默认）。")
    generate.set_defaults(watermark=False)
    _add_common(generate)

    layers = subparsers.add_parser("layers", help="把单张图片拆分为图层。")
    layers.add_argument("--image", required=True, help="待拆分图片：本地路径或 URL。")
    layers.add_argument("--prompt", help="可选的拆分提示词。")
    layers.add_argument("--size", choices=["auto", "1K", "1.5K", "2K"], default="auto",
                        help="输出尺寸，默认 auto。")
    layers.add_argument("--max-images", dest="max_images", type=int, default=30,
                        help="最大输出图片数，2–100，默认 30。")
    layers.add_argument("--ocr", action="store_true", help="启用富文本 OCR。")
    _add_common(layers)

    describe = subparsers.add_parser("describe", help="输出能力清单。")
    describe.add_argument("--pretty", action="store_true", help="以两空格缩进输出 JSON。")
    return parser


def _describe_document():
    common = [
        {"name": "--api-key", "type": "string", "required": False,
         "description": "火山方舟 API Key；缺省读取 ARK_API_KEY 或 .env。"},
        {"name": "--base-url", "type": "string", "required": False, "default": DEFAULT_BASE_URL,
         "description": "API 基础地址。"},
        {"name": "--model", "type": "string", "required": False, "default": DEFAULT_MODEL,
         "description": "图片模型或 Endpoint ID。"},
        {"name": "--timeout", "type": "integer", "required": False, "default": IMAGE_TIMEOUT,
         "description": "请求超时秒数。"},
        {"name": "--out", "type": "string", "required": False,
         "description": "下载结果图片到指定目录；未指定则只返回链接。"},
        {"name": "--dry-run", "type": "boolean", "required": False, "default": False,
         "description": "只输出请求体，不读取 API Key、不发起网络请求。"},
        {"name": "--pretty", "type": "boolean", "required": False, "default": False,
         "description": "以两空格缩进输出 JSON。"},
    ]
    generate_params = [
        {"name": "--prompt", "type": "string", "required": True, "description": "图片生成提示词。"},
        {"name": "--image", "type": "string", "required": False,
         "description": "参考图片的本地路径或 URL，可重复传入，最多 10 张。"},
        {"name": "--size", "type": "string", "required": False, "default": "2K",
         "enum": ["1K", "1.5K", "2K", "宽x高"],
         "description": "输出尺寸；宽x高需总像素 921600–4624220、宽高比 1/16–16。"},
        {"name": "--format", "type": "string", "required": False, "default": "png",
         "enum": ["png", "jpeg"], "description": "输出格式。"},
        {"name": "--background", "type": "string", "required": False, "default": "auto",
         "enum": ["auto", "opaque", "transparent"], "description": "背景；transparent 时强制 png。"},
        {"name": "--watermark", "type": "boolean", "required": False, "default": False,
         "description": "是否添加水印；默认不加水印，用 --watermark 开启。"},
    ]
    layers_params = [
        {"name": "--image", "type": "string", "required": True,
         "description": "待拆分的单张图片：本地路径或 URL（仅 jpeg/png）。"},
        {"name": "--prompt", "type": "string", "required": False, "description": "可选的拆分提示词。"},
        {"name": "--size", "type": "string", "required": False, "default": "auto",
         "enum": ["auto", "1K", "1.5K", "2K"], "description": "输出尺寸。"},
        {"name": "--max-images", "type": "integer", "required": False, "default": 30,
         "description": "最大输出图片数，2–100。"},
        {"name": "--ocr", "type": "boolean", "required": False, "default": False,
         "description": "启用富文本 OCR。"},
    ]
    return {
        "ok": True,
        "name": "seedream_tool",
        "version": __version__,
        "description": "调用火山方舟 Seedream 生成图片或拆分图层，输出 JSON。",
        "env": {
            "ARK_API_KEY": "火山方舟 API Key（必填，也可写入项目根目录 .env）。",
            "ARK_BASE_URL": f"API 基础地址，默认 {DEFAULT_BASE_URL}。",
            "SEEDREAM_MODEL": f"默认图片模型，默认 {DEFAULT_MODEL}。",
        },
        "defaults": {"base_url": DEFAULT_BASE_URL, "model": DEFAULT_MODEL, "timeout": IMAGE_TIMEOUT},
        "endpoint": ENDPOINT,
        "exit_codes": {
            "0": "成功",
            "2": "参数/校验错误",
            "3": "配置错误（缺少 API Key）",
            "4": "上游接口错误",
            "5": "网络或超时",
        },
        "commands": {
            "generate": {
                "summary": "根据提示词和可选参考图生成图片，返回图片链接。",
                "params": generate_params + common,
            },
            "layers": {
                "summary": "把一张图片拆分为底图与多个图层，可选出图尺寸、最大数量与 OCR。",
                "params": layers_params + common,
            },
            "describe": {"summary": "输出本工具的能力清单（JSON）。"},
        },
    }


def _attach_local(item, out_dir, index):
    item["local_path"] = download_file(item["url"], out_dir, prefix="seedream", index=index)
    return item


def _run_generate(args):
    if args.dry_run:
        config = resolve_config(base_url=args.base_url, model=args.model, timeout=args.timeout)
        payload = build_generate_request(
            args.prompt, args.image, size=args.size, output_format=args.output_format,
            background=args.background, watermark=args.watermark, model=config["model"])
        return 0, {
            "ok": True, "command": "generate", "dry_run": True,
            "model": config["model"], "base_url": config["base_url"],
            "endpoint": ENDPOINT, "request": payload,
        }
    result = generate_image(
        args.prompt, args.image, size=args.size, output_format=args.output_format,
        background=args.background, watermark=args.watermark, model=args.model,
        api_key=args.api_key, base_url=args.base_url, timeout=args.timeout)
    if args.out:
        for index, item in enumerate(result["images"], 1):
            _attach_local(item, args.out, index)
    return 0, {"ok": True, "command": "generate", "model": result["model"], "images": result["images"]}


def _run_layers(args):
    if args.dry_run:
        config = resolve_config(base_url=args.base_url, model=args.model, timeout=args.timeout)
        payload = build_layers_request(
            args.image, prompt=args.prompt, size=args.size,
            max_images=args.max_images, ocr=args.ocr, model=config["model"])
        return 0, {
            "ok": True, "command": "layers", "dry_run": True,
            "model": config["model"], "base_url": config["base_url"],
            "endpoint": ENDPOINT, "request": payload,
        }
    result = decompose_layers(
        args.image, prompt=args.prompt, size=args.size, max_images=args.max_images,
        ocr=args.ocr, model=args.model, api_key=args.api_key,
        base_url=args.base_url, timeout=args.timeout)
    if args.out:
        _attach_local(result["base_image"], args.out, 1)
        for index, layer in enumerate(result["layers"], 2):
            _attach_local(layer, args.out, index)
    return 0, {
        "ok": True, "command": "layers", "model": result["model"],
        "base_image": result["base_image"], "layers": result["layers"],
    }


def main(argv=None):
    argv = list(sys.argv[1:] if argv is None else argv)
    try:
        args = _build_parser().parse_args(argv)
    except _UsageError as exc:
        _emit(_error_document(_command_of(argv), SeedreamError("validation", f"参数错误：{exc}")))
        return 2

    command = args.command
    if command == "describe":
        _emit(_describe_document(), args.pretty)
        return 0

    pretty = args.pretty
    try:
        if command == "generate":
            code, document = _run_generate(args)
        else:
            code, document = _run_layers(args)
    except SeedreamError as exc:
        _emit(_error_document(command, exc, args.api_key), pretty)
        return _EXIT_CODES.get(exc.kind, 4)
    except Exception as exc:
        error = SeedreamError("upstream", f"工具内部错误：{exc}", status=500)
        _emit(_error_document(command, error, args.api_key), pretty)
        return 4
    _emit(document, pretty)
    return code
