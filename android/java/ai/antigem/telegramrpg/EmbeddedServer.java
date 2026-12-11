package ai.antigem.telegramrpg;

import android.content.Context;
import android.util.Log;

import java.io.BufferedReader;
import java.io.File;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.InputStreamReader;
import java.io.OutputStream;
import java.nio.charset.StandardCharsets;
import java.util.Map;
import java.util.zip.ZipEntry;
import java.util.zip.ZipInputStream;

/**
 * Встроенный режим: сервер работает ВНУТРИ APK без Termux/AntiGem.
 *
 * - payload (server-payload.zip из assets) распаковывается в files/server:
 *   бандл сервера, статика админки, картинки сцен;
 * - рантайм bun (android arm64) лежит в APK как native-библиотека
 *   lib/arm64-v8a/libbun.so и исполняется из nativeLibraryDir
 *   (Android 10+ запрещает exec() из writable-папок приложения);
 * - ProcessBuilder поднимает bun с бандлом, watchdog перезапускает упавший процесс.
 */
public final class EmbeddedServer {
    private static final String TAG = "EmbeddedServer";
    private static final String ASSET = "server-payload.zip";
    private static final String ENTRY_VERSION = "payload.version";
    private static final String SERVER_DIR = "server";
    private static final int MAX_RESTARTS = 20;

    private static Process process;
    private static Thread watchdog;
    private static int restarts;

    private EmbeddedServer() {
    }

    public static File serverDir(Context context) {
        return new File(context.getFilesDir(), SERVER_DIR);
    }

    /** Есть ли payload в этой сборке APK (старые APK без встроенного режима — false). */
    public static boolean isPayloadPresent(Context context) {
        try (InputStream in = context.getAssets().open(ASSET)) {
            return in != null;
        } catch (IOException e) {
            return false;
        }
    }

    /** Рантайм bun: приоритет — из распакованных native-библиотек. */
    private static File findBun(Context context) {
        File fromLibs = new File(context.getApplicationInfo().nativeLibraryDir, "libbun.so");
        if (fromLibs.exists()) {
            return fromLibs;
        }
        // Запасной путь: бинарник внутри payload (работает не на всех версиях Android).
        File fromPayload = new File(serverDir(context), "bin/bun");
        return fromPayload.exists() ? fromPayload : null;
    }

    public static boolean isReady(Context context) {
        return isPayloadPresent(context) && findBun(context) != null;
    }

    /** Распаковка payload при первой установке и при обновлении версии в новом APK. */
    public static synchronized void ensureExtracted(Context context) throws IOException {
        String assetVersion = readAssetVersion(context);
        File dir = serverDir(context);
        File marker = new File(dir, ENTRY_VERSION);
        String extracted = marker.exists() ? readSmallFile(marker) : "";
        File bundle = new File(dir, "apps/api/src/server.bundle.js");
        if (assetVersion != null && assetVersion.equals(extracted) && bundle.exists()) {
            return;
        }

        deleteRecursively(dir);
        if (!dir.mkdirs() && !dir.isDirectory()) {
            throw new IOException("Не удалось создать " + dir);
        }

        try (InputStream raw = context.getAssets().open(ASSET);
             ZipInputStream zip = new ZipInputStream(raw)) {
            byte[] buffer = new byte[64 * 1024];
            ZipEntry entry;
            String root = dir.getCanonicalPath() + File.separator;
            while ((entry = zip.getNextEntry()) != null) {
                File out = new File(dir, entry.getName());
                if (!out.getCanonicalPath().startsWith(root)) {
                    throw new IOException("Небезопасный путь в payload: " + entry.getName());
                }
                if (entry.isDirectory()) {
                    //noinspection ResultOfMethodCallIgnored
                    out.mkdirs();
                    continue;
                }
                File parent = out.getParentFile();
                if (parent != null) {
                    //noinspection ResultOfMethodCallIgnored
                    parent.mkdirs();
                }
                try (OutputStream fos = new FileOutputStream(out)) {
                    int n;
                    while ((n = zip.read(buffer)) > 0) {
                        fos.write(buffer, 0, n);
                    }
                }
            }
        }

        writeSmallFile(marker, assetVersion == null ? "unknown" : assetVersion);
        Log.i(TAG, "Payload распакован: " + dir + " (версия " + assetVersion + ")");
    }

