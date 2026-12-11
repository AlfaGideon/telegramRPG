package ai.antigem.telegramrpg;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.os.Build;
import android.provider.Settings;

public class BootReceiver extends BroadcastReceiver {
    @Override
    public void onReceive(Context context, Intent intent) {
        if (!Intent.ACTION_BOOT_COMPLETED.equals(intent.getAction())) return;
        SharedPreferences prefs = context.getSharedPreferences("control", Context.MODE_PRIVATE);

        // Сервер (и бот вместе с ним) поднимаем при перезагрузке независимо от виджета.
        if (prefs.getBoolean("server_autostart", true)) {
            try {
                ServerStarter.ensure(context, (online, message) -> { });
            } catch (Exception ignored) {
                // Фоновые ограничения Android — тогда сервер запустится из приложения.
            }
        }

        if (!prefs.getBoolean("overlay", false)) return;
        if (!Settings.canDrawOverlays(context)) return;

        Intent service = new Intent(context, OverlayService.class);
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            context.startForegroundService(service);
        } else {
            context.startService(service);
        }
    }
}
