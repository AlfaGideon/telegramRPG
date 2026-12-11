package ai.antigem.telegramrpg;

import android.app.Activity;
import android.app.PendingIntent;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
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
                    main.post(() -> callback.onResult(null, null, null));
                    return;
                }
                String url = apkAsset.getString("browser_download_url");
                cachedVersion = remote;
                cachedUrl = url;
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

    /** Скачивает APK и запускает системную установку поверх. */
    public static void downloadAndInstall(final Activity activity, final String url) {
        Toast.makeText(activity, "Скачиваю обновление…", Toast.LENGTH_SHORT).show();
        new Thread(() -> {
            PackageInstaller installer = activity.getPackageManager().getPackageInstaller();
            PackageInstaller.Session session = null;
            try {
                PackageInstaller.SessionParams params = new PackageInstaller.SessionParams(
                        PackageInstaller.SessionParams.MODE_FULL_INSTALL);
                params.setAppPackageName(activity.getPackageName());
                int sessionId = installer.createSession(params);
                session = installer.openSession(sessionId);

                HttpURLConnection conn = (HttpURLConnection) new URL(url).openConnection();
                conn.setConnectTimeout(15_000);
                conn.setReadTimeout(60_000);
                conn.setInstanceFollowRedirects(true);
                long total = conn.getContentLength();

                try (OutputStream out = session.openWrite("update", 0, total > 0 ? total : -1)) {
                    try (InputStream in = conn.getInputStream()) {
                        byte[] buf = new byte[64 * 1024];
                        int n;
                        while ((n = in.read(buf)) > 0) out.write(buf, 0, n);
                    }
                    session.fsync(out);
                } finally {
                    conn.disconnect();
                }

                Intent callback = new Intent(activity, UpdateReceiver.class);
                PendingIntent pending = PendingIntent.getBroadcast(
                        activity, sessionId, callback,
                        PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
                session.commit(pending.getIntentSender());
                session = null; // ownership transferred
            } catch (Exception e) {
                Log.e(TAG, "download failed", e);
                if (session != null) {
                    try {
                        session.abandon();
                    } catch (Exception ignored) {
                    }
                }
                final String message = "Не удалось скачать: " + e.getMessage();
                new Handler(Looper.getMainLooper()).post(() ->
                        Toast.makeText(activity, message, Toast.LENGTH_LONG).show());
            }
        }, "rpg-ota-download").start();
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
                    Log.e(TAG, "install failed: " + message);
                    Toast.makeText(context,
                            "Установка не удалась: " + (message == null ? "неизвестно" : message),
                            Toast.LENGTH_LONG).show();
                    break;
                }
            }
        }
    }
}
