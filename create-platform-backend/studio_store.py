"""本地 JSON 键值存储：config / storage / jobs 等数据原子写入 data/<key>.json。"""
import json
import os
import re
import tempfile
import threading
from pathlib import Path

from server_tool import ApiError

ROOT = Path(__file__).resolve().parent
KEYS = ("config", "storage", "jobs", "imageRecords", "draft", "audioDraft", "canvasIndex")
# 单个画布文档：canvas.<id>，id 仅允许小写字母、数字与连字符，校验通过后才拼进文件名。
CANVAS_KEY = re.compile(r"^canvas\.[a-z0-9-]{8,40}$")
MAX_BYTES = 32 * 1024 * 1024

_LOCK = threading.Lock()


def _data_dir():
    raw = os.environ.get("STUDIO_DATA_DIR", "").strip()
    return Path(raw).expanduser() if raw else ROOT / "data"


def is_valid_key(key):
    return isinstance(key, str) and (key in KEYS or bool(CANVAS_KEY.fullmatch(key)))


def _target(key):
    """校验白名单 key（绝不拼进路径）并确保目录存在。"""
    if not is_valid_key(key):
        raise ApiError(400, "不支持的数据键。")
    directory = _data_dir()
    try:
        directory.mkdir(parents=True, exist_ok=True)
    except OSError:
        raise ApiError(500, "本地数据目录不可用。") from None
    return directory / f"{key}.json"


def _updated_at(path):
    try:
        return int(path.stat().st_mtime * 1000)
    except OSError:
        return None


def read(key):
    """读取 key 对应 JSON；文件缺失或 JSON 损坏时返回 value=None，不报 500。"""
    path = _target(key)
    try:
        raw = path.read_bytes()
    except FileNotFoundError:
        return {"key": key, "value": None, "updatedAt": None}
    except OSError:
        raise ApiError(500, "读取本地数据失败。") from None
    try:
        value = json.loads(raw)
    except (ValueError, UnicodeError):
        return {"key": key, "value": None, "updatedAt": None}
    return {"key": key, "value": value, "updatedAt": _updated_at(path)}


def write(key, value):
    """序列化 JSON 后原子替换，权限 0600；单条不小于 32MB 时返回 413。"""
    path = _target(key)
    try:
        raw = json.dumps(value, ensure_ascii=False).encode("utf-8")
    except (TypeError, ValueError):
        raise ApiError(400, "数据无法序列化为 JSON。") from None
    if len(raw) >= MAX_BYTES:
        raise ApiError(413, "数据超过 32 MB，无法保存。")

    with _LOCK:
        fd, temp_path = tempfile.mkstemp(prefix=".tmp-", suffix=".json", dir=str(path.parent))
        try:
            with os.fdopen(fd, "wb") as handle:
                handle.write(raw)
                handle.flush()
                os.fsync(handle.fileno())
            os.chmod(temp_path, 0o600)
            os.replace(temp_path, path)
        except BaseException:
            try:
                os.unlink(temp_path)
            except OSError:
                pass
            raise
        updated = _updated_at(path)
    return {"key": key, "updatedAt": updated}


def delete(key):
    """删除 key 对应文件；文件不存在时同样返回成功。"""
    path = _target(key)
    try:
        path.unlink()
        deleted = True
    except FileNotFoundError:
        deleted = False
    except OSError:
        raise ApiError(500, "删除本地数据失败。") from None
    return {"key": key, "deleted": deleted}
