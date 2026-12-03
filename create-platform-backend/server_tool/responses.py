"""统一响应结构与业务错误类型。"""
from fastapi.responses import JSONResponse

NO_STORE_HEADERS = {"Cache-Control": "no-store", "X-Content-Type-Options": "nosniff"}


class ApiError(Exception):
    """携带 HTTP 状态码的业务错误，统一转换为 {"error": {"message": ...}}。"""

    def __init__(self, status, message):
        super().__init__(message)
        self.status = status
        self.message = message


def json_response(status, body):
    return JSONResponse(content=body, status_code=status, headers=NO_STORE_HEADERS)


def error_response(status, message):
    return json_response(status, {"error": {"message": message}})
