# APK-компаньон

Это Android-клиент для админ-панели Telegram RPG, **с встроенным сервером**: в APK лежит рантайм bun (arm64) и полный бандл сервера — бот и админка работают на телефоне **без Termux/AntiGem**. Для старых установок сохранён резервный запуск через `com.termux.RUN_COMMAND`. Дополнительно APK даёт быстрый доступ к панели — через плавающий пузырь и домашний виджет.

## Что умеет

- Открывает админку `http://127.0.0.1:3000` в WebView.
- **Запускает сервер на телефоне**: при открытии приложения (если сервер офлайн), по кнопке «▶ Запустить сервер» на экране ошибки и из плавающей панели — через `com.termux.RUN_COMMAND` выполняет `cd ~/telegramRPG && pnpm serve`. Сервер сам поднимает бота (`isAutostart` + токен).
- Плавающий пузырь «⚔» поверх других приложений с мини-панелью «Бот» (токен, запуск/остановка).
- **Домашний виджет** (на рабочем столе): статус сервера и кнопка «▶ Запустить сервер»; тап по виджету открывает админку.
- Постоянное уведомление и foreground service с wake lock, чтобы пузырь не засыпал.
- Автозапуск после перезагрузки: сервер (лучше старта) и пузырь, если они были включены.

## Встроенный режим (основной, без Termux)

- В APK вшиты `assets/server-payload.zip` (бандл сервера + статика админки + картинки сцен)
  и `lib/arm64-v8a/libbun.so` (рантайм Bun для Android arm64).
- При первом запуске payload распаковывается в `files/server/`, bun исполняется из
  `nativeLibraryDir` (так обходится запрет Android 10+ на `exec()` из writable-папок).
- Процессом управляет `EmbeddedServer` (watchdog, перезапуск, лог в `data/server/server.log`).
- Токен бота и вся игровая база (`data/game.db`) — в `files/server/data/`; токен вводится
  один раз в админке (раздел «Бот»), база переживает обновления APK.
- **Обновления контента и бота** = новая сборка APK (workflow «APK» кладёт её в релиз
  `apk-latest`); установка идёт поверх, данные сохраняются.
- **OTA-кнопка «Обновить»** в шапке приложения: сверяет `versionCode` с релизом
  (asset `version.txt`), скачивает APK и запускает системную установку поверх
  (`Updater.java`, PackageInstaller). Подпись постоянная — keystore живёт в кэше CI.
- Нужен телефон с ARM64 (все современные).

## Условия запуска через Termux/AntiGem (резервный режим)

1. На телефоне установлен Termux (или форк AntiGem) с экшеном `com.termux.RUN_COMMAND`.
2. В `~/.termux/termux.properties` (или аналогичном конфиге AntiGem) включено `allow-external-apps=true`.
3. Репозиторий лежит в `~/telegramRPG`, зависимости установлены (`pnpm install`).
4. Для фонового запуска с перезагрузки разреши AntiGem работу в фоне и отключи оптимизацию батареи.

Если терминал не найден, APK честно сообщает об этом и показывает ручную команду.

## Важное ограничение

APK не содержит Node.js: если Android убьёт процесс терминала, сервер и бот остановятся вместе с ним. Для промышленного запуска лучше перенести сервер на VPS — APK продолжит работать как пульт. Встроить Node.js прямо в APK можно отдельным этапом, но текущий сервер использует встроенный `node:sqlite`, которого нет в nodejs-mobile, поэтому потребуется замена слоя БД.

## Сборка

**Основной путь — GitHub Actions**: воркфлоу `.github/workflows/apk.yml` собирает APK на пуши в `android/**` (или вручную через *workflow_dispatch*) и кладёт `TelegramRPG-control.apk` в артефакты задачи Actions. Скачать: `gh run download --name TelegramRPG-control --dir dist`.

Локально (Termux): нужны Java 17, Android build tools и `android.jar`:

```bash
pkg install -y openjdk-17 aapt2 d8 apksigner zip
mkdir -p .antigem/android
cd .antigem/android
curl -L -o platform-35.zip https://dl.google.com/android/repository/platform-35_r02.zip
unzip -q platform-35.zip
cd ../..
pnpm apk
```

Готовый файл: `dist/TelegramRPG-control.apk`.

Ключ подписи создаётся один раз в `.antigem/android/release.keystore`, пароль — в `.antigem/android/keystore.pass`. **Сохрани их**: без ключа обновление установленного APK потребует удаления приложения.

## Установка

```bash
adb install -r dist/TelegramRPG-control.apk
```

Или открой APK на телефоне и разреши установку из неизвестных источников.

При первом запуске:

1. Выдай разрешение «Поверх других приложений».
2. Разреши уведомления (Android 13+).
3. Убедись, что AntiGem запущен и сервер отвечает.
4. Нажми «Виджет» — на экране появится пузырь «⚔».

## Структура

```
android/AndroidManifest.xml
android/res/                    иконка, тема, строки
android/java/.../MainActivity   WebView админки
android/java/.../OverlayService пузырь и плавающая панель
android/java/.../BootReceiver   автозапуск после перезагрузки
scripts/build-apk.sh            сборка без Gradle
```

Ключ подписи кэшируется в CI: обновление APK идёт поверх без удаления приложения.
