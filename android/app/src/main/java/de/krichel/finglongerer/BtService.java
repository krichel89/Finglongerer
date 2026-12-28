package de.krichel.finglongerer;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.Service;
import android.content.Context;
import android.content.Intent;
import android.content.pm.ServiceInfo;
import android.os.Build;
import android.os.Handler;
import android.os.IBinder;
import android.os.Looper;

import androidx.annotation.RequiresApi;

/**
 * Läuft nur, solange der Fernseher mit der Bluetooth-Tastatur gekoppelt wird. Android meldet die Tastatur sonst ab, sobald die App nicht
 * mehr vorn ist (Bluetooth-Einstellungen, Kopplungsdialog). Der Fernseher fände dann beim Koppeln keine Tastatur und verbände sich nie.
 */
@RequiresApi(28)
public class BtService extends Service {
    private static final String CHANNEL = "bt";
    private final Handler handler = new Handler(Looper.getMainLooper());
    private final Runnable stop = this::stopSelf;

    /** Aufruf nur bei sichtbarer App, sonst verbietet Android den Start. */
    static void start(Context c) { c.startForegroundService(new Intent(c, BtService.class)); }

    static void stop(Context c) { c.stopService(new Intent(c, BtService.class)); }

    @Override
    public int onStartCommand(Intent i, int flags, int id) {
        NotificationManager m = (NotificationManager) getSystemService(NOTIFICATION_SERVICE);
        m.createNotificationChannel(new NotificationChannel(CHANNEL, "Bluetooth", NotificationManager.IMPORTANCE_LOW));
        Notification n = new Notification.Builder(this, CHANNEL).setSmallIcon(android.R.drawable.stat_sys_data_bluetooth).setContentTitle(getString(R.string.bt_waiting)).build();
        if (Build.VERSION.SDK_INT >= 29) startForeground(1, n, ServiceInfo.FOREGROUND_SERVICE_TYPE_CONNECTED_DEVICE);
        else startForeground(1, n);
        handler.removeCallbacks(stop);
        handler.postDelayed(stop, BtKeyboard.WAIT_MS);
        return START_NOT_STICKY;
    }

    @Override
    public void onDestroy() { handler.removeCallbacks(stop); super.onDestroy(); }

    @Override
    public IBinder onBind(Intent i) { return null; }
}
