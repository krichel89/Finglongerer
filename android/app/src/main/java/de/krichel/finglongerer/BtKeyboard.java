package de.krichel.finglongerer;

import android.annotation.SuppressLint;
import android.bluetooth.BluetoothAdapter;
import android.bluetooth.BluetoothDevice;
import android.bluetooth.BluetoothHidDevice;
import android.bluetooth.BluetoothHidDeviceAppSdpSettings;
import android.bluetooth.BluetoothManager;
import android.bluetooth.BluetoothProfile;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.IntentFilter;
import android.content.SharedPreferences;

import androidx.annotation.RequiresApi;
import androidx.core.content.ContextCompat;

import java.io.IOException;
import java.util.ArrayList;
import java.util.List;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.RejectedExecutionException;
import java.util.concurrent.ScheduledExecutorService;
import java.util.concurrent.TimeUnit;

/**
 * Das Handy als Bluetooth-Tastatur (HID-Gerät) am Fernseher. Nötig für Apps mit eigener Bildschirmtastatur (YouTube, Netflix, ARD):
 * Dort kommen über die WLAN-Fernbedienung nur Ziffern, Löschen und die Steuertasten an, keine Buchstaben.
 * Android meldet die Tastatur ab, sobald die App im Hintergrund ist; start() meldet sie wieder an.
 * Die Bluetooth-Berechtigung prüft der Aufrufer (MainActivity).
 */
@RequiresApi(28)
@SuppressLint("MissingPermission")
final class BtKeyboard {
    /** Tastatur im üblichen 8-Byte-Format: Umschalttasten, frei, sechs Tasten. Kennung 1 gilt auch im Boot-Modus. */
    private static final byte[] DESCRIPTOR = bytes(
        0x05, 0x01, 0x09, 0x06, 0xA1, 0x01, 0x85, 0x01,                                            // Tastatur, Kennung 1
        0x05, 0x07, 0x19, 0xE0, 0x29, 0xE7, 0x15, 0x00, 0x25, 0x01, 0x75, 0x01, 0x95, 0x08, 0x81, 0x02,   // Umschalttasten
        0x95, 0x01, 0x75, 0x08, 0x81, 0x01,                                                        // freies Byte
        0x95, 0x05, 0x75, 0x01, 0x05, 0x08, 0x19, 0x01, 0x29, 0x05, 0x91, 0x02,                    // Leuchten (vom Fernseher)
        0x95, 0x01, 0x75, 0x03, 0x91, 0x01,
        0x95, 0x06, 0x75, 0x08, 0x15, 0x00, 0x25, 0x65, 0x05, 0x07, 0x19, 0x00, 0x29, 0x65, 0x81, 0x00,   // sechs Tasten
        0xC0);
    private static final int REPORT_ID = 1;
    private static final int STABLE_MS = 1500;
    static final int WAIT_MS = 180000;       // so lange darf am Fernseher gekoppelt bzw. „Verbinden“ gedrückt werden
    private static final int SETTLE_MS = 1000;

    private static byte[] bytes(int... v) {
        byte[] b = new byte[v.length];
        for (int i = 0; i < v.length; i++) b[i] = (byte) v[i];
        return b;
    }

    private final Context ctx;
    private final BluetoothAdapter adapter;
    private final SharedPreferences prefs;
    private final ExecutorService callbacks = Executors.newSingleThreadExecutor();
    private final ScheduledExecutorService later = Executors.newSingleThreadScheduledExecutor();      // verzögertes Neuverbinden
    private final List<String> log = new ArrayList<>();
    private BluetoothHidDevice hid;
    private BluetoothDevice host;            // verbundener Fernseher
    private boolean registered, asking, receiving;
    private long leftAt;                     // wann zuletzt abgemeldet
    private boolean paused;                  // App im Hintergrund: nicht von selbst neu verbinden
    private int drops;                       // zählt Verbindungsabbrüche, damit connect() nicht die volle Zeit wartet
    private int retries;                     // eigene Versuche seit der letzten Verbindung
    private long lastUp;                     // seit wann verbunden
    private final long began = System.currentTimeMillis();
    private volatile boolean fresh;          // frisch zum Koppeln bereit: das nächste Gerät, das sich verbindet, ist der Fernseher
    private volatile long pairUntil;         // bis dahin wartet die App auf den Fernseher: nicht selbst verbinden

    BtKeyboard(Context c) {
        ctx = c.getApplicationContext();
        BluetoothManager m = (BluetoothManager) ctx.getSystemService(Context.BLUETOOTH_SERVICE);
        adapter = m == null ? null : m.getAdapter();
        prefs = ctx.getSharedPreferences("btkeyboard", Context.MODE_PRIVATE);
    }

