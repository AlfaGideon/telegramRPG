package ai.antigem.telegramrpg;

import android.app.Activity;
import android.app.AlertDialog;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.PackageManager;
import android.graphics.Color;
import android.graphics.Typeface;
import android.graphics.drawable.GradientDrawable;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.provider.Settings;
import android.view.Gravity;
import android.view.View;
import android.view.ViewGroup;
import android.webkit.CookieManager;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceError;
import android.webkit.WebResourceRequest;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.LinearLayout;
import android.widget.TextView;
import android.widget.Toast;

import java.net.HttpURLConnection;
import java.net.URL;

public class MainActivity extends Activity {
    private static final String HOME = "http://127.0.0.1:3000/";
    private static final int REQ_OVERLAY = 501;
    private static final int REQ_NOTIFICATIONS = 502;

    private static final int COLOR_BG = 0xFF080A10;
    private static final int COLOR_PANEL = 0xFF0E121B;
    private static final int COLOR_GOLD = 0xFFD4A24C;
    private static final int COLOR_TEXT = 0xFFE8E4DA;
    private static final int COLOR_MUTED = 0xFF8B93A7;
    private static final int COLOR_GREEN = 0xFF5BD49B;
    private static final int COLOR_RED = 0xFFE06C6C;

    private WebView webView;
    private TextView statusView;
    private SharedPreferences prefs;
    private boolean firstCheck = true;
    private boolean autoEnsured = false;

    /** Запускает сервер на телефоне через терминал и перепроверяет админку. */
    private void startServerFromApp() {
        Toast.makeText(this, "Запускаю сервер…", Toast.LENGTH_SHORT).show();
        ServerStarter.ensure(this, (online, message) -> {
            Toast.makeText(MainActivity.this, message, Toast.LENGTH_LONG).show();
            checkServer();
        });
    }

    /** OTA: сверяет версию с релизом apk-latest и ставит обновление поверх. */
    private void checkUpdates() {
        Toast.makeText(this, "Проверяю обновления…", Toast.LENGTH_SHORT).show();
        Updater.check(this, (newVersion, apkUrl, error) -> {
            if (error != null) {
                Toast.makeText(MainActivity.this, error, Toast.LENGTH_LONG).show();
                return;
            }
            if (newVersion == null) {
                Toast.makeText(MainActivity.this,
                        "Уже актуальная версия (v" + Updater.ownVersion(this) + ")",
                        Toast.LENGTH_SHORT).show();
                return;
            }
            String lastError = prefs.getString("last_ota_error", null);
            if (lastError != null) {
                prefs.edit().remove("last_ota_error").apply();
            }
            new AlertDialog.Builder(MainActivity.this)
                    .setTitle("Доступно обновление v" + newVersion)
                    .setMessage("У тебя v" + Updater.ownVersion(this)
                            + ". Скачать и установить поверх? Игровые данные сохранятся."
                            + (lastError != null ? "\n\nПрошлый раз установка не удалась: " + lastError : ""))
                    .setPositiveButton("Обновить", (dialog, which) -> {
                        if (!Updater.canInstall(MainActivity.this)) {
                            Toast.makeText(MainActivity.this,
                                    "Разреши установку для этого приложения и нажми «Обновить» ещё раз",
                                    Toast.LENGTH_LONG).show();
                            Updater.openInstallPermission(MainActivity.this);
                            return;
                        }
                        Updater.downloadAndInstall(MainActivity.this, apkUrl);
                    })
                    .setNegativeButton("Позже", null)
                    .show();
        });
    }

    @Override
    protected void onCreate(Bundle state) {
        super.onCreate(state);
        prefs = getSharedPreferences("control", MODE_PRIVATE);
        buildUi();
        requestNotificationPermission();

        if (prefs.getBoolean("overlay", false) && Settings.canDrawOverlays(this)) {
            startOverlay();
        } else if (!prefs.getBoolean("intro", false)) {
            showIntro();
        }

        checkServer();
    }

