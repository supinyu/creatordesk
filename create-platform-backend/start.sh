#!/usr/bin/env bash
# 启动 Seedance Studio 后端：先释放端口上的旧进程，再启动服务。
# 用法：./start.sh          （默认端口 8875）
#       PORT=9000 ./start.sh
#       PYTHON=/path/to/python ./start.sh
set -euo pipefail

cd "$(dirname "$0")"

PORT="${PORT:-8875}"
PYTHON="${PYTHON:-python}"

list_pids() {
  lsof -nP -tiTCP:"$PORT" -sTCP:LISTEN 2>/dev/null || true
}

OLD_PIDS="$(list_pids)"
if [ -n "$OLD_PIDS" ]; then
  echo "端口 ${PORT} 被占用，正在停止进程：${OLD_PIDS}"
  # shellcheck disable=SC2086
  kill $OLD_PIDS 2>/dev/null || true
  for _ in $(seq 1 25); do
    [ -z "$(list_pids)" ] && break
    sleep 0.2
  done
  LEFT="$(list_pids)"
  if [ -n "$LEFT" ]; then
    echo "进程未退出，强制结束：$LEFT"
    # shellcheck disable=SC2086
    kill -9 $LEFT 2>/dev/null || true
    sleep 0.3
  fi
fi

echo "启动后端：${PYTHON} server.py（端口 ${PORT}）"
exec "$PYTHON" server.py