    synchronized void note(String s) {
        log.add((System.currentTimeMillis() - began) / 1000 + "s " + s);
        while (log.size() > 40) log.remove(0);
        notifyAll();
    }

    synchronized String logText() {
        StringBuilder b = new StringBuilder("Bluetooth: " + (registered ? "angemeldet" : "nicht angemeldet") + ", " + (host != null ? "verbunden" : "nicht verbunden") + "\n");
        for (String l : log) b.append("BT ").append(l).append('\n');
        return b.toString();
    }

    /** Verbunden zählt erst, wenn es kurz gehalten hat. */
    synchronized boolean connected() { return host != null && System.currentTimeMillis() - lastUp >= STABLE_MS; }

    boolean known() { return prefs.getString("host", null) != null; }

    /** Gekoppelt, während die Tastatur abgemeldet war: der Fernseher kennt das Handy dann nur als Telefon und muss neu koppeln. */
    boolean bare() { return prefs.getString("bare", null) != null; }

    boolean pairing() { return System.currentTimeMillis() < pairUntil; }

    private final BluetoothProfile.ServiceListener service = new BluetoothProfile.ServiceListener() {
        @Override
        public void onServiceConnected(int profile, BluetoothProfile p) {
            synchronized (BtKeyboard.this) { hid = (BluetoothHidDevice) p; asking = false; }
            note("Dienst bereit");
        }

        @Override
        public void onServiceDisconnected(int profile) {
            synchronized (BtKeyboard.this) { hid = null; host = null; registered = false; asking = false; }
            note("Dienst beendet");
        }
    };

    private final BluetoothHidDevice.Callback callback = new BluetoothHidDevice.Callback() {
        @Override
        public void onAppStatusChanged(BluetoothDevice device, boolean on) {
            synchronized (BtKeyboard.this) { registered = on; if (!on) { host = null; leftAt = System.currentTimeMillis(); } }
            note(on ? "angemeldet" : "abgemeldet");
            if (!on && pairing()) rejoin();
        }

        @Override
        public void onConnectionStateChanged(BluetoothDevice device, int state) {
            synchronized (BtKeyboard.this) {
                if (state == BluetoothProfile.STATE_CONNECTED && ours(device)) {
                    host = device;
                    prefs.edit().putString("host", device.getAddress()).apply();
                    fresh = false;
                    prefs.edit().remove("bare").apply();
                    lastUp = System.currentTimeMillis();
                } else if (state == BluetoothProfile.STATE_DISCONNECTED && ours(device)) {
                    if (connected()) pairUntil = 0;      // sie stand schon: der Fernseher kennt die Tastatur, die App darf selbst verbinden
                    if (host != null && System.currentTimeMillis() - lastUp > 10000) retries = 0;      // hielt eine Weile: wieder alle Versuche erlauben
                    host = null;
                    drops++;
                    again(device);
                }
            }
            // 0 getrennt, 1 verbindet, 2 verbunden, 3 trennt; Kopplung 10 keine, 12 gekoppelt
            note("Verbindung " + state + (ours(device) ? "" : " (anderes Gerät)") + ", Kopplung " + device.getBondState());
        }

        @Override
        public void onGetReport(BluetoothDevice device, byte type, byte id, int size) {
            if (type == BluetoothHidDevice.REPORT_TYPE_INPUT) hid().replyReport(device, type, id, new byte[8]);
            else hid().reportError(device, BluetoothHidDevice.ERROR_RSP_UNSUPPORTED_REQ);
        }

        @Override
        public void onSetReport(BluetoothDevice device, byte type, byte id, byte[] data) {
            hid().reportError(device, BluetoothHidDevice.ERROR_RSP_SUCCESS);      // Leuchten: nichts zu tun
        }

        @Override
        public void onVirtualCableUnplug(BluetoothDevice device) { note("vom Fernseher entfernt"); }
    };

    /** Nur der gemerkte Fernseher zählt (sonst ginge Text an ein anderes gekoppeltes Gerät, etwa einen PC); beim Koppeln das neue Gerät. */
    private boolean ours(BluetoothDevice d) { return fresh && pairing() || d.getAddress().equals(prefs.getString("host", null)); }

    private synchronized BluetoothHidDevice hid() { return hid; }