    private void buildUi() {
        LinearLayout root = new LinearLayout(this);
        root.setOrientation(LinearLayout.VERTICAL);
        root.setBackgroundColor(COLOR_BG);

        LinearLayout header = new LinearLayout(this);
        header.setOrientation(LinearLayout.HORIZONTAL);
        header.setGravity(Gravity.CENTER_VERTICAL);
        header.setPadding(dp(14), dp(8), dp(10), dp(8));
        header.setBackgroundColor(COLOR_PANEL);

        TextView title = new TextView(this);
        title.setText("⚔ Telegram RPG");
        title.setTextColor(COLOR_GOLD);
        title.setTextSize(16);
        title.setTypeface(Typeface.DEFAULT_BOLD);
        title.setSingleLine(true);
        header.addView(title, new LinearLayout.LayoutParams(0, dp(44), 1f));

        statusView = new TextView(this);
        statusView.setText("● проверка");
        statusView.setTextColor(COLOR_MUTED);
        statusView.setTextSize(11);
        statusView.setSingleLine(true);
        statusView.setPadding(dp(8), 0, dp(8), 0);
        header.addView(statusView);

        TextView widget = makeButton("Виджет");
        widget.setOnClickListener(v -> toggleOverlay());
        widget.setOnLongClickListener(v -> {
            openOverlaySettings();
            return true;
        });
        header.addView(widget, buttonParams());

        TextView ota = makeButton("Обновить");
        ota.setOnClickListener(v -> checkUpdates());
        header.addView(ota, buttonParams());

        TextView reload = makeButton("↻");
        reload.setOnClickListener(v -> checkServer());
        header.addView(reload, buttonParams());

        root.addView(header, new LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT));

