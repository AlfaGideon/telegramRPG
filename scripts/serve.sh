#!/usr/bin/env sh
set -eu

cd "$(dirname "$0")/.."
mkdir -p data

# Несекретные настройки (PORT, DATA_DIR, WEB_ORIGINS…) из .env, если файл есть.
if [ -f .env ]; then
  set -a
  # shellcheck disable=SC1091
  . ./.env
  set +a
fi

if [ -f data/api.pid ]; then
  PID=$(cat data/api.pid)
  if kill -0 "$PID" 2>/dev/null; then
    echo "Админка уже запущена (pid $PID): http://127.0.0.1:3000"
    exit 0
  fi
fi

if [ ! -f apps/web/dist/index.html ]; then
  echo "Собираю интерфейс…"
  pnpm build
fi

nohup node --import tsx apps/api/src/index.ts > data/api.log 2>&1 &
echo $! > data/api.pid

echo "Админка запускается (pid $(cat data/api.pid)): http://127.0.0.1:3000"
echo "Лог: data/api.log"
