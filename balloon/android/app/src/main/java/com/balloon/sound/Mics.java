package com.balloon.sound;

import android.annotation.SuppressLint;
import android.content.Context;
import android.media.*;
import android.os.Build;
import org.json.JSONArray;

/** يقيس شدة الصوت فقط. لا يحفظ الصوت ولا يرسله. */
@SuppressLint("MissingPermission")
class Mics {
    private static final int RATE = 48000, FRAMES = 4800;     // قراءة كل 0.1 ثانية
    private final MainActivity app;
    private final AudioManager am;
    private volatile Thread thread;

    Mics(MainActivity app) {
        this.app = app;
        am = (AudioManager) app.getSystemService(Context.AUDIO_SERVICE);
    }

    private static String name(AudioDeviceInfo d) {
        switch (d.getType()) {
            case AudioDeviceInfo.TYPE_BUILTIN_MIC: return "مايك الجهاز";
            case AudioDeviceInfo.TYPE_WIRED_HEADSET: return "سماعة المنفذ الدائري";
            case AudioDeviceInfo.TYPE_USB_DEVICE:
            case AudioDeviceInfo.TYPE_USB_HEADSET: return "USB: " + d.getProductName();
            default: return null;
        }
    }

    String devices() {
        JSONArray l = new JSONArray();
        for (AudioDeviceInfo d : am.getDevices(AudioManager.GET_DEVICES_INPUTS))
            if (name(d) != null) l.put(new JSONArray().put(d.getId())
                .put(name(d) + (Build.VERSION.SDK_INT < 28 || d.getAddress().isEmpty() ? "" : " (" + d.getAddress() + ")")));
        return l.toString();
    }

    private AudioRecord open(int id, boolean stereo) {
        AudioDeviceInfo dev = null;
        for (AudioDeviceInfo d : am.getDevices(AudioManager.GET_DEVICES_INPUTS)) if (d.getId() == id) dev = d;
        int ch = stereo ? AudioFormat.CHANNEL_IN_STEREO : AudioFormat.CHANNEL_IN_MONO;
        int src = "true".equals(am.getProperty(AudioManager.PROPERTY_SUPPORT_AUDIO_SOURCE_UNPROCESSED))
            ? MediaRecorder.AudioSource.UNPROCESSED : MediaRecorder.AudioSource.VOICE_RECOGNITION;
        AudioRecord r = null;
        try {
            int min = AudioRecord.getMinBufferSize(RATE, ch, AudioFormat.ENCODING_PCM_16BIT);
            if (min <= 0) return null;
            r = new AudioRecord(src, RATE, ch, AudioFormat.ENCODING_PCM_16BIT, Math.max(min, FRAMES * 8));
            if (r.getState() != AudioRecord.STATE_INITIALIZED) { r.release(); return null; }
            if (dev != null) r.setPreferredDevice(dev);
            r.startRecording();
            if (r.getRecordingState() == AudioRecord.RECORDSTATE_RECORDING) return r;
        } catch (RuntimeException ignored) { }
        if (r != null) r.release();
        return null;
    }

    boolean stop() {
        Thread t = thread;
        thread = null;
        if (t == null) return false;
        try { t.join(1000); } catch (InterruptedException ignored) { }
        return true;
    }

    void start(int left, int right) {
        stop();
        Thread t = new Thread(() -> run(left, right), "mics");
        thread = t;
        t.start();
    }

    private void run(int left, int right) {
        boolean two = left != right;
        AudioRecord a = open(left, !two), b = two ? open(right, false) : null;
        int ch = two ? 1 : 2;
        if (!two && a == null) { a = open(left, false); ch = 1; }
        try {
            if (a == null || (two && b == null)) { report(two ? "same" : "failed"); return; }
            short[] x = new short[FRAMES * ch], y = new short[FRAMES];
            boolean checked = false;
            while (thread == Thread.currentThread()) {
                int n = a.read(x, 0, x.length), m = two ? b.read(y, 0, y.length) : 0;
                if (n <= 0 || (two && m <= 0)) { report("lost"); return; }
                if (!checked) {                   // هل فتح أندرويد السماعتين فعلًا؟
                    checked = true;
                    AudioDeviceInfo p = a.getRoutedDevice(), q = two ? b.getRoutedDevice() : null;
                    if (two && (p == null || q == null || p.getId() == q.getId())) { report("same"); return; }
                    if (p != null && p.getId() != left) { report("same"); return; }
                    report(two ? "two" : ch == 2 ? "stereo" : "mono");
                }
                double l = db(x, n, 0, ch), r = two ? db(y, m, 0, 1) : db(x, n, ch - 1, ch);
                if (thread == Thread.currentThread()) app.js("onLevels", l, r);
            }
        } finally {
            if (a != null) a.release();
            if (b != null) b.release();
        }
    }

    private void report(String s) {
        if (thread != Thread.currentThread()) return;
        if (s.equals("same") || s.equals("failed") || s.equals("lost")) thread = null;
        app.js("onMicState", s);
    }

    private static double db(short[] v, int n, int from, int step) {
        double sum = 0, sq = 0;
        int c = 0;
        for (int i = from; i < n; i += step) { sum += v[i]; sq += (double) v[i] * v[i]; c++; }
        double mean = sum / c;
        return 10 * Math.log10((sq / c - mean * mean) / (32768.0 * 32768.0) + 1e-10);
    }
}
