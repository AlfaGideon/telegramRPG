#!/usr/bin/env sh
# Собирает payload для встроенного сервера внутри APK:
#   бандл сервера + статика админки + картинки сцен + рантайм bun (android arm64).
# Результат: build/server-payload.zip (первая запись — payload.version).
set -eu

ROOT=$(CDPATH= cd -- "$(dirname "$0")/.." && pwd)
STAGE="$ROOT/build/embedded-payload"
OUT="$ROOT/build/server-payload.zip"
BUNDLE="$ROOT/build/embedded/apps/api/src/server.bundle.js"

echo "→ бандл сервера"
node "$ROOT/scripts/build-embedded.mjs"

if [ ! -f "$ROOT/apps/web/dist/index.html" ]; then
  echo "→ собираю админку (pnpm build)"
  (cd "$ROOT" && pnpm build)
fi

rm -rf "$STAGE"
mkdir -p "$STAGE/apps/api/src" "$STAGE/apps/web" "$STAGE/assets" "$STAGE/data"

cp "$BUNDLE" "$STAGE/apps/api/src/server.bundle.js"
cp -R "$ROOT/apps/web/dist" "$STAGE/apps/web/dist"
cp -R "$ROOT/assets/scenes" "$STAGE/assets/scenes"

# Рантайм bun НЕ в payload: он идёт в APK как lib/arm64-v8a/libbun.so
# (см. build-apk.sh) — Android исполняет его из nativeLibraryDir.

# Версия payload: меняется при пересборке бандла или обновлении картинок.
# APK сравнивает её с извлечённой и перераспаковывает при расхождении.
VERSION="$(sha1sum "$BUNDLE" | cut -c1-16)-$(find "$STAGE/assets/scenes" -type f | wc -l | tr -d ' ')"
printf '%s' "$VERSION" > "$STAGE/payload.version"

rm -f "$OUT"
# payload.version — ПЕРВОЙ записью: APK читает её, не распаковывая весь архив.
(cd "$STAGE" && zip -q -X "$OUT" payload.version && zip -q -X -r "$OUT" . -x payload.version)
ls -lh "$OUT"
echo "Payload готов: $OUT (версия $VERSION)"
