package ai.antigem.telegramrpg;

import android.app.PendingIntent;
import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProvider;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.widget.RemoteViews;

/**
 * Домашний виджет: статус сервера админки и кнопка «Запустить сервер».
 * По нажатию кнопки сервер поднимается через терминал (RUN_COMMAND),
 * после чего бот стартует автоматически вместе с сервером.
 */
public class ServerWidget extends AppWidgetProvider {
    public static final String ACTION_ENSURE = "ai.antigem.telegramrpg.WIDGET_ENSURE";

    @Override
    public void onReceive(Context context, Intent intent) {
        super.onReceive(context, intent);
        if (ACTION_ENSURE.equals(intent.getAction())) {
            ServerStarter.ensure(context, (online, message) ->
                    updateAll(context, online
                            ? "● сервер запущен"
                            : "● " + message.toLowerCase()));
        }
    }

    @Override
    public void onUpdate(Context context, AppWidgetManager manager, int[] ids) {
        render(context, manager, ids, "● проверка…");
        ServerStarter.ping(2500, (online, message) ->
                updateAll(context, online
                        ? "● сервер онлайн"
                        : "● сервер офлайн"));
    }

    static void updateAll(Context context, String status) {
        AppWidgetManager manager = AppWidgetManager.getInstance(context);
        int[] ids = manager.getAppWidgetIds(
                new ComponentName(context, ServerWidget.class));
        if (ids == null || ids.length == 0) {
            return;
        }
        render(context, manager, ids, status);
    }

    private static void render(Context context, AppWidgetManager manager,
                               int[] ids, String status) {
        RemoteViews views = new RemoteViews(
                context.getPackageName(), R.layout.widget_server);
        views.setTextViewText(R.id.widget_status, status);

        Intent ensure = new Intent(context, ServerWidget.class);
        ensure.setAction(ACTION_ENSURE);
        PendingIntent ensureIntent = PendingIntent.getBroadcast(
                context, 1, ensure,
                PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
        views.setOnClickPendingIntent(R.id.widget_button, ensureIntent);

        Intent open = new Intent(context, MainActivity.class);
        open.setFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_SINGLE_TOP);
        PendingIntent openIntent = PendingIntent.getActivity(
                context, 2, open,
                PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
        views.setOnClickPendingIntent(R.id.widget_root, openIntent);

        for (int id : ids) {
            manager.updateAppWidget(id, views);
        }
    }
}
