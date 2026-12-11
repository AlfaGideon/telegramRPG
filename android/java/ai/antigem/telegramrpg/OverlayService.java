package ai.antigem.telegramrpg;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.Service;
import android.content.Intent;
import android.content.SharedPreferences;
import android.graphics.Color;
import android.graphics.PixelFormat;
import android.graphics.Typeface;
import android.graphics.drawable.GradientDrawable;
import android.os.Build;
import android.os.IBinder;
import android.os.PowerManager;
import android.provider.Settings;
import android.view.Gravity;
import android.view.MotionEvent;
import android.view.View;
import android.view.ViewGroup;
import android.view.WindowManager;
import android.webkit.CookieManager;
import android.webkit.WebResourceError;
import android.webkit.WebResourceRequest;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.LinearLayout;
import android.widget.TextView;
import android.widget.Toast;

public class OverlayService extends Service {
    public static final String ACTION_STOP = "ai.antigem.telegramrpg.STOP";
    private static final String CHANNEL = "rpg_widget";
    private static final int NOTIFICATION_ID = 41;
    private static final String PANEL_URL = "http://127.0.0.1:3000/bot";

    private static volatile boolean running = false;

    private WindowManager windowManager;
    private View bubble;
    private View panel;
    private WebView panelWeb;
    private WindowManager.LayoutParams bubbleParams;
    private WindowManager.LayoutParams panelParams;
    private PowerManager.WakeLock wakeLock;
    private boolean panelOpen = false;

    public static boolean isRunning() {
        return running;
    }

    @Override
    public void onCreate() {
        super.onCreate();
        running = true;
        windowManager = (WindowManager) getSystemService(WINDOW_SERVICE);
        createChannel();
        startForeground(NOTIFICATION_ID, buildNotification());

        PowerManager power = (PowerManager) getSystemService(POWER_SERVICE);
        wakeLock = power.newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "TelegramRPG::Widget");
        wakeLock.setReferenceCounted(false);
        wakeLock.acquire();

