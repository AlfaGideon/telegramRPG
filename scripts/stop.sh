#!/usr/bin/env sh
cd "$(dirname "$0")/.."

PID=""
if [ -f data/api.pid ]; then
  PID=$(cat data/api.pid)
fi

if [ -n "$PID" ] && kill -0 "$PID" 2>/dev/null; then
  kill "$PID" 2>/dev/null || true
  for _ in 1 2 3 4 5 6 7 8 9 10; do
    kill -0 "$PID" 2>/dev/null || break
    sleep 0.3
  done
  kill -9 "$PID" 2>/dev/null || true
fi

rm -f data/api.pid

# Подстраховка на случай запуска вручную.
for pid in $(pgrep -f '[a]pps/api/src/index.ts' 2>/dev/null || true); do
  kill "$pid" 2>/dev/null || true
done

echo "Админка остановлена"
