"""Upload reference videos to a user's private Volcengine TOS bucket."""
import re
import struct
import time
import uuid

MAX_VIDEO = 200 * 1024 * 1024


def validate_config(config):
    if not isinstance(config, dict):
        raise ValueError("请在 API 配置中填写视频上传存储。")
    result = {}
    for field in ("bucket", "region", "accessKey", "secretKey"):
        value = config.get(field)
        if not isinstance(value, str) or not value or len(value) > 256 or not value.isascii() or any(c.isspace() for c in value):
            raise ValueError("视频上传存储配置不完整或格式无效。")
        result[field] = value
    if not re.fullmatch(r"[a-z0-9][a-z0-9-]{1,61}[a-z0-9]", result["bucket"]):
        raise ValueError("请输入有效的 TOS Bucket 名称。")
    if not re.fullmatch(r"[a-z]{2}-[a-z]+(?:-[a-z]+)?", result["region"]):
        raise ValueError("请输入有效的 TOS 区域，例如 cn-beijing。")
    return result


def validate_container(stream, length):
    header = stream.read(16)
    stream.seek(0)
    if len(header) < 16:
        raise ValueError("视频文件不完整，请使用有效的 MP4 / MOV。")
    box_size, box_type = struct.unpack(">I4s", header[:8])
    # QuickTime MOV may precede moov/mdat with a wide/free atom.
    if box_type not in {b"ftyp", b"moov", b"mdat", b"wide", b"free"}:
        raise ValueError("文件内容不是可识别的 MP4 / MOV 视频。")
    if box_size == 1:
        box_size = struct.unpack(">Q", header[8:16])[0]
        minimum = 16
    else:
        minimum = 8
    if box_size != 0 and not minimum <= box_size <= length:
        raise ValueError("视频文件不完整，请重新选择文件。")


def upload_video(stream, length, mime, config):
    try:
        import tos
        from tos.enum import ACLType, HttpMethodType
    except ImportError:
        raise RuntimeError("视频上传依赖未安装，请重新运行「启动.command」安装依赖后重试。") from None
    client = None
    try:
        client = tos.TosClientV2(
            config["accessKey"], config["secretKey"],
            endpoint=f'https://tos-{config["region"]}.volces.com',
            region=config["region"], max_retry_count=0,
            connection_time=15, socket_timeout=120, request_timeout=600,
            follow_redirect_times=0,
        )
        key = "seedance-reference/" + uuid.uuid4().hex + (".mov" if mime == "video/quicktime" else ".mp4")
        client.put_object(config["bucket"], key, content=stream,
                          content_length=length, content_type=mime, acl=ACLType.ACL_Private)
        expires = 86400
        url = client.pre_signed_url(HttpMethodType.Http_Method_Get,
                                    bucket=config["bucket"], key=key, expires=expires).signed_url
        return {"url": url, "expiresAt": int(time.time() + expires) * 1000}
    except Exception:
        # SDK errors can include credentials and signed URLs. Never relay them.
        raise RuntimeError("视频上传失败，请检查网络、TOS 区域、Bucket 和密钥权限（PutObject / GetObject / PutObjectAcl）。") from None
    finally:
        if client is not None:
            try:
                client.close()
            except Exception:
                pass
