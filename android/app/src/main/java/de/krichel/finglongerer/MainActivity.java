package de.krichel.finglongerer;

import android.app.UiModeManager;
import android.content.Intent;
import android.content.res.Configuration;
import android.Manifest;
import android.content.pm.PackageManager;
import android.media.AudioFormat;
import android.media.AudioRecord;
import android.media.MediaRecorder;
import android.net.Uri;
import android.os.Bundle;
import android.text.TextUtils;
import android.view.View;
import android.view.ViewGroup;
import android.webkit.CookieManager;
import android.webkit.WebResourceError;
import android.webkit.WebResourceRequest;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.view.inputmethod.InputMethodManager;
import android.webkit.JavascriptInterface;

import java.io.OutputStream;
import java.net.InetSocketAddress;
import java.net.Socket;
import java.nio.charset.StandardCharsets;

import androidx.activity.OnBackPressedCallback;
import androidx.coordinatorlayout.widget.CoordinatorLayout;

import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    private volatile String shared;

    /** Nur Adressen des Heimnetzes (10.x, 192.168.x, 172.16-31.x). */
    private static boolean lan(String ip) {
        return ip != null && ip.matches("^(10\\.\\d{1,3}|192\\.168|172\\.(1[6-9]|2\\d|3[01]))\\.\\d{1,3}\\.\\d{1,3}$");
    }

    /** Brücke zur Web-Oberfläche: window.STShare.take() liefert den zuletzt geteilten Text (einmalig). */
    public class ShareBridge {
        @JavascriptInterface
        public String take() {
            String t = shared;
            shared = null;
            return t == null ? "" : t;
        }

        /** Sicherung als Datei in "Downloads" ablegen (ab Android 10), sonst über das Teilen-Menü. Antwort "ok", "share" oder "ERR". */
        @JavascriptInterface
        public String save(String name, String text) {
            if (name == null || !name.matches("^[A-Za-z0-9._-]{1,60}$") || text == null || text.length() > 400000) return "ERR";
            try {
                byte[] data = text.getBytes(java.nio.charset.StandardCharsets.UTF_8);
                if (android.os.Build.VERSION.SDK_INT >= 29) {
                    android.content.ContentValues v = new android.content.ContentValues();
                    v.put(android.provider.MediaStore.Downloads.DISPLAY_NAME, name);
                    v.put(android.provider.MediaStore.Downloads.MIME_TYPE, "application/json");
                    v.put(android.provider.MediaStore.Downloads.RELATIVE_PATH, android.os.Environment.DIRECTORY_DOWNLOADS);
                    android.net.Uri u = getContentResolver().insert(android.provider.MediaStore.Downloads.EXTERNAL_CONTENT_URI, v);
                    if (u == null) return "ERR";
                    try (java.io.OutputStream o = getContentResolver().openOutputStream(u)) { o.write(data); }
                    return "ok";
                }
                java.io.File dir = new java.io.File(getCacheDir(), "export");
                dir.mkdirs();
                java.io.File f = new java.io.File(dir, name);
                try (java.io.FileOutputStream o = new java.io.FileOutputStream(f)) { o.write(data); }
                android.net.Uri u = androidx.core.content.FileProvider.getUriForFile(MainActivity.this, getPackageName() + ".fileprovider", f);
                final Intent i = new Intent(Intent.ACTION_SEND).setType("application/json").putExtra(Intent.EXTRA_STREAM, u).addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
                runOnUiThread(() -> startActivity(Intent.createChooser(i, name)));
                return "share";
            } catch (Exception e) { return "ERR"; }
        }
    }

    /** Brücke für den Box-Neustart: schickt eine Textzeile an die Diagnose-Shell der Box (Port 17000) und meldet "ok" oder "ERR: ...". Nur Adressen des Heimnetzes. */
    public class TcpBridge {
        @JavascriptInterface
        public String send(String ip, int port, String line, int timeoutMs) {
            if (!lan(ip)) return "ERR: keine Heimnetz-Adresse";
            if (port != 17000 || line == null || !line.matches("^sys reboot$")) return "ERR: Befehl nicht erlaubt";
            try (Socket s = new Socket()) {
                s.connect(new InetSocketAddress(ip, port), Math.max(500, Math.min(timeoutMs, 8000)));
                OutputStream o = s.getOutputStream();
                o.write((line + "\n").getBytes(StandardCharsets.UTF_8));
                o.flush();
                return "ok";
            } catch (Exception e) {
                return "ERR: " + e.getMessage();
            }
        }
    }

    private volatile boolean volKeys = false;

    /** Lautstärketasten: bei geöffneter App und aufgeklappter Box regeln sie diese Box (Tastenwiederholung des Systems wiederholt mit). */
    @Override
    public boolean onKeyDown(int keyCode, android.view.KeyEvent ev) {
        if (volKeys && (keyCode == android.view.KeyEvent.KEYCODE_VOLUME_UP || keyCode == android.view.KeyEvent.KEYCODE_VOLUME_DOWN)) {
            final int d = keyCode == android.view.KeyEvent.KEYCODE_VOLUME_UP ? 1 : -1;
            final android.webkit.WebView w = getBridge().getWebView();
            w.post(() -> w.evaluateJavascript("window.STVolKey&&window.STVolKey(" + d + ")", null));
            return true;
        }
        return super.onKeyDown(keyCode, ev);
    }

    @Override
    public boolean onKeyUp(int keyCode, android.view.KeyEvent ev) {
        if (volKeys && (keyCode == android.view.KeyEvent.KEYCODE_VOLUME_UP || keyCode == android.view.KeyEvent.KEYCODE_VOLUME_DOWN)) return true;
        return super.onKeyUp(keyCode, ev);
    }

    /** Meldet der Oberfläche, ob die App auf einem Fernseher (Google TV / Android TV) läuft: window.STDevice.isTv(). */
    public class DeviceBridge {
        /** Die Oberfläche meldet, ob die Lautstärketasten des Handys gerade die aufgeklappte Box regeln sollen. */
        @JavascriptInterface
        public void volKeys(boolean on) { volKeys = on; }

        /** Kurzes Antippen-Feedback (Vibration nach der Systemeinstellung "Touch-Feedback"). */
        @JavascriptInterface
        public void tick() {
            runOnUiThread(() -> getWindow().getDecorView().performHapticFeedback(android.view.HapticFeedbackConstants.VIRTUAL_KEY));
        }

        @JavascriptInterface
        public boolean isTv() {
            UiModeManager m = (UiModeManager) getSystemService(UI_MODE_SERVICE);
            return m != null && m.getCurrentModeType() == Configuration.UI_MODE_TYPE_TELEVISION;
        }

        /** Öffnet die Bildschirmtastatur (auf dem Fernseher auch für die Handy-Tastatur der Google-TV-App nötig). */
        @JavascriptInterface
        public void showKeyboard() {
            runOnUiThread(() -> {
                InputMethodManager imm = (InputMethodManager) getSystemService(INPUT_METHOD_SERVICE);
                if (imm != null) imm.showSoftInput(getBridge().getWebView(), InputMethodManager.SHOW_IMPLICIT);
            });
        }
    }

    /** Brücke zum Google TV (Android-TV-Fernbedienungsprotokoll): koppeln, Tasten senden, Apps starten. Antwort "ok" oder "ERR:art[:text]". Nur Adressen des Heimnetzes. */
    public class TvBridge {
        private TvRemote remote;
        private final java.util.concurrent.ExecutorService worker = java.util.concurrent.Executors.newSingleThreadExecutor();

        /**
         * Befehle nacheinander im Hintergrund ausführen, damit die Oberfläche nicht auf den Fernseher wartet.
         * Das Ergebnis geht an window.STTvDone(id, antwort).
         */
        @JavascriptInterface
        public void call(int id, String fn, String ip, String arg) {
            final long t = System.currentTimeMillis();
            try {
                (fn.startsWith("bt") ? btWorker : worker).execute(() -> {
                    String r;
                    try { r = run(fn, ip, arg == null ? "" : arg, System.currentTimeMillis() - t); } catch (Exception e) { r = fail(e); }
                    final String js = "window.STTvDone&&window.STTvDone(" + id + "," + org.json.JSONObject.quote(r) + ")";
                    runOnUiThread(() -> { if (getBridge() != null && getBridge().getWebView() != null) getBridge().getWebView().evaluateJavascript(js, null); });
                });
            } catch (java.util.concurrent.RejectedExecutionException e) { /* App wird beendet */ }
        }

        private String run(String fn, String ip, String arg, long waited) {
            switch (fn) {
                case "key": return waited > 3000 ? "ERR:net" : key(ip, Integer.parseInt(arg));      // Fernseher war nicht erreichbar: alte Tastendrücke nicht nachholen
                case "keyDown": return keyd(ip, Integer.parseInt(arg), 1);
                case "keyUp": return keyd(ip, Integer.parseInt(arg), 2);
                case "del": return del(ip, arg);
                case "text": return text(ip, arg);
                case "connect": return connect(ip);
                case "power": return power(ip, "1".equals(arg));
                case "btPair": case "btConnect": case "btType": return bt(fn, arg);
                default: return "ERR:other:" + fn;
            }
        }

        // Handy als Bluetooth-Tastatur; eigener Hintergrund-Thread, damit das Verbinden die Fernbedienungstasten nicht aufhält
        private final java.util.concurrent.ExecutorService btWorker = java.util.concurrent.Executors.newSingleThreadExecutor();
        private volatile BtKeyboard bt;

        /** btPair: Handy als Tastatur sichtbar machen; btConnect: mit dem gekoppelten Fernseher verbinden; btType: Tasten senden (Zahlen mit Komma getrennt). */
        private String bt(String fn, String arg) {
            if (android.os.Build.VERSION.SDK_INT < 28) return "ERR:bt:none";
            if (android.os.Build.VERSION.SDK_INT >= 31) {
                String[] need = {Manifest.permission.BLUETOOTH_CONNECT, Manifest.permission.BLUETOOTH_ADVERTISE};
                for (String p : need) if (checkSelfPermission(p) != PackageManager.PERMISSION_GRANTED) {
                    if (fn.equals("btPair")) runOnUiThread(() -> requestPermissions(need, 78));
                    return "ERR:bt:perm";
                }
            }
            try {
                if (bt == null) bt = new BtKeyboard(MainActivity.this);
                switch (fn) {
                    case "btPair":
                        bt.pair();
                        awake(true);
                        runOnUiThread(() -> startActivity(new Intent(android.bluetooth.BluetoothAdapter.ACTION_REQUEST_DISCOVERABLE).putExtra(android.bluetooth.BluetoothAdapter.EXTRA_DISCOVERABLE_DURATION, 180)));
                        break;
                    case "btConnect": bt.connect(); awake(false); break;
                    default:
                        if (!arg.matches("^\\d{1,5}(,\\d{1,5}){0,299}$")) return "ERR:other:Text";
                        String[] a = arg.split(",");
                        int[] keys = new int[a.length];
                        for (int i = 0; i < a.length; i++) keys[i] = Integer.parseInt(a[i]);
                        bt.type(keys);
                }
                return "ok";
            } catch (Exception e) {
                String m = String.valueOf(e.getMessage());
                if (m.equals("BT:cut")) awake(true);
                return m.startsWith("BT:") ? "ERR:bt:" + m.substring(3) : "ERR:other:" + m;
            }
        }

        /** Stand der Bluetooth-Tastatur: "connected", "known" (gekoppelt, nicht verbunden) oder "". */
        @JavascriptInterface
        public String btState() { BtKeyboard b = bt; return b != null && b.connected() ? "connected" : b != null && b.bare() ? "redo" : getSharedPreferences("btkeyboard", MODE_PRIVATE).contains("host") ? "known" : ""; }

        private final Runnable sleepAgain = () -> getWindow().clearFlags(android.view.WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);

        /** Solange der Fernseher sich verbinden soll: Bildschirm anlassen und Tastatur auch dann angemeldet halten, wenn die App nicht vorn ist. */
        private void awake(boolean on) {
            View v = getWindow().getDecorView();
            v.removeCallbacks(sleepAgain);
            if (on) runOnUiThread(() -> getWindow().addFlags(android.view.WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON));
            v.postDelayed(sleepAgain, on ? BtKeyboard.WAIT_MS : 0);
            try { if (on) BtService.start(MainActivity.this); else BtService.stop(MainActivity.this); }
            catch (RuntimeException e) { if (bt != null) bt.note("Dienst: " + e.getClass().getSimpleName()); }      // ohne ihn geht es, solange die App vorn bleibt
        }

        /** Nach dem Dialog „Handy sichtbar machen“ wieder anmelden, falls Android die Tastatur dabei abgemeldet hat. */
        void btResume() {
            BtKeyboard b = bt;
            if (b != null) b.note("App vorn");
            if (b != null && b.pairing()) btWorker.execute(() -> { try { Thread.sleep(800); b.start(); } catch (Exception e) { /* steht in der Diagnose */ } });
        }

        void btPause() {
            BtKeyboard b = bt;
            if (b != null) b.note("App im Hintergrund");
            if (b != null && !b.pairing()) b.pause();
        }

        void shutdown() {
            worker.shutdown();
            btWorker.execute(() -> { if (bt != null) bt.close(); });
            btWorker.shutdown();
        }

        private synchronized TvRemote remote() throws Exception {
            if (remote == null) {
                TvIdentity id = TvIdentity.load(getFilesDir());
                remote = new TvRemote(id.factory, id.publicKey, 6467, 6466);
            }
            return remote;
        }

        private String fail(Exception e) {
            String m = String.valueOf(e.getMessage());
            if (m.startsWith("AUTH:")) return "ERR:auth";
            if (m.startsWith("CODE:")) return "ERR:code:" + m.substring(5);
            if (e instanceof javax.net.ssl.SSLException || e instanceof java.io.EOFException) return "ERR:auth";
            if (e instanceof java.net.SocketException || e instanceof java.net.SocketTimeoutException || e instanceof java.net.UnknownHostException) return "ERR:net";
            return "ERR:other:" + m;
        }

        @JavascriptInterface
        public String pairStart(String ip) {
            if (!lan(ip)) return "ERR:ip";
            try { remote().pairStart(ip, "Finglongerer"); return "ok"; } catch (Exception e) { return fail(e); }
        }

        @JavascriptInterface
        public String pairFinish(String code) {
            try { remote().pairFinish(code); return "ok"; } catch (Exception e) { return fail(e); }
        }

        private String connect(String ip) {
            if (!lan(ip)) return "ERR:ip";
            try { remote().connect(ip); return "ok"; } catch (Exception e) { return fail(e); }
        }

        private String key(String ip, int code) {
            if (!lan(ip)) return "ERR:ip";
            if (code < 1 || code > 400) return "ERR:other:Taste";
            try { remote().key(ip, code); return "ok"; } catch (Exception e) { return fail(e); }
        }

        private String keyd(String ip, int code, int dir) {
            if (!lan(ip)) return "ERR:ip";
            if (code < 1 || code > 400 || dir < 1 || dir > 3) return "ERR:other:Taste";
            try { remote().keyDir(ip, code, dir); return "ok"; } catch (Exception e) { return fail(e); }
        }

        private volatile Thread voiceThread;
        private volatile boolean voiceRun;

        /** Sprachsuche: on = Mikrofon aufnehmen und an den Fernseher senden (höchstens 20 s), off = beenden. */
        @JavascriptInterface
        public synchronized String voice(String ip, boolean on) {
            if (!lan(ip)) return "ERR:ip";
            if (!on) {
                voiceRun = false;
                Thread t = voiceThread;
                if (t != null) { try { t.join(1500); } catch (InterruptedException e) { Thread.currentThread().interrupt(); } }
                return "ok";
            }
            if (voiceThread != null) return "ok";
            if (checkSelfPermission(Manifest.permission.RECORD_AUDIO) != PackageManager.PERMISSION_GRANTED) {
                runOnUiThread(() -> requestPermissions(new String[]{Manifest.permission.RECORD_AUDIO}, 77));
                return "ERR:mic";
            }
            try {
                final TvRemote r = remote();         // einmal holen: remote() ist synchronisiert, der Aufnahme-Thread darf die Sperre nicht brauchen
                final int id = r.voiceStart(ip);
                voiceRun = true;
                Thread t = new Thread(() -> {
                    AudioRecord rec = null;
                    try {
                        int min = AudioRecord.getMinBufferSize(8000, AudioFormat.CHANNEL_IN_MONO, AudioFormat.ENCODING_PCM_16BIT);
                        rec = new AudioRecord(MediaRecorder.AudioSource.VOICE_RECOGNITION, 8000, AudioFormat.CHANNEL_IN_MONO, AudioFormat.ENCODING_PCM_16BIT, Math.max(min, 16384));
                        rec.startRecording();
                        byte[] buf = new byte[8192];
                        long end = System.currentTimeMillis() + 20000;
                        while (voiceRun && System.currentTimeMillis() < end) {
                            int got = 0;
                            while (got < buf.length && voiceRun) {
                                int n = rec.read(buf, got, buf.length - got);
                                if (n <= 0) break;
                                got += n;
                            }
                            if (got > 0) r.voiceChunk(ip, id, buf, got);
                            if (got < buf.length) break;
                        }
                    } catch (Exception e) {
                        /* Verbindung weg: Sitzung endet */
                    } finally {
                        if (rec != null) { try { rec.stop(); } catch (Exception e) { /* egal */ } rec.release(); }
                        try { r.voiceEnd(ip, id); } catch (Exception e) { /* egal */ }
                        voiceRun = false;
                        voiceThread = null;
                    }
                }, "tv-voice");
                voiceThread = t;
                t.start();
                return "ok";
            } catch (Exception e) {
                return fail(e);
            }
        }

        private String text(String ip, String text) {
            if (!lan(ip)) return "ERR:ip";
            if (text == null || text.length() > 200) return "ERR:other:Text";
            try { return remote().text(ip, text) ? "ok" : "nofield"; } catch (Exception e) { return fail(e); }
        }

        /** Kopplungs-Identität (Schlüssel + Zertifikat) für die Sicherung: JSON mit Base64, leer wenn es noch keine gibt. */
        @JavascriptInterface
        public synchronized String identityExport() {
            try {
                java.io.File k = new java.io.File(getFilesDir(), "tv-client.key"), c = new java.io.File(getFilesDir(), "tv-client.crt");
                if (!k.isFile() || !c.isFile()) return "";
                String kb = android.util.Base64.encodeToString(TvIdentity.readAll(k), android.util.Base64.NO_WRAP);
                String cb = android.util.Base64.encodeToString(TvIdentity.readAll(c), android.util.Base64.NO_WRAP);
                return "{\"key\":\"" + kb + "\",\"crt\":\"" + cb + "\"}";
            } catch (Exception e) { return ""; }
        }

        /** Gesicherte Identität einspielen (der Fernseher bleibt gekoppelt). Antwort "ok" oder "ERR". */
        @JavascriptInterface
        public synchronized String identityImport(String json) {
            if (json == null || json.length() > 20000) return "ERR";
            java.io.File k = new java.io.File(getFilesDir(), "tv-client.key"), c = new java.io.File(getFilesDir(), "tv-client.crt");
            java.io.File dir = new java.io.File(getCacheDir(), "tvid-check");
            try {
                java.util.regex.Matcher mk = java.util.regex.Pattern.compile("\"key\"\\s*:\\s*\"([A-Za-z0-9+/=]+)\"").matcher(json);
                java.util.regex.Matcher mc = java.util.regex.Pattern.compile("\"crt\"\\s*:\\s*\"([A-Za-z0-9+/=]+)\"").matcher(json);
                if (!mk.find() || !mc.find()) return "ERR";
                byte[] kb = android.util.Base64.decode(mk.group(1), android.util.Base64.DEFAULT), cb = android.util.Base64.decode(mc.group(1), android.util.Base64.DEFAULT);
                dir.mkdirs();
                TvIdentity.writeAll(new java.io.File(dir, "tv-client.key"), kb);
                TvIdentity.writeAll(new java.io.File(dir, "tv-client.crt"), cb);
                TvIdentity.load(dir);
                // load() legt bei unbrauchbaren Dateien stillschweigend neue an: nur übernehmen, wenn sie unverändert sind
                if (!java.util.Arrays.equals(kb, TvIdentity.readAll(new java.io.File(dir, "tv-client.key")))) return "ERR";
                TvIdentity.writeAll(k, kb);
                TvIdentity.writeAll(c, cb);
                if (remote != null) remote.disconnect();
                remote = null;                              // beim nächsten Zugriff mit der neuen Identität verbinden
                return "ok";
            } catch (Exception e) { return "ERR"; }
            finally { TvIdentity.delete(dir); dir.delete(); }      // privater Schlüssel darf nicht im Zwischenspeicher liegen bleiben
        }

        /** Letzte Texteingabe-Nachrichten des Fernsehers (Diagnose). */
        @JavascriptInterface
        public String imeLog() {
            String st = "";
            try { st = remote().status(); } catch (Exception e) { /* noch keine Identität */ }
            return st + (bt == null ? "" : bt.logText()) + TvRemote.logText();
        }

        /** Zeichen im Eingabefeld des Fernsehers löschen; arg = "Anzahl,Länge des gesendeten Textes". */
        private String del(String ip, String arg) {
            if (!lan(ip)) return "ERR:ip";
            if (!arg.matches("^\\d{1,3},\\d{1,3}$")) return "ERR:other:Text";
            String[] a = arg.split(",");
            try { return remote().delete(ip, Integer.parseInt(a[0]), Integer.parseInt(a[1])) ? "ok" : "nofield"; } catch (Exception e) { return fail(e); }
        }

        private String power(String ip, boolean on) {
            if (!lan(ip)) return "ERR:ip";
            try { remote().power(ip, on); return "ok"; } catch (Exception e) { return fail(e); }
        }

        /** Name und MAC-Adresse des zuletzt gekoppelten Fernsehers ("name TAB mac"). */
        @JavascriptInterface
        public String lastInfo() {
            try { return remote().lastName() + "\t" + remote().lastMac(); } catch (Exception e) { return "\t"; }
        }

        @JavascriptInterface
        public String wake(String mac) {
            try { TvRemote.wakeOnLan(mac); return "ok"; } catch (Exception e) { return fail(e); }
        }

        /** Sucht Fernseher im Heimnetz. prefix = "192.168.1" oder leer (dann das Netz des Handys). Antwort: Zeilen "ip TAB name TAB mac" oder ERR. */
        @JavascriptInterface
        public String scan(String prefix) {
            try {
                String p = prefix == null ? "" : prefix.trim();
                if (p.isEmpty()) p = TvScan.localPrefix();
                if (!p.matches("^(10|192\\.168|172\\.(1[6-9]|2\\d|3[01]))\\.\\d{1,3}(\\.\\d{1,3})?$") || p.split("\\.").length != 3) return "ERR:ip";
                TvIdentity id = TvIdentity.load(getFilesDir());
                return String.join("\n", TvScan.scan(id.factory, p, 6467));
            } catch (Exception e) { return fail(e); }
        }

        @JavascriptInterface
        public String launch(String ip, String link) {
            if (!lan(ip)) return "ERR:ip";
            if (link == null || !link.matches("^[A-Za-z][A-Za-z0-9+.-]*://[^\\s<>\"']{0,300}$")) return "ERR:other:Link";
            try { remote().launch(ip, link); return "ok"; } catch (Exception e) { return fail(e); }
        }
    }

    /**
     * Home Assistant: zweites WebView über dem Platzhalter des dritten Reiters (Ort in CSS-Pixeln).
     * Eigener Cookie-/Speicherbereich, bleibt angemeldet, keine Frame-Sperre. Hat selbst keine JS-Brücken;
     * Links auf andere Rechner öffnen im Browser des Handys.
     */
    private HaBridge haBridge;
    private TvBridge tvBridge;

    public class HaBridge {
        private WebView web;
        private String base;
        private String host;
        private volatile boolean canBack;
        private volatile boolean shown;
        private boolean cleanOn;
        /** Blendet in der Home-Assistant-Oberfläche Seitenleiste und obere Leiste aus (Stile in die offenen Shadow-Roots). */
        private static final String CLEAN_JS = "(function(){if(window.__fglClean)return;window.__fglClean=true;var css={main:\":host{--mdc-drawer-width:0px!important}ha-sidebar{display:none!important}\",root:\":host{--header-height:0px!important}.header,.toolbar{display:none!important}#view{min-height:100vh!important;padding-top:0!important}\"};function add(r,k){if(!r||r.querySelector('style[data-fgl=\"'+k+'\"]'))return;var s=document.createElement(\"style\");s.setAttribute(\"data-fgl\",k);s.textContent=css[k];r.appendChild(s)}function sr(e){return e&&e.shadowRoot}function tick(){if(document.hidden)return;var h=document.querySelector(\"home-assistant\"),m=sr(h)&&sr(h).querySelector(\"home-assistant-main\"),ms=sr(m);if(!ms)return;add(ms,\"main\");var p=ms.querySelector(\"ha-panel-lovelace\"),ps=sr(p),r=ps&&ps.querySelector(\"hui-root\");add(sr(r),\"root\")}tick();setInterval(tick,700)})();";

        private boolean valid(String url) {
            return url != null && url.length() < 300 && url.matches("^https?://[^\\s/$.?#][^\\s]*$");
        }

        @JavascriptInterface
        public String show(String url, double x, double y, double w, double h, boolean clean) {
            if (!valid(url)) return "ERR:url";
            final float d = getResources().getDisplayMetrics().density;
            final int px = Math.round((float) x * d), py = Math.round((float) y * d);
            final int pw = Math.max(1, Math.round((float) w * d)), ph = Math.max(1, Math.round((float) h * d));
            runOnUiThread(() -> {
                final boolean load = web == null || !url.equals(base) || clean != cleanOn;
                if (load) {
                    release();          // andere Seite: frische Ansicht, damit Zurück nicht in die vorige Seite führt (Anmeldung bleibt, sie liegt im gemeinsamen Speicher)
                    create();
                }
                CoordinatorLayout.LayoutParams lp = new CoordinatorLayout.LayoutParams(pw, ph);
                lp.leftMargin = px;
                lp.topMargin = py;
                web.setLayoutParams(lp);
                if (load) {
                    base = url;
                    cleanOn = clean;
                    host = Uri.parse(url).getHost();
                    canBack = false;
                    web.loadUrl(url);
                }
                web.setVisibility(View.VISIBLE);
                web.onResume();
                shown = true;
            });
            return "ok";
        }

        @JavascriptInterface
        public void hide() {
            shown = false;
            runOnUiThread(() -> { if (web != null) { web.setVisibility(View.GONE); web.onPause(); } });
        }

        /** App im Hintergrund bzw. wieder vorn: das Dashboard mit anhalten. */
        void active(boolean on) {
            if (web == null || !shown) return;
            if (on) web.onResume(); else web.onPause();
        }

        /** Beim Beenden der Activity: das zweite WebView freigeben. */
        void release() {
            if (web == null) return;
            web.stopLoading();
            if (web.getParent() instanceof ViewGroup) ((ViewGroup) web.getParent()).removeView(web);
            web.destroy();
            web = null;
        }

        /** true, wenn das Dashboard sichtbar ist und eine Seite zurückgegangen wurde. */
        @JavascriptInterface
        public boolean back() {
            if (!shown || !canBack) return false;
            runOnUiThread(() -> { if (web != null && web.canGoBack()) web.goBack(); });
            return true;
        }

        private void create() {
            web = new WebView(MainActivity.this);
            web.setBackgroundColor(0xFF14161A);
            WebSettings st = web.getSettings();
            st.setJavaScriptEnabled(true);
            st.setDomStorageEnabled(true);
            st.setAllowFileAccess(false);
            st.setAllowContentAccess(false);
            st.setMixedContentMode(WebSettings.MIXED_CONTENT_COMPATIBILITY_MODE);
            CookieManager.getInstance().setAcceptCookie(true);
            web.setWebViewClient(new WebViewClient() {
                @Override
                public boolean shouldOverrideUrlLoading(WebView v, WebResourceRequest r) {
                    if (!r.isForMainFrame()) return false;      // eingebettete Seiten im Dashboard (Webseiten-Karte) dort lassen
                    Uri u = r.getUrl();
                    String sc = u.getScheme();
                    if (("http".equals(sc) || "https".equals(sc)) && host != null && host.equalsIgnoreCase(u.getHost())) return false;
                    try { startActivity(new Intent(Intent.ACTION_VIEW, u)); } catch (Exception e) { /* kein Browser */ }
                    return true;
                }

                /** Darstellungsprozess abgestürzt oder vom System beendet: Ansicht neu anlegen statt die ganze App mitzureißen. */
                @Override
                public boolean onRenderProcessGone(WebView v, android.webkit.RenderProcessGoneDetail d) {
                    if (v != web) return true;      // schon ersetzte Ansicht; false würde die App beenden
                    release();
                    base = null;
                    canBack = false;
                    if (shown) getBridge().getWebView().evaluateJavascript("window.haSync&&haSync()", null);
                    return true;
                }

                @Override
                public void onPageFinished(WebView v, String url) {
                    String h = Uri.parse(String.valueOf(url)).getHost();
                    if (cleanOn && host != null && host.equalsIgnoreCase(h)) v.evaluateJavascript(CLEAN_JS, null);
                }

                @Override
                public void doUpdateVisitedHistory(WebView v, String url, boolean isReload) {
                    canBack = v.canGoBack();
                }

                @Override
                public void onReceivedError(WebView v, WebResourceRequest r, WebResourceError e) {
                    if (!r.isForMainFrame()) return;
                    String msg = TextUtils.htmlEncode(String.valueOf(e.getDescription()));
                    String link = TextUtils.htmlEncode(String.valueOf(base));
                    v.loadDataWithBaseURL(null, "<html><body style=\"background:#14161a;color:#e8eaed;font:16px sans-serif;padding:24px\"><p>" + msg + "</p><p><a style=\"color:#18bcf2\" href=\"" + link + "\">&#8635;</a></p></body></html>", "text/html", "utf-8", null);
                }
            });
            ((ViewGroup) getBridge().getWebView().getParent()).addView(web);
        }
    }

    @Override
    public void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        getBridge().getWebView().addJavascriptInterface(new ShareBridge(), "STShare");
        getBridge().getWebView().addJavascriptInterface(new TcpBridge(), "STTcp");
        getBridge().getWebView().addJavascriptInterface(new DeviceBridge(), "STDevice");
        getBridge().getWebView().addJavascriptInterface((tvBridge = new TvBridge()), "STTv");
        getBridge().getWebView().addJavascriptInterface((haBridge = new HaBridge()), "STHa");
        remember(getIntent());
        java.io.File[] old = new java.io.File(getCacheDir(), "export").listFiles();      // geteilte Sicherungen (mit Token) nicht liegen lassen
        if (old != null && savedInstanceState == null) for (java.io.File f : old) f.delete();
        // Zurück schließt zuerst Unterfenster (Einstellungen, aufgeklappte Bereiche); erst ohne offenes Fenster verlässt es die App
        getOnBackPressedDispatcher().addCallback(this, new OnBackPressedCallback(true) {
            @Override
            public void handleOnBackPressed() {
                getBridge().getWebView().evaluateJavascript("window.STBack ? window.STBack() : false", v -> {
                    if (!"true".equals(v)) {
                        setEnabled(false);
                        getOnBackPressedDispatcher().onBackPressed();
                        setEnabled(true);      // ab Android 12 geht die App nur in den Hintergrund: Zurück muss danach wieder Fenster schließen
                    }
                });
            }
        });
    }

    @Override
    public void onPause() {
        super.onPause();
        if (haBridge != null) haBridge.active(false);
    }

    @Override
    public void onResume() {
        super.onResume();
        if (haBridge != null) haBridge.active(true);
        if (tvBridge != null) tvBridge.btResume();
    }

    @Override
    public void onStop() {
        super.onStop();
        if (tvBridge != null) tvBridge.btPause();
    }

    @Override
    public void onDestroy() {
        if (haBridge != null) haBridge.release();
        if (tvBridge != null) tvBridge.shutdown();
        super.onDestroy();
    }

    @Override
    protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        setIntent(intent);
        remember(intent);
    }

    private void remember(Intent intent) {
        if (intent == null || !Intent.ACTION_SEND.equals(intent.getAction())) return;
        String text = intent.getStringExtra(Intent.EXTRA_TEXT);
        if (text != null && text.length() > 0 && text.length() < 4000) shared = text;
    }
}