        addBubble();
    }

    @Override
    public int onStartCommand(Intent intent, int flags, int startId) {
        if (intent != null && ACTION_STOP.equals(intent.getAction())) {
            SharedPreferences prefs = getSharedPreferences("control", MODE_PRIVATE);
            prefs.edit().putBoolean("overlay", false).apply();
            stopSelf();
            return START_NOT_STICKY;
        }
        if (!Settings.canDrawOverlays(this)) {
            stopSelf();
            return START_NOT_STICKY;
        }
        if (bubble == null) addBubble();
        return START_STICKY;
    }

    private void createChannel() {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return;
        NotificationChannel channel = new NotificationChannel(
                CHANNEL,
                "Плавающая панель",
                NotificationManager.IMPORTANCE_LOW
        );
        channel.setDescription("Виджет управления Telegram-ботом");
        channel.setShowBadge(false);
        NotificationManager manager = getSystemService(NotificationManager.class);
        manager.createNotificationChannel(channel);
    }

    private Notification buildNotification() {
        int immutable = Build.VERSION.SDK_INT >= 23 ? PendingIntent.FLAG_IMMUTABLE : 0;
        Intent open = new Intent(this, MainActivity.class);
        open.setFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_SINGLE_TOP);
        PendingIntent openIntent = PendingIntent.getActivity(
                this, 0, open, PendingIntent.FLAG_UPDATE_CURRENT | immutable);

        Intent stop = new Intent(this, OverlayService.class).setAction(ACTION_STOP);
        PendingIntent stopIntent = PendingIntent.getService(
                this, 1, stop, PendingIntent.FLAG_UPDATE_CURRENT | immutable);

        Notification.Builder builder = Build.VERSION.SDK_INT >= Build.VERSION_CODES.O
                ? new Notification.Builder(this, CHANNEL)
                : new Notification.Builder(this);

        return builder
                .setSmallIcon(android.R.drawable.ic_menu_compass)
                .setContentTitle("Telegram RPG")
                .setContentText("Плавающая панель активна")
                .setOngoing(true)
                .setCategory(Notification.CATEGORY_SERVICE)
                .setPriority(Notification.PRIORITY_LOW)
                .setContentIntent(openIntent)
                .addAction(android.R.drawable.ic_menu_close_clear_cancel, "Скрыть", stopIntent)
                .build();
    }

    private void addBubble() {
        if (windowManager == null || bubble != null) return;
        if (!Settings.canDrawOverlays(this)) return;

        TextView view = new TextView(this);
        view.setText("⚔");
        view.setTextSize(25);
        view.setTextColor(0xFF0B0D14);
        view.setGravity(Gravity.CENTER);
        view.setTypeface(Typeface.DEFAULT_BOLD);
        GradientDrawable background = new GradientDrawable(
                GradientDrawable.Orientation.TL_BR,
                new int[]{0xFFF0C878, 0xFFB47A2B}
        );
        background.setShape(GradientDrawable.OVAL);
        background.setStroke(dp(1), 0x55FFFFFF);
        view.setBackground(background);
        view.setElevation(dp(10));

        bubbleParams = new WindowManager.LayoutParams(
                dp(58),
                dp(58),
                overlayType(),
                WindowManager.LayoutParams.FLAG_NOT_FOCUSABLE
                        | WindowManager.LayoutParams.FLAG_LAYOUT_NO_LIMITS,
                PixelFormat.TRANSLUCENT
        );
        bubbleParams.gravity = Gravity.TOP | Gravity.START;
        bubbleParams.x = dp(12);
        bubbleParams.y = dp(180);

        view.setOnTouchListener(new View.OnTouchListener() {
            private float startX;
            private float startY;
            private int originX;
            private int originY;
            private boolean moved;

            @Override
            public boolean onTouch(View touched, MotionEvent event) {
                switch (event.getActionMasked()) {
                    case MotionEvent.ACTION_DOWN:
                        startX = event.getRawX();
                        startY = event.getRawY();
                        originX = bubbleParams.x;
                        originY = bubbleParams.y;
                        moved = false;
                        return true;
                    case MotionEvent.ACTION_MOVE: {
                        int dx = Math.round(event.getRawX() - startX);
                        int dy = Math.round(event.getRawY() - startY);
                        if (Math.abs(dx) > dp(5) || Math.abs(dy) > dp(5)) moved = true;
                        bubbleParams.x = clampX(originX + dx, dp(58));
                        bubbleParams.y = clampY(originY + dy, dp(58));
                        windowManager.updateViewLayout(bubble, bubbleParams);
                        return true;
                    }
                    case MotionEvent.ACTION_UP:
                        if (!moved) togglePanel();
                        return true;
                    default:
                        return false;
                }
            }
        });

        bubble = view;
        windowManager.addView(bubble, bubbleParams);
    }

    private void togglePanel() {
        if (panelOpen) {
            closePanel();
        } else {
            openPanel();
        }
    }

    private void openPanel() {
        if (panelOpen || windowManager == null) return;
        if (!Settings.canDrawOverlays(this)) {
            stopSelf();
            return;
        }

        int screenWidth = getResources().getDisplayMetrics().widthPixels;
        int screenHeight = getResources().getDisplayMetrics().heightPixels;
        int panelWidth = Math.min(screenWidth - dp(24), dp(390));
        int panelHeight = Math.min(screenHeight - dp(120), dp(590));

        LinearLayout container = new LinearLayout(this);
        container.setOrientation(LinearLayout.VERTICAL);
        container.setBackground(panelBackground());
        container.setElevation(dp(14));

        LinearLayout header = new LinearLayout(this);
        header.setOrientation(LinearLayout.HORIZONTAL);
        header.setGravity(Gravity.CENTER_VERTICAL);
        header.setPadding(dp(12), dp(8), dp(6), dp(8));

        TextView title = new TextView(this);
        title.setText("⠿ Telegram RPG");
        title.setTextColor(0xFFD4A24C);
        title.setTextSize(13);
        title.setTypeface(Typeface.DEFAULT_BOLD);
        title.setSingleLine(true);
        header.addView(title, new LinearLayout.LayoutParams(0, dp(36), 1f));

        TextView expand = panelButton("↗");
        expand.setOnClickListener(v -> {
            Intent open = new Intent(this, MainActivity.class);
            open.setFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_SINGLE_TOP);
            startActivity(open);
            closePanel();
        });
        header.addView(expand);

        TextView close = panelButton("✕");
        close.setOnClickListener(v -> closePanel());
        header.addView(close);

        container.addView(header, new LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT));

        panelWeb = new WebView(this);
        panelWeb.setBackgroundColor(0xFF0E121B);
        configureWebView(panelWeb);
        panelWeb.setWebViewClient(new WebViewClient() {
            @Override
            public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                String url = request.getUrl().toString();
                if (url.startsWith("rpg://start-server")) {
                    Toast.makeText(OverlayService.this, "Запускаю сервер…", Toast.LENGTH_SHORT).show();
                    ServerStarter.ensure(OverlayService.this, (online, message) -> {
                        Toast.makeText(OverlayService.this, message, Toast.LENGTH_LONG).show();
                        if (panelWeb != null) {
                            panelWeb.loadUrl(PANEL_URL);
                        }
                    });
                    return true;
                }
                if (url.startsWith("rpg://retry")) {
                    view.loadUrl(PANEL_URL);
                    return true;
                }
                if (url.startsWith("http://127.0.0.1:3000")) return false;
                try {
                    Intent external = new Intent(Intent.ACTION_VIEW, request.getUrl());
                    external.setFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                    startActivity(external);
                } catch (Exception ignored) {
                }
                return true;
            }

            @Override
            public void onReceivedError(WebView view, WebResourceRequest request, WebResourceError error) {
                if (request.isForMainFrame()) {
                    view.loadDataWithBaseURL(
                            "http://127.0.0.1:3000/",
                            overlayErrorHtml(),
                            "text/html",
                            "UTF-8",
                            null
                    );
                }
            }
        });
        panelWeb.setOnTouchListener((v, event) -> {
            v.requestFocus();
            return false;
        });
        container.addView(panelWeb, new LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, 0, 1f));

        panelParams = new WindowManager.LayoutParams(
                panelWidth,
                panelHeight,
                overlayType(),
                WindowManager.LayoutParams.FLAG_NOT_TOUCH_MODAL
                        | WindowManager.LayoutParams.FLAG_LAYOUT_IN_SCREEN
                        | WindowManager.LayoutParams.FLAG_HARDWARE_ACCELERATED,
                PixelFormat.TRANSLUCENT
        );
        panelParams.gravity = Gravity.TOP | Gravity.START;
        panelParams.x = clampX(dp(12), panelWidth);
        panelParams.y = clampY(dp(250), panelHeight);
        panelParams.softInputMode = WindowManager.LayoutParams.SOFT_INPUT_ADJUST_RESIZE;

        View.OnTouchListener drag = new View.OnTouchListener() {
            private float startX;
            private float startY;
            private int originX;
            private int originY;

            @Override
            public boolean onTouch(View touched, MotionEvent event) {
                switch (event.getActionMasked()) {
                    case MotionEvent.ACTION_DOWN:
                        startX = event.getRawX();
                        startY = event.getRawY();
                        originX = panelParams.x;
                        originY = panelParams.y;
                        return true;
                    case MotionEvent.ACTION_MOVE:
                        panelParams.x = clampX(
                                originX + Math.round(event.getRawX() - startX), panelWidth);
                        panelParams.y = clampY(
                                originY + Math.round(event.getRawY() - startY), panelHeight);
                        windowManager.updateViewLayout(panel, panelParams);
                        return true;
                    default:
                        return false;
                }
            }
        };
        title.setOnTouchListener(drag);

        panel = container;
        panelOpen = true;
        windowManager.addView(panel, panelParams);
        panelWeb.loadUrl(PANEL_URL);
    }

    private void closePanel() {
        if (panel != null && windowManager != null) {
            try {
                windowManager.removeView(panel);
            } catch (Exception ignored) {
            }
        }
        panel = null;
        panelOpen = false;
        if (panelWeb != null) {
            panelWeb.destroy();
            panelWeb = null;
        }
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

    private GradientDrawable panelBackground() {
        GradientDrawable background = new GradientDrawable();
        background.setColor(0xF70E121B);
        background.setCornerRadius(dp(18));
        background.setStroke(dp(1), 0x55D4A24C);
        return background;
    }

    private TextView panelButton(String label) {
        TextView button = new TextView(this);
        button.setText(label);
        button.setTextColor(0xFFD4A24C);
        button.setTextSize(15);
        button.setGravity(Gravity.CENTER);
        button.setPadding(dp(10), dp(6), dp(10), dp(6));
        button.setClickable(true);
        button.setFocusable(true);
        return button;
    }

    private String overlayErrorHtml() {
        return "<!doctype html><html><head><meta name=\"viewport\" content=\"width=device-width,initial-scale=1\">"
                + "<style>body{margin:0;background:#0e121b;color:#e8e4da;font-family:sans-serif;padding:18px;}"
                + "h2{color:#d4a24c;font-size:18px;margin:0 0 10px;}p{color:#aab0c0;font-size:13px;line-height:1.5;}"
                + "code{background:#141926;color:#f0c878;padding:2px 6px;border-radius:5px;}"
                + "a{display:inline-block;margin-top:14px;padding:10px 14px;border-radius:9px;"
                + "background:#d4a24c;color:#0b0d14;text-decoration:none;font-weight:bold;}</style></head><body>"
                + "<h2>Сервер не отвечает</h2>"
                + "<p>Нажми — APK запустит сервер на телефоне. Или в AntiGem:</p>"
                + "<p><code>cd telegramRPG &amp;&amp; pnpm serve</code></p>"
                + "<a href=\"rpg://start-server\">▶ Запустить сервер</a> "
                + "<a href=\"rpg://retry\">Проверить снова</a>"
                + "</body></html>";
    }

    private int overlayType() {
        return Build.VERSION.SDK_INT >= Build.VERSION_CODES.O
                ? WindowManager.LayoutParams.TYPE_APPLICATION_OVERLAY
                : WindowManager.LayoutParams.TYPE_PHONE;
    }

    private int clampX(int value, int width) {
        int screenWidth = getResources().getDisplayMetrics().widthPixels;
        return Math.max(0, Math.min(value, Math.max(0, screenWidth - width)));
    }

    private int clampY(int value, int height) {
        int screenHeight = getResources().getDisplayMetrics().heightPixels;
        return Math.max(0, Math.min(value, Math.max(0, screenHeight - height)));
    }

    private int dp(int value) {
        return Math.round(value * getResources().getDisplayMetrics().density);
    }

    @Override
    public void onDestroy() {
        closePanel();
        if (bubble != null && windowManager != null) {
            try {
                windowManager.removeView(bubble);
            } catch (Exception ignored) {
            }
        }
        bubble = null;
        if (wakeLock != null && wakeLock.isHeld()) {
            wakeLock.release();
        }
        wakeLock = null;
        running = false;
        super.onDestroy();
    }

    @Override
    public IBinder onBind(Intent intent) {
        return null;
    }
}