        webView = new WebView(this);
        webView.setBackgroundColor(COLOR_BG);
        configureWebView(webView);
        webView.setWebViewClient(new WebViewClient() {
            @Override
            public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                String url = request.getUrl().toString();
                if (url.startsWith("rpg://start-server")) {
                    startServerFromApp();
                    return true;
                }
                if (url.startsWith("rpg://retry")) {
                    checkServer();
                    return true;
                }
                if (url.startsWith("http://127.0.0.1:3000")) return false;
                try {
                    startActivity(new Intent(Intent.ACTION_VIEW, Uri.parse(url)));
                } catch (Exception ignored) {
                }
                return true;
            }

            @Override
            public void onPageFinished(WebView view, String url) {
                if (!url.startsWith("data:")) {
                    statusView.setText("● сервер онлайн");
                    statusView.setTextColor(COLOR_GREEN);
                }
            }

            @Override
            public void onReceivedError(WebView view, WebResourceRequest request, WebResourceError error) {
                if (request.isForMainFrame()) {
                    statusView.setText("● сервер офлайн");
                    statusView.setTextColor(COLOR_RED);
                    view.loadDataWithBaseURL(HOME, errorHtml(), "text/html", "UTF-8", null);
                }
            }
        });
        webView.setWebChromeClient(new WebChromeClient());
        root.addView(webView, new LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, 0, 1f));

        setContentView(root);
        getWindow().setStatusBarColor(COLOR_BG);
        getWindow().setNavigationBarColor(COLOR_BG);
    }

    private void configureWebView(WebView view) {
        WebSettings settings = view.getSettings();
        settings.setJavaScriptEnabled(true);
        settings.setDomStorageEnabled(true);
        settings.setDatabaseEnabled(true);
        settings.setAllowFileAccess(false);
        settings.setAllowContentAccess(false);
        settings.setSupportZoom(false);
        settings.setBuiltInZoomControls(false);
        settings.setMixedContentMode(WebSettings.MIXED_CONTENT_ALWAYS_ALLOW);
        settings.setCacheMode(WebSettings.LOAD_DEFAULT);
        settings.setUserAgentString(settings.getUserAgentString() + " TelegramRPGControl/1.0");
        CookieManager cookies = CookieManager.getInstance();
        cookies.setAcceptCookie(true);
        cookies.setAcceptThirdPartyCookies(view, true);
    }

    private TextView makeButton(String label) {
        TextView button = new TextView(this);
        button.setText(label);
        button.setTextColor(COLOR_GOLD);
        button.setTextSize(12);
        button.setTypeface(Typeface.DEFAULT_BOLD);
        button.setGravity(Gravity.CENTER);
        button.setPadding(dp(12), dp(8), dp(12), dp(8));
        button.setClickable(true);
        button.setFocusable(true);
        GradientDrawable background = new GradientDrawable();
        background.setColor(0x1AD4A24C);
        background.setCornerRadius(dp(10));
        background.setStroke(dp(1), 0x40D4A24C);
        button.setBackground(background);
        return button;
    }

    private LinearLayout.LayoutParams buttonParams() {
        LinearLayout.LayoutParams params = new LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.WRAP_CONTENT, ViewGroup.LayoutParams.WRAP_CONTENT);
        params.setMargins(dp(6), 0, 0, 0);
        return params;
    }

    private void checkServer() {
        if (statusView != null) {
            statusView.setText("● проверка");
            statusView.setTextColor(COLOR_MUTED);
        }
        new Thread(() -> {
            boolean online = false;
            HttpURLConnection connection = null;
            try {
                connection = (HttpURLConnection) new URL(HOME + "api/auth/state").openConnection();
                connection.setConnectTimeout(2500);
                connection.setReadTimeout(2500);
                connection.setRequestMethod("GET");
                int code = connection.getResponseCode();
                online = code >= 200 && code < 500;
            } catch (Exception ignored) {
                online = false;
            } finally {
                if (connection != null) connection.disconnect();
            }

            final boolean result = online;
            runOnUiThread(() -> {
                if (statusView == null || webView == null) return;
                if (result) {
                    statusView.setText("● сервер онлайн");
                    statusView.setTextColor(COLOR_GREEN);
                    String current = webView.getUrl();
                    if (current == null || current.startsWith("data:") || current.equals("about:blank")) {
                        webView.loadUrl(HOME);
                    }
                    firstCheck = false;
                } else {
                    statusView.setText("● сервер офлайн");
                    statusView.setTextColor(COLOR_RED);
                    webView.loadDataWithBaseURL(HOME, errorHtml(), "text/html", "UTF-8", null);
                    if (firstCheck) {
                        firstCheck = false;
                        Toast.makeText(
                                MainActivity.this,
                                "Сервер не отвечает. Запускаю его в терминале…",
                                Toast.LENGTH_LONG
                        ).show();
                    }
                    if (!autoEnsured) {
                        autoEnsured = true;
                        ServerStarter.ensure(MainActivity.this, (online2, message2) -> {
                            if (online2) {
                                Toast.makeText(
                                        MainActivity.this,
                                        "Сервер запущен",
                                        Toast.LENGTH_SHORT
                                ).show();
                                checkServer();
                            }
                        });
                    }
                }
            });
        }, "rpg-server-check").start();
    }

    private String errorHtml() {
        return "<!doctype html><html><head><meta name=\"viewport\" content=\"width=device-width,initial-scale=1\">"
                + "<style>"
                + "body{margin:0;background:#080a10;color:#e8e4da;font-family:sans-serif;padding:28px 22px;}"
                + "h1{font-size:22px;color:#d4a24c;margin:0 0 12px;}"
                + "p{line-height:1.55;color:#aab0c0;font-size:14px;}"
                + "code{background:#141926;color:#f0c878;padding:2px 6px;border-radius:5px;}"
                + ".box{margin-top:18px;border:1px solid #2a3042;border-radius:14px;padding:16px;background:#0e121b;}"
                + "a{display:inline-block;margin-top:18px;padding:12px 18px;border-radius:10px;"
                + "background:#d4a24c;color:#0b0d14;text-decoration:none;font-weight:bold;}"
                + ".muted{color:#697086;font-size:12px;margin-top:22px;}"
                + "</style></head><body>"
                + "<h1>Сервер не отвечает</h1>"
                + "<p>Нажми кнопку ниже — APK запустит сервер на телефоне через терминал. "
                + "Или открой терминал AntiGem сам:</p>"
                + "<div class=\"box\"><code>cd telegramRPG &amp;&amp; pnpm serve</code></div>"
                + "<a href=\"rpg://start-server\">▶ Запустить сервер</a> "
                + "<a href=\"rpg://retry\">Проверить снова</a>"
                + "<p class=\"muted\">Сервер поднимает и бота. Виджет открывает админку "
                + "по адресу 127.0.0.1:3000.</p>"
                + "</body></html>";
    }

    private void showIntro() {
        new AlertDialog.Builder(this)
                .setTitle("Плавающий виджет")
                .setMessage("Виджет открывает панель бота поверх других приложений и держит управление под рукой.\n\n"
                        + "Нужно разрешение «Поверх других приложений».\n\n"
                        + "Сам сервер и бот должны быть запущены в AntiGem командой pnpm serve.")
                .setPositiveButton("Включить", (dialog, which) -> {
                    prefs.edit().putBoolean("intro", true).apply();
                    toggleOverlay();
                })
                .setNegativeButton("Позже", (dialog, which) ->
                        prefs.edit().putBoolean("intro", true).apply())
                .show();
    }

    private void toggleOverlay() {
        if (!Settings.canDrawOverlays(this)) {
            openOverlaySettings();
            return;
        }
        if (OverlayService.isRunning()) {
            Intent stop = new Intent(this, OverlayService.class);
            stop.setAction(OverlayService.ACTION_STOP);
            startService(stop);
            prefs.edit().putBoolean("overlay", false).apply();
            Toast.makeText(this, "Виджет скрыт", Toast.LENGTH_SHORT).show();
        } else {
            startOverlay();
            Toast.makeText(this, "Виджет включён", Toast.LENGTH_SHORT).show();
        }
    }

    private void startOverlay() {
        Intent intent = new Intent(this, OverlayService.class);
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            startForegroundService(intent);
        } else {
            startService(intent);
        }
        prefs.edit().putBoolean("overlay", true).apply();
    }

    private void openOverlaySettings() {
        try {
            Intent intent = new Intent(
                    Settings.ACTION_MANAGE_OVERLAY_PERMISSION,
                    Uri.parse("package:" + getPackageName())
            );
            startActivityForResult(intent, REQ_OVERLAY);
        } catch (Exception error) {
            Toast.makeText(this, "Не удалось открыть настройки разрешений", Toast.LENGTH_LONG).show();
        }
    }

    private void requestNotificationPermission() {
        if (Build.VERSION.SDK_INT >= 33
                && checkSelfPermission("android.permission.POST_NOTIFICATIONS")
                != PackageManager.PERMISSION_GRANTED) {
            requestPermissions(new String[]{"android.permission.POST_NOTIFICATIONS"}, REQ_NOTIFICATIONS);
        }
    }

    @Override
    protected void onActivityResult(int requestCode, int resultCode, Intent data) {
        super.onActivityResult(requestCode, resultCode, data);
        if (requestCode == REQ_OVERLAY) {
            if (Settings.canDrawOverlays(this)) {
                startOverlay();
                Toast.makeText(this, "Виджет включён", Toast.LENGTH_SHORT).show();
            } else {
                Toast.makeText(this, "Без разрешения виджет работать не сможет", Toast.LENGTH_LONG).show();
            }
        }
    }

    @Override
    protected void onResume() {
        super.onResume();
        if (prefs.getBoolean("overlay", false)
                && Settings.canDrawOverlays(this)
                && !OverlayService.isRunning()) {
            startOverlay();
        }
    }

    @Override
    public void onBackPressed() {
        if (webView != null && webView.canGoBack()) {
            webView.goBack();
            return;
        }
        super.onBackPressed();
    }

    @Override
    protected void onDestroy() {
        if (webView != null) {
            webView.destroy();
            webView = null;
        }
        super.onDestroy();
    }

    private int dp(int value) {
        return Math.round(value * getResources().getDisplayMetrics().density);
    }
}
