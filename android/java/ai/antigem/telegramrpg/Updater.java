package ai.antigem.telegramrpg;

import android.app.Activity;
import android.app.PendingIntent;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import java.io.File;
import android.content.pm.PackageInfo;
import android.content.pm.PackageInstaller;
import android.content.pm.PackageManager;
import android.os.Build;
import android.os.Handler;
import android.os.Looper;
import android.util.Log;
import android.widget.Toast;

import org.json.JSONObject;

import java.io.InputStream;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.util.List;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * OTA-обновление APK «по воздуху».
 *
 * Проверяет релиз apk-latest на GitHub: asset version.txt (versionCode)
 * и asset TelegramRPG-control.apk. Если версия новее — скачивает и
 * передаёт в PackageInstaller (системный диалог «Установить?»).
 * Подпись постоянная (keystore в CI), поэтому установка идёт поверх.
 */
public final class Updater {
    private static final String TAG = "Updater";
    private static final String RELEASE_API =
            "https://api.github.com/repos/AlfaGideon/telegramRPG/releases/tags/apk-latest";
    private static final String APK_NAME = "TelegramRPG-control.apk";
    private static final String VERSION_NAME = "version.txt";

    /** Результат проверки: newVersion == null — обновления нет. */
    public interface CheckCallback {
        void onResult(Integer newVersion, String apkUrl, String error);
    }

    private static volatile Integer cachedVersion;
    private static volatile String cachedUrl;
    private static volatile long cachedSize;

    private Updater() {
    }

    public static int ownVersion(Context context) {
        try {
            PackageInfo info = context.getPackageManager()
                    .getPackageInfo(context.getPackageName(), 0);
            if (Build.VERSION.SDK_INT >= 28) {
                return (int) info.getLongVersionCode();
            }
            //noinspection deprecation
            return info.versionCode;
        } catch (Exception e) {
            return 0;
        }
    }

    /** Проверка обновления; callback приходит в главный поток. */
    public static void check(final Context context, final CheckCallback callback) {
        final Handler main = new Handler(Looper.getMainLooper());
        new Thread(() -> {
            try {
                HttpURLConnection conn = (HttpURLConnection)
                        new URL(RELEASE_API).openConnection();
                conn.setConnectTimeout(10_000);
                conn.setReadTimeout(10_000);
                conn.setRequestProperty("Accept", "application/vnd.github+json");
                StringBuilder body = new StringBuilder();
                try (InputStream in = conn.getInputStream()) {
                    byte[] buf = new byte[8192];
                    int n;
                    while ((n = in.read(buf)) > 0) body.append(new String(buf, 0, n, StandardCharsets.UTF_8));
                } finally {
                    conn.disconnect();
                }

                JSONObject release = new JSONObject(body.toString());
                JSONObject apkAsset = null;
                String versionUrl = null;
                List<JSONObject> assets = new java.util.ArrayList<>();
                org.json.JSONArray arr = release.getJSONArray("assets");
                for (int i = 0; i < arr.length(); i++) assets.add(arr.getJSONObject(i));
                for (JSONObject asset : assets) {
                    String name = asset.getString("name");
                    if (APK_NAME.equals(name)) apkAsset = asset;
                    if (VERSION_NAME.equals(name)) versionUrl = asset.getString("browser_download_url");
                }
                if (apkAsset == null || versionUrl == null) {
                    fail(main, callback, "В релизе нет файлов обновления");
                    return;
                }

                int remote = fetchVersionCode(versionUrl);
                int own = ownVersion(context);
                if (remote <= own) {
                    cachedVersion = null;
                    cachedUrl = null;
                    cachedSize = 0;
                    main.post(() -> callback.onResult(null, null, null));
                    return;
                }
                String url = apkAsset.getString("browser_download_url");
                cachedVersion = remote;
                cachedUrl = url;
                cachedSize = apkAsset.optLong("size", 0);
                main.post(() -> callback.onResult(remote, url, null));
            } catch (Exception e) {
                Log.w(TAG, "check failed", e);
                fail(main, callback, "Не удалось проверить обновления: " + e.getMessage());
            }
        }, "rpg-ota-check").start();
    }

    private static void fail(Handler main, CheckCallback callback, String message) {
        main.post(() -> callback.onResult(null, null, message));
    }

    private static int fetchVersionCode(String url) throws Exception {
        HttpURLConnection conn = (HttpURLConnection) new URL(url).openConnection();
        conn.setConnectTimeout(10_000);
        conn.setReadTimeout(10_000);
        try (InputStream in = conn.getInputStream()) {
            byte[] buf = new byte[4096];
            int len = in.read(buf);
            String text = new String(buf, 0, Math.max(len, 0), StandardCharsets.UTF_8);
            Matcher m = Pattern.compile("versionCode\\s*=\\s*(\\d+)").matcher(text);
            if (m.find()) return Integer.parseInt(m.group(1));
            throw new IllegalArgumentException("version.txt без versionCode");
        } finally {
            conn.disconnect();
        }
    }