    /** Beim Koppeln den Fernseher merken. */
    private final BroadcastReceiver bonded = new BroadcastReceiver() {
        @Override
        public void onReceive(Context c, Intent i) {
            BluetoothDevice d = i.getParcelableExtra(BluetoothDevice.EXTRA_DEVICE);
            int st = i.getIntExtra(BluetoothDevice.EXTRA_BOND_STATE, 0);
            note("Kopplung " + st);              // 10 keine, 11 läuft, 12 gekoppelt
            if (d != null && pairing()) synchronized (BtKeyboard.this) {
                if (!registered && st != BluetoothDevice.BOND_NONE) { note("Tastatur war beim Koppeln abgemeldet"); prefs.edit().putString("bare", "1").apply(); }
                else if (st == BluetoothDevice.BOND_BONDING) prefs.edit().remove("bare").apply();
            }
            // Gekoppelt ist noch nicht verbunden: das muss der Fernseher selbst tun, siehe connect(). Merken, damit „Verbinden“ ihn kennt.
            if (st == BluetoothDevice.BOND_BONDED && d != null && fresh && pairing()) prefs.edit().putString("host", d.getAddress()).apply();
        }
    };

    /** Nach einem Abbruch selbst verbinden, höchstens dreimal hintereinander und nur bei offener App. */
    private synchronized void again(BluetoothDevice d) {
        if (paused || pairing() || retries >= 3) return;
        retries++;
        try {
            later.schedule(() -> {
                synchronized (BtKeyboard.this) {
                    if (paused || pairing() || !registered || hid == null || host != null || d.getBondState() != BluetoothDevice.BOND_BONDED) return;
                    note("verbinde erneut: " + hid.connect(d));
                }
            }, 2, TimeUnit.SECONDS);
        } catch (RejectedExecutionException e) { /* App wird beendet */ }
    }

    /** Während des Wartens abgemeldet worden: möglichst bald wieder anmelden (Android erlaubt das nur bei sichtbarer App oder laufendem Dienst). */
    private void rejoin() {
        try {
            later.schedule(() -> {
                if (!pairing()) return;
                try { start(); } catch (IOException e) { rejoin(); }
            }, SETTLE_MS, TimeUnit.MILLISECONDS);
        } catch (RejectedExecutionException e) { /* App wird beendet */ }
    }

    private interface Check { boolean ok(); }

    private synchronized boolean await(Check c, int ms) throws IOException {
        long end = System.currentTimeMillis() + ms;
        while (!c.ok()) {
            long left = end - System.currentTimeMillis();
            if (left <= 0) return false;
            try { wait(left); } catch (InterruptedException e) { Thread.currentThread().interrupt(); throw new IOException("Unterbrochen"); }
        }
        return true;
    }

    /** Tastatur beim Bluetooth-Dienst des Handys anmelden. */
    synchronized void start() throws IOException {
        if (adapter == null) throw new IOException("BT:none");
        if (!adapter.isEnabled()) throw new IOException("BT:off");
        if (hid == null && !asking) {
            asking = true;
            if (!adapter.getProfileProxy(ctx, service, BluetoothProfile.HID_DEVICE)) { asking = false; throw new IOException("BT:none"); }
        }
        if (!await(() -> hid != null, 3000)) { asking = false; throw new IOException("BT:none"); }
        paused = false;
        if (registered) return;
        BluetoothHidDeviceAppSdpSettings sdp = new BluetoothHidDeviceAppSdpSettings("Finglongerer", "Tastatur", "Finglongerer", BluetoothHidDevice.SUBCLASS1_KEYBOARD, DESCRIPTOR);
        for (int i = 0; i < 3 && !registered; i++) {
            // Android räumt nach der Abmeldung noch auf und löscht dabei auch eine Anmeldung, die sofort danach kommt (HidDeviceService): kurz warten
            long left = leftAt + SETTLE_MS - System.currentTimeMillis();
            if (left > 0) await(() -> false, (int) Math.min(left, SETTLE_MS));
            if (hid == null) throw new IOException("BT:none");
            boolean r = hid.registerApp(sdp, null, null, callbacks, callback);
            note("anmelden: " + r);
            if (r && await(() -> registered, 3000)) return;
            hid.unregisterApp();                 // alte oder unbeantwortete Anmeldung abräumen
            await(() -> false, SETTLE_MS);
        }
        if (!registered) throw new IOException("BT:reg");
    }

