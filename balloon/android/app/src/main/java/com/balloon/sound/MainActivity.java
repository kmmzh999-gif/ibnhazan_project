package com.balloon.sound;

import android.Manifest;
import android.app.Activity;
import android.content.pm.PackageManager;
import android.os.Build;
import android.os.Bundle;
import android.view.TextureView;
import android.view.ViewGroup;
import android.view.WindowInsets;
import android.view.WindowManager;
import android.webkit.JavascriptInterface;
import android.webkit.WebView;
import android.widget.FrameLayout;
import android.widget.LinearLayout;
import org.json.JSONObject;

/** الواجهة في assets/app.html، وهذا الملف يصلها بالمايك والبلوتوث. */
public class MainActivity extends Activity {
    private static final int ASK_MIC = 1, ASK_BLE = 2;
    private WebView web;
    private Hub hub;
    private Mics mics;
    private Camera camera;
    private FrameLayout video;
    private boolean resumeCam;
    private int left, right;

    @Override protected void onCreate(Bundle b) {
        super.onCreate(b);
        getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
        web = new WebView(this);
        web.getSettings().setJavaScriptEnabled(true);
        web.getSettings().setDomStorageEnabled(true);
        web.addJavascriptInterface(new Bridge(), "App");
        TextureView tv = new TextureView(this);
        video = new FrameLayout(this);
        video.addView(tv);
        video.setVisibility(ViewGroup.GONE);
        // الفيديو بنسبة 16:9 في الأعلى، بحد أقصى 45% من الشاشة، والتحكم تحته
        video.addOnLayoutChangeListener((v, l, t, r, b2, a, c, d, e) -> {
            int w = Math.min(r - l, (b2 - t) * 16 / 9);
            if (tv.getLayoutParams().width != w)
                v.post(() -> tv.setLayoutParams(new FrameLayout.LayoutParams(w, w * 9 / 16, android.view.Gravity.CENTER)));
        });
        LinearLayout root = new LinearLayout(this);
        root.setOrientation(LinearLayout.VERTICAL);
        root.addView(video, new LinearLayout.LayoutParams(-1, 0, 45));
        root.addView(web, new LinearLayout.LayoutParams(-1, 0, 55));
        root.setBackgroundColor(0xFF12202B);
        if (Build.VERSION.SDK_INT >= 35)          // المحتوى يمتد تحت أشرطة النظام في أندرويد 15+
            root.setOnApplyWindowInsetsListener((v, in) -> {
                android.graphics.Insets i = in.getInsets(WindowInsets.Type.systemBars()
                    | WindowInsets.Type.displayCutout() | WindowInsets.Type.ime());
                v.setPadding(i.left, i.top, i.right, i.bottom);
                return WindowInsets.CONSUMED;
            });
        setContentView(root);
        camera = new Camera(this, tv);
        hub = new Hub(this);
        mics = new Mics(this);
        web.loadUrl("file:///android_asset/app.html");
    }

    /** يستدعي دالة في الصفحة. يُستخدم من أي خيط. */
    void js(String fn, Object... args) {
        StringBuilder s = new StringBuilder(fn).append('(');
        for (int i = 0; i < args.length; i++) {
            if (i > 0) s.append(',');
            s.append(args[i] instanceof String ? JSONObject.quote((String) args[i]) : String.valueOf(args[i]));
        }
        String code = s.append(')').toString();
        runOnUiThread(() -> { if (web != null) web.evaluateJavascript(code, null); });
    }

    private boolean allowed(String... perms) {
        for (String p : perms)
            if (checkSelfPermission(p) != PackageManager.PERMISSION_GRANTED) return false;
        return true;
    }

    private static String[] blePerms() {
        return Build.VERSION.SDK_INT >= 31
            ? new String[]{Manifest.permission.BLUETOOTH_SCAN, Manifest.permission.BLUETOOTH_CONNECT}
            : new String[]{Manifest.permission.ACCESS_FINE_LOCATION, Manifest.permission.ACCESS_COARSE_LOCATION};
    }

    private void startMics() {
        if (allowed(Manifest.permission.RECORD_AUDIO)) mics.start(left, right);
        else requestPermissions(new String[]{Manifest.permission.RECORD_AUDIO}, ASK_MIC);
    }

    private void startBle() {
        if (allowed(blePerms())) hub.connect();
        else requestPermissions(blePerms(), ASK_BLE);
    }

    @Override public void onRequestPermissionsResult(int code, String[] p, int[] r) {
        boolean ok = r.length > 0;
        for (int x : r) ok &= x == PackageManager.PERMISSION_GRANTED;
        if (code == ASK_MIC) { if (ok) startMics(); else js("onMicState", "denied"); }
        if (code == ASK_BLE) { if (ok) startBle(); else js("onBle", "denied"); }
    }

    @Override protected void onStop() {       // أندرويد يمنع المايك في الخلفية
        super.onStop();
        if (mics.stop()) js("onMicState", "paused");
        resumeCam = camera.playing();
        camera.stop();
    }

    @Override protected void onStart() {
        super.onStart();
        if (resumeCam) camera.resume();
        resumeCam = false;
    }

    @Override protected void onDestroy() {
        mics.stop();
        camera.stop();
        hub.close();
        web.destroy();
        web = null;
        super.onDestroy();
    }

    private class Bridge {
        @JavascriptInterface public String devices() { return mics.devices(); }
        @JavascriptInterface public void startMics(int l, int r) {
            runOnUiThread(() -> { left = l; right = r; MainActivity.this.startMics(); });
        }
        @JavascriptInterface public void camera(String ip, String user, String pass, String path) {
            runOnUiThread(() -> { video.setVisibility(ViewGroup.VISIBLE); camera.start(ip, user, pass, path); });
        }
        @JavascriptInterface public void connect() { runOnUiThread(() -> startBle()); }
        @JavascriptInterface public void angle(int a) { runOnUiThread(() -> hub.angle(a)); }
    }
}