    /** Первая запись архива — payload.version (чтение без полной распаковки). */
    private static String readAssetVersion(Context context) {
        try (InputStream raw = context.getAssets().open(ASSET);
             ZipInputStream zip = new ZipInputStream(raw)) {
            ZipEntry entry;
            while ((entry = zip.getNextEntry()) != null) {
                if (ENTRY_VERSION.equals(entry.getName())) {
                    return readStreamToString(zip);
                }
            }
        } catch (IOException e) {
            Log.w(TAG, "Не удалось прочитать версию payload", e);
        }
        return null;
    }

    public static synchronized boolean isRunning() {
        return process != null && process.isAlive();
    }

    /** Запускает встроенный сервер (идемпотентно). false — если запустить не удалось. */
    public static synchronized boolean start(Context context) {
        if (isRunning()) {
            return true;
        }
        if (!isReady(context)) {
            return false;
        }
        try {
            ensureExtracted(context);

            File dir = serverDir(context);
            File bun = findBun(context);
            if (bun == null) {
                return false;
            }
            File data = new File(dir, "data");
            //noinspection ResultOfMethodCallIgnored
            data.mkdirs();

            ProcessBuilder builder = new ProcessBuilder(new String[]{
                    bun.getAbsolutePath(),
                    "apps/api/src/server.bundle.js",
            });
            builder.directory(dir);
            builder.redirectErrorStream(true);
            builder.redirectOutput(ProcessBuilder.Redirect.appendTo(new File(data, "server.log")));

            Map<String, String> env = builder.environment();
            env.put("PORT", "3000");
            env.put("HOST", "127.0.0.1");
            env.put("DATA_DIR", data.getAbsolutePath());
            env.put("NODE_NO_WARNINGS", "1");

            process = builder.start();
            restarts = 0;
            Log.i(TAG, "Встроенный сервер запущен (pid " + getPid(process) + ")");
            startWatchdog(context);
            return true;
        } catch (Exception e) {
            Log.e(TAG, "Не удалось запустить встроенный сервер", e);
            return false;
        }
    }

    private static String getPid(Process p) {
        try {
            return String.valueOf(p.pid());
        } catch (Throwable t) {
            return "?";
        }
    }

    private static void startWatchdog(final Context context) {
        if (watchdog != null && watchdog.isAlive()) {
            return;
        }
        watchdog = new Thread(() -> {
            while (true) {
                Process current;
                synchronized (EmbeddedServer.class) {
                    current = process;
                }
                if (current == null) {
                    return;
                }
                try {
                    current.waitFor();
                } catch (InterruptedException e) {
                    return;
                }
                synchronized (EmbeddedServer.class) {
                    if (process != current) {
                        return; // остановлено вручную
                    }
                    process = null;
                    if (restarts >= MAX_RESTARTS) {
                        Log.e(TAG, "Сервер падает повторно — авто-перезапуск остановлен");
                        return;
                    }
                    restarts++;
                }
                long delay = Math.min(3000L * restarts, 30000L);
                try {
                    Thread.sleep(delay);
                } catch (InterruptedException e) {
                    return;
                }
                synchronized (EmbeddedServer.class) {
                    if (process == null) {
                        Log.w(TAG, "Перезапуск встроенного сервера #" + restarts);
                        start(context);
                    }
                }
            }
        }, "rpg-embedded-watchdog");
        watchdog.setDaemon(true);
        watchdog.start();
    }

    public static synchronized void stop() {
        if (process != null) {
            process.destroy();
            try {
                Thread.sleep(1500);
            } catch (InterruptedException ignored) {
            }
            if (process.isAlive()) {
                process.destroyForcibly();
            }
            process = null;
            Log.i(TAG, "Встроенный сервер остановлен");
        }
    }

    // --- файловые помощники ---

    private static String readStreamToString(InputStream in) throws IOException {
        StringBuilder sb = new StringBuilder();
        BufferedReader reader = new BufferedReader(new InputStreamReader(in, StandardCharsets.UTF_8));
        String line;
        while ((line = reader.readLine()) != null) {
            sb.append(line);
        }
        return sb.toString().trim();
    }

    private static String readSmallFile(File file) throws IOException {
        try (InputStream in = new java.io.FileInputStream(file)) {
            return readStreamToString(in);
        }
    }

    private static void writeSmallFile(File file, String content) throws IOException {
        try (OutputStream fos = new FileOutputStream(file)) {
            fos.write(content.getBytes(StandardCharsets.UTF_8));
        }
    }

    private static void deleteRecursively(File file) {
        if (file.isDirectory()) {
            File[] children = file.listFiles();
            if (children != null) {
                for (File child : children) {
                    deleteRecursively(child);
                }
            }
        }
        //noinspection ResultOfMethodCallIgnored
        file.delete();
    }
}