    /**
     * Скачивает APK в файл, проверяет размер и только потом передаёт
     * в PackageInstaller. Обрыв связи раньше молча отдавал битый файл
     * в установщик — система отвечала «Не удалось установить: неизвестно».
     */
    public static void downloadAndInstall(final Activity activity, final String url) {
        Toast.makeText(activity, "Скачиваю обновление…", Toast.LENGTH_SHORT).show();
        new Thread(() -> {
            PackageInstaller installer = activity.getPackageManager().getPackageInstaller();
            PackageInstaller.Session session = null;
            final File apk = new File(activity.getCacheDir(), "update.apk");
            try {
                long expected = cachedSize;
                long free = activity.getCacheDir().getUsableSpace();
                if (expected > 0 && free < expected * 3) {
                    throw new IllegalStateException(
                            "мало места: освободи ~" + (expected * 3 / 1024 / 1024) + " МБ");
                }

                long written = downloadToFile(url, apk);
                if (expected > 0 && written != expected) {
                    throw new IllegalStateException(
                            "скачано " + written + " из " + expected + " байт (обрыв сети)");
                }
                if (!looksLikeApk(apk)) {
                    throw new IllegalStateException("файл повреждён — это не APK");
                }

                PackageInstaller.SessionParams params = new PackageInstaller.SessionParams(
                        PackageInstaller.SessionParams.MODE_FULL_INSTALL);
                params.setAppPackageName(activity.getPackageName());
                int sessionId = installer.createSession(params);
                session = installer.openSession(sessionId);

                try (OutputStream out = session.openWrite("update", 0, apk.length())) {
                    try (InputStream in = new java.io.FileInputStream(apk)) {
                        byte[] buf = new byte[64 * 1024];
                        int n;
                        while ((n = in.read(buf)) > 0) out.write(buf, 0, n);
                    }
                    session.fsync(out);
                }

                Intent callback = new Intent(activity, UpdateReceiver.class);
                PendingIntent pending = PendingIntent.getBroadcast(
                        activity, sessionId, callback,
                        PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
                session.commit(pending.getIntentSender());
                session = null; // ownership transferred
                //noinspection ResultOfMethodCallIgnored
                apk.delete();
            } catch (Exception e) {
                Log.e(TAG, "download failed", e);
                if (session != null) {
                    try {
                        session.abandon();
                    } catch (Exception ignored) {
                    }
                }
                //noinspection ResultOfMethodCallIgnored
                apk.delete();
                final String message = "Не удалось обновить: " + e.getMessage()
                        + ". Нажми «Обновить» ещё раз.";
                new Handler(Looper.getMainLooper()).post(() ->
                        Toast.makeText(activity, message, Toast.LENGTH_LONG).show());
            }
        }, "rpg-ota-download").start();
    }

    /** Скачивание в файл; возвращает число записанных байт. */
    private static long downloadToFile(String url, File out) throws Exception {
        HttpURLConnection conn = (HttpURLConnection) new URL(url).openConnection();
        conn.setConnectTimeout(15_000);
        conn.setReadTimeout(120_000);
        conn.setInstanceFollowRedirects(true);
        long written = 0;
        try (InputStream in = conn.getInputStream();
             OutputStream os = new java.io.FileOutputStream(out)) {
            byte[] buf = new byte[64 * 1024];
            int n;
            while ((n = in.read(buf)) > 0) {
                os.write(buf, 0, n);
                written += n;
            }
            os.flush();
        } finally {
            conn.disconnect();
        }
        return written;
    }

    /** APK — zip: первые байты «PK». */
    private static boolean looksLikeApk(File file) {
        try (java.io.FileInputStream in = new java.io.FileInputStream(file)) {
            int a = in.read();
            int b = in.read();
            return a == 'P' && b == 'K';
        } catch (Exception e) {
            return false;
        }
    }

    /** Разрешение «установка из неизвестных источников» для этого приложения. */
    public static void openInstallPermission(Activity activity) {
        if (Build.VERSION.SDK_INT >= 26) {
            Intent intent = new Intent(
                    android.provider.Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES,
                    android.net.Uri.parse("package:" + activity.getPackageName()));
            activity.startActivity(intent);
        }
    }

    public static boolean canInstall(Context context) {
        if (Build.VERSION.SDK_INT >= 26) {
            return context.getPackageManager().canRequestPackageInstalls();
        }
        return true;
    }

    /** Приём результата установки от системного пакетного менеджера. */
    public static class UpdateReceiver extends BroadcastReceiver {
        @Override
        public void onReceive(Context context, Intent intent) {
            int status = intent.getIntExtra(PackageInstaller.EXTRA_STATUS,
                    PackageInstaller.STATUS_FAILURE);
            switch (status) {
                case PackageInstaller.STATUS_PENDING_USER_ACTION: {
                    Intent confirm = intent.getParcelableExtra(Intent.EXTRA_INTENT);
                    if (confirm != null) {
                        confirm.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                        context.startActivity(confirm);
                    }
                    break;
                }
                case PackageInstaller.STATUS_SUCCESS:
                    Toast.makeText(context,
                            "Обновление установлено. Открой приложение заново.",
                            Toast.LENGTH_LONG).show();
                    break;
                default: {
                    String message = intent.getStringExtra(PackageInstaller.EXTRA_STATUS_MESSAGE);
                    Log.e(TAG, "install failed: status=" + status + " msg=" + message);
                    String pretty = message != null
                            ? message
                            : "система не приняла файл — нажми «Обновить» ещё раз";
                    Toast.makeText(context,
                            "Установка не удалась: " + pretty,
                            Toast.LENGTH_LONG).show();
                    break;
                }
            }
        }
    }
}
