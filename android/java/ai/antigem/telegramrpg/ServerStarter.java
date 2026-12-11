package ai.antigem.telegramrpg;

import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.content.pm.ResolveInfo;
import android.os.Handler;
import android.os.Looper;

import java.net.HttpURLConnection;
import java.net.URL;
import java.util.List;

/**
 * Пингует локальный сервер админки (127.0.0.1:3000) и, если его нет,
 * запускает его в терминале (Termux/AntiGem) через экшен com.termux.RUN_COMMAND.
 * Сервер сам поднимет бота при старте (isAutostart + токен).
 */
public final class ServerStarter {
    public static final String HOME_URL = "http://127.0.0.1:3000/";
    public static final String RUN_COMMAND_ACTION = "com.termux.RUN_COMMAND";

    /** Репозиторий на телефоне (каталог в домашней папке терминала). */
    private static final String SERVER_COMMAND = "cd ~/telegramRPG && pnpm serve";

    private static final int WAIT_ATTEMPTS = 12;
    private static final long WAIT_DELAY_MS = 2000;

    public interface Callback {
        void onResult(boolean online, String message);
    }

    private ServerStarter() {
    }

    /** Асинхронный пинг; результат приходит в главный поток. */
    public static void ping(final int timeoutMs, final Callback callback) {
        new Thread(() -> {
            boolean online = false;
            HttpURLConnection connection = null;
            try {
                connection = (HttpURLConnection)
                        new URL(HOME_URL + "api/auth/state").openConnection();
                connection.setConnectTimeout(timeoutMs);
                connection.setReadTimeout(timeoutMs);
                connection.setRequestMethod("GET");
                int code = connection.getResponseCode();
                online = code >= 200 && code < 500;
            } catch (Exception ignored) {
                online = false;
            } finally {
                if (connection != null) {
                    connection.disconnect();
                }
            }
            final boolean result = online;
            post(callback, result, result ? "Сервер уже запущен" : "Сервер не отвечает");
        }, "rpg-ping").start();
    }

    /**
     * Если сервер оффлайн — отправляет команду запуска в терминал и ждёт,
     * пока сервер ответит (до ~25 секунд).
     */
    public static void ensure(final Context context, final Callback callback) {
        ping(2000, (online, message) -> {
            if (online) {
                callback.onResult(true, message);
                return;
            }
            // Встроенный режим (APK без Termux): bun + бандл внутри приложения.
            if (EmbeddedServer.isReady(context)) {
                if (EmbeddedServer.start(context)) {
                    waitOnline(context, 0, callback);
                } else {
                    callback.onResult(false,
                            "Не удалось запустить встроенный сервер. Смотри data/server/server.log.");
                }
                return;
            }
            ComponentName target = findRunCommand(context);
            if (target == null) {
                callback.onResult(false,
                        "Терминал с RUN_COMMAND не найден. Установи Termux/AntiGem.");
                return;
            }
            if (!sendRunCommand(context, target)) {
                callback.onResult(false,
                        "Не удалось отправить команду терминалу. Проверь allow-external-apps.");
                return;
            }
            waitOnline(context, 0, callback);
        });
    }

    private static void waitOnline(final Context context, final int attempt,
                                   final Callback callback) {
        ping(2000, (online, message) -> {
            if (online) {
                callback.onResult(true, "Сервер запущен");
            } else if (attempt + 1 >= WAIT_ATTEMPTS) {
                callback.onResult(false, "Сервер не поднялся — открой терминал и проверь лог.");
            } else {
                new Handler(Looper.getMainLooper()).postDelayed(
                        () -> waitOnline(context, attempt + 1, callback), WAIT_DELAY_MS);
            }
        });
    }

    /** Ищет приложение, экспортирующее сервис com.termux.RUN_COMMAND. */
    private static ComponentName findRunCommand(Context context) {
        try {
            Intent probe = new Intent(RUN_COMMAND_ACTION);
            List<ResolveInfo> found = context.getPackageManager()
                    .queryIntentServices(probe, 0);
            if (found == null || found.isEmpty()) {
                return null;
            }
            ResolveInfo info = found.get(0);
            return new ComponentName(info.serviceInfo.packageName, info.serviceInfo.name);
        } catch (Exception ignored) {
            return null;
        }
    }

    private static boolean sendRunCommand(Context context, ComponentName target) {
        try {
            String pkg = target.getPackageName();
            Intent intent = new Intent(RUN_COMMAND_ACTION);
            intent.setComponent(target);
            intent.putExtra("com.termux.RUN_COMMAND_PATH",
                    "/data/data/" + pkg + "/files/usr/bin/bash");
            intent.putExtra("com.termux.RUN_COMMAND_ARGUMENTS",
                    new String[]{"-lc", SERVER_COMMAND});
            intent.putExtra("com.termux.RUN_COMMAND_WORKDIR",
                    "/data/data/" + pkg + "/files/home");
            intent.putExtra("com.termux.RUN_COMMAND_BACKGROUND", true);
            context.startService(intent);
            return true;
        } catch (Exception ignored) {
            return false;
        }
    }

    private static void post(final Callback callback, final boolean online,
                             final String message) {
        new Handler(Looper.getMainLooper()).post(
                () -> callback.onResult(online, message));
    }
}