    /** Zum Koppeln bereit machen; danach muss das Handy noch sichtbar geschaltet und am Fernseher ausgewählt werden. */
    void pair() throws IOException {
        start();
        synchronized (this) {
            if (!receiving) {
                ContextCompat.registerReceiver(ctx, bonded, new IntentFilter(BluetoothDevice.ACTION_BOND_STATE_CHANGED), ContextCompat.RECEIVER_EXPORTED);
                receiving = true;
            }
            retries = 0;
        }
        prefs.edit().remove("bare").apply();
        fresh = true;
        pairUntil = System.currentTimeMillis() + WAIT_MS;
    }

    /**
     * Mit dem gemerkten Fernseher verbinden. Android-Fernseher nehmen eine Tastatur, die sich von selbst meldet, erst an, wenn sie sich
     * einmal selbst mit ihr verbunden haben (hh_connection_allowed in btif_hh.cc); vorher trennen sie sofort wieder. Dann wartet die App,
     * bis am Fernseher „Verbinden“ gedrückt wird, und versucht es so lange nicht selbst: das würde dessen Versuch stören.
     */
    synchronized void connect() throws IOException {
        start();
        if (connected()) { pairUntil = 0; return; }
        if (bare()) throw new IOException("BT:redo");
        String a = prefs.getString("host", null);
        if (a == null) throw new IOException("BT:pair");
        BluetoothDevice d = adapter.getRemoteDevice(a);
        if (d.getBondState() != BluetoothDevice.BOND_BONDED) throw new IOException("BT:pair");
        boolean cut = pairing();                 // wir warten schon auf den Fernseher
        for (int i = 0; i < 2; i++) {
            if (host == null && !pairing()) {
                if (hid.getConnectionState(d) == BluetoothProfile.STATE_CONNECTED) { host = d; lastUp = System.currentTimeMillis(); }      // der Fernseher war schneller
                else {
                    final int before = drops;
                    retries = 3;                 // hier wird schon wiederholt
                    note("verbinde: " + hid.connect(d));
                    await(() -> host != null || drops != before || !registered, 5000);
                }
            }
            // Erst eine Verbindung, die kurz hält, zählt
            if (host != null) {
                if (!await(() -> host == null, STABLE_MS)) { retries = 0; pairUntil = 0; return; }
                cut = true;
                note("gleich wieder getrennt");
            }
            if (i < 1) await(() -> host != null, 1500);      // Pause; verbindet der Fernseher selbst, gilt das auch
            if (!registered) start();
        }
        if (cut && !pairing()) { pairUntil = System.currentTimeMillis() + WAIT_MS; note("warte auf den Fernseher"); }
        throw new IOException(cut ? "BT:cut" : "BT:conn");
    }

    /** Tasten nacheinander drücken und loslassen; je Zeichen Umschalttasten * 256 + Tastennummer (HID). */
    void type(int[] keys) throws IOException {
        connect();
        int again = 0;
        for (int i = 0; i < keys.length; i++) {
            byte[] r = new byte[8];
            r[0] = (byte) (keys[i] >> 8);
            r[2] = (byte) keys[i];
            boolean down = false;
            try {
                report(r);
                down = true;
                report(new byte[8]);
            } catch (IOException e) {            // Verbindung verloren: einmal neu aufbauen und bei diesem Zeichen weitermachen
                if (again++ > 0) throw e;
                synchronized (this) { host = null; }
                connect();
                if (!down) i--;                  // ein gedrücktes Zeichen ist angekommen, nur das Loslassen fehlte
            }
        }
    }

    private void report(byte[] r) throws IOException {
        for (int i = 0; i < 20; i++) {
            BluetoothHidDevice h;
            BluetoothDevice d;
            synchronized (this) { h = hid; d = host; }
            if (h == null || d == null) throw new IOException("BT:conn");
            boolean sent = h.sendReport(d, REPORT_ID, r);
            try { Thread.sleep(12); } catch (InterruptedException e) { Thread.currentThread().interrupt(); throw new IOException("Unterbrochen"); }
            if (sent) return;
        }
        throw new IOException("BT:conn");
    }

    /** App im Hintergrund: Android meldet die Tastatur dann selbst ab und trennt. Selbst abmelden würde ein schnelles Zurückkehren stören. */
    synchronized void pause() { paused = true; }

    synchronized void close() {
        paused = true;
        if (hid != null && registered) try { hid.unregisterApp(); } catch (RuntimeException e) { /* App wird beendet */ }
        registered = false;
        host = null;
        if (receiving) { ctx.unregisterReceiver(bonded); receiving = false; }
        if (hid != null) adapter.closeProfileProxy(BluetoothProfile.HID_DEVICE, hid);
        hid = null;
        callbacks.shutdown();
        later.shutdownNow();
    }
}
