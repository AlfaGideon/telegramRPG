#!/usr/bin/env sh
set -eu

ROOT=$(CDPATH= cd -- "$(dirname "$0")/.." && pwd)
SDK="$ROOT/.antigem/android"
AJAR="$SDK/android-35/android.jar"
BUILD="$SDK/build"
DIST="$ROOT/dist"
KEYSTORE="$SDK/release.keystore"
PASSFILE="$SDK/keystore.pass"
OUT="$DIST/TelegramRPG-control.apk"

if [ ! -f "$AJAR" ]; then
  echo "Нет android.jar. Скачай platform-35 в $SDK" >&2
  exit 1
fi

for tool in aapt2 d8 apksigner javac keytool zip; do
  if ! command -v "$tool" >/dev/null 2>&1; then
    echo "Не найден $tool. Установи: pkg install $tool (javac/keytool — openjdk-17)" >&2
    exit 1
  fi
done

rm -rf "$BUILD"
mkdir -p "$BUILD/gen" "$BUILD/classes" "$BUILD/dex" "$DIST"

echo "→ ресурсы"
if [ -f "$ROOT/scripts/generate-apk-icon.ts" ]; then
  node --import tsx "$ROOT/scripts/generate-apk-icon.ts" >/dev/null
fi
aapt2 compile --dir "$ROOT/android/res" -o "$BUILD/res.zip"
aapt2 link \
  -o "$BUILD/unsigned.apk" \
  -I "$AJAR" \
  --manifest "$ROOT/android/AndroidManifest.xml" \
  -R "$BUILD/res.zip" \
  --java "$BUILD/gen" \
  --min-sdk-version 26 \
  --target-sdk-version 33 \
  --version-code 11 \
  --version-name 1.10 \
  --auto-add-overlay

echo "→ Java"
find "$ROOT/android/java" "$BUILD/gen" -name '*.java' > "$BUILD/sources.txt"
javac --release 11 -encoding UTF-8 -classpath "$AJAR" -d "$BUILD/classes" @"$BUILD/sources.txt"

echo "→ DEX"
find "$BUILD/classes" -name '*.class' > "$BUILD/classes.txt"
# shellcheck disable=SC2046
d8 --lib "$AJAR" --min-api 26 --output "$BUILD/dex" $(cat "$BUILD/classes.txt")

echo "→ APK"
cp "$BUILD/dex/classes.dex" "$BUILD/classes.dex"
(cd "$BUILD" && zip -q -j unsigned.apk classes.dex)

# Встроенный сервер (APK без Termux): payload с бандлом/админкой/картинками
# и рантайм bun как native-библиотека (исполняется из nativeLibraryDir).
if [ -f "$ROOT/build/server-payload.zip" ]; then
  echo "→ встроенный сервер (payload + bun)"
  if [ ! -f "$ROOT/build/embedded/bun-android/bun" ]; then
    echo "ОШИБКА: есть payload, но нет рантайма build/embedded/bun-android/bun" >&2
    exit 1
  fi
  rm -rf "$BUILD/embedded-stage"
  mkdir -p "$BUILD/embedded-stage/assets" "$BUILD/embedded-stage/lib/arm64-v8a"
  cp "$ROOT/build/server-payload.zip" "$BUILD/embedded-stage/assets/server-payload.zip"
  cp "$ROOT/build/embedded/bun-android/bun" "$BUILD/embedded-stage/lib/arm64-v8a/libbun.so"
  (cd "$BUILD/embedded-stage" && zip -q -r "$BUILD/unsigned.apk" assets lib)
fi

ALIGNED="$BUILD/unsigned.apk"
if command -v zipalign >/dev/null 2>&1; then
  zipalign -f 4 "$BUILD/unsigned.apk" "$BUILD/aligned.apk"
  ALIGNED="$BUILD/aligned.apk"
fi

if [ ! -f "$KEYSTORE" ]; then
  echo "→ ключ подписи"
  if [ ! -f "$PASSFILE" ]; then
    (head -c 24 /dev/urandom | base64 | tr -d '\n' > "$PASSFILE")
    chmod 600 "$PASSFILE"
  fi
  PASS=$(cat "$PASSFILE")
  keytool -genkeypair \
    -keystore "$KEYSTORE" \
    -alias telegramrpg \
    -keyalg RSA \
    -keysize 2048 \
    -validity 10000 \
    -storepass "$PASS" \
    -keypass "$PASS" \
    -dname "CN=Telegram RPG, OU=Control, O=AntiGem, L=Mobile, C=RU" >/dev/null 2>&1
  chmod 600 "$KEYSTORE"
fi

PASS=$(cat "$PASSFILE")
echo "→ подпись"
apksigner sign \
  --ks "$KEYSTORE" \
  --ks-key-alias telegramrpg \
  --ks-pass "pass:$PASS" \
  --key-pass "pass:$PASS" \
  --out "$OUT" \
  "$ALIGNED"

apksigner verify --print-certs "$OUT" | head -4
ls -lh "$OUT"
echo "Готово: $OUT"
