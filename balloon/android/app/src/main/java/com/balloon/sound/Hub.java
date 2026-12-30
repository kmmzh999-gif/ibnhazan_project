package com.balloon.sound;

import android.annotation.SuppressLint;
import android.bluetooth.*;
import android.bluetooth.le.*;
import android.content.Context;
import android.os.Handler;
import android.os.Looper;
import android.os.ParcelUuid;
import java.nio.charset.StandardCharsets;
import java.util.Collections;
import java.util.UUID;

/** الاتصال بسبايك برايم عبر بروتوكول Pybricks. */
@SuppressLint("MissingPermission")
class Hub {
    private static final UUID SERVICE = UUID.fromString("c5f50001-8280-46da-89f4-6d8031e4aeef");
    private static final UUID CONTROL = UUID.fromString("c5f50002-8280-46da-89f4-6d8031e4aeef");
    private static final UUID CCCD = UUID.fromString("00002902-0000-1000-8000-00805f9b34fb");

    private final MainActivity app;
    private final Handler ui = new Handler(Looper.getMainLooper());
    private BluetoothLeScanner scanner;
    private BluetoothGatt gatt;
    private BluetoothGattCharacteristic control;
    private boolean ready, busy;
    private Integer sent, wanted, writing;

    Hub(MainActivity app) { this.app = app; }

    private final Runnable timeout = this::notFound;

    private void notFound() { close(); app.js("onBle", "notfound"); }

    void connect() {
        close();
        BluetoothAdapter a = ((BluetoothManager) app.getSystemService(Context.BLUETOOTH_SERVICE)).getAdapter();
        if (a == null || !a.isEnabled()) { app.js("onBle", "off"); return; }
        scanner = a.getBluetoothLeScanner();
        if (scanner == null) { app.js("onBle", "off"); return; }
        app.js("onBle", "scanning");
        scanner.startScan(
            Collections.singletonList(new ScanFilter.Builder().setServiceUuid(new ParcelUuid(SERVICE)).build()),
            new ScanSettings.Builder().setScanMode(ScanSettings.SCAN_MODE_LOW_LATENCY).build(), found);
        ui.postDelayed(timeout, 20000);
    }

    private final ScanCallback found = new ScanCallback() {
        @Override public void onScanResult(int type, ScanResult r) {
            ui.post(() -> {
                if (scanner == null || gatt != null) return;
                stopScan();
                app.js("onBle", "connecting");
                gatt = r.getDevice().connectGatt(app, false, callback, BluetoothDevice.TRANSPORT_LE);
            });
        }
        @Override public void onScanFailed(int code) {
            ui.post(() -> { close(); app.js("onBle", "failed"); });
        }
    };

    private void stopScan() {
        if (scanner != null) try { scanner.stopScan(found); } catch (RuntimeException ignored) { }
        scanner = null;
    }

    void close() {
        ui.removeCallbacks(timeout);
        stopScan();
        if (gatt != null) { gatt.disconnect(); gatt.close(); }
        gatt = null; control = null; ready = busy = false; sent = wanted = writing = null;
    }

    private void fail(BluetoothGatt g, String state) {
        if (g != gatt) return;                    // رد متأخر من اتصال قديم
        close();
        app.js("onBle", state);
    }

    private final BluetoothGattCallback callback = new BluetoothGattCallback() {
        @Override public void onConnectionStateChange(BluetoothGatt g, int status, int state) {
            ui.post(() -> {
                if (g != gatt) return;
                if (state == BluetoothProfile.STATE_CONNECTED) g.discoverServices();
                else if (state == BluetoothProfile.STATE_DISCONNECTED) fail(g, "lost");
            });
        }
        @Override public void onServicesDiscovered(BluetoothGatt g, int status) {
            ui.post(() -> {
                if (g != gatt) return;
                BluetoothGattService s = g.getService(SERVICE);
                control = s == null ? null : s.getCharacteristic(CONTROL);
                BluetoothGattDescriptor d = control == null ? null : control.getDescriptor(CCCD);
                if (d == null) { fail(g, "failed"); return; }
                g.setCharacteristicNotification(control, true);
                d.setValue(BluetoothGattDescriptor.ENABLE_NOTIFICATION_VALUE);
                if (!g.writeDescriptor(d)) fail(g, "failed");
            });
        }
        @Override public void onDescriptorWrite(BluetoothGatt g, BluetoothGattDescriptor d, int status) {
            ui.post(() -> {
                if (g != gatt) return;
                if (status != BluetoothGatt.GATT_SUCCESS) { fail(g, "failed"); return; }
                ui.removeCallbacks(timeout);
                if (!ready) app.js("onBle", "press");
            });
        }
        @Override public void onCharacteristicChanged(BluetoothGatt g, BluetoothGattCharacteristic c) {
            byte[] v = c.getValue().clone();
            ui.post(() -> { if (g == gatt) event(v); });
        }
        @Override public void onCharacteristicWrite(BluetoothGatt g, BluetoothGattCharacteristic c, int status) {
            ui.post(() -> {
                if (g != gatt) return;
                busy = false;
                if (status == BluetoothGatt.GATT_SUCCESS) { sent = writing; push(); }
                else ui.postDelayed(Hub.this::push, 300);
            });
        }
    };

    private void event(byte[] v) {
        if (v.length >= 5 && v[0] == 0) setReady((v[1] & 64) != 0);     // حالة البرنامج
        if (v.length > 1 && v[0] == 1
            && new String(v, 1, v.length - 1, StandardCharsets.UTF_8).contains("rdy")) setReady(true);
    }

    private void setReady(boolean r) {
        if (r == ready) return;
        ready = r;
        sent = null;
        app.js("onBle", r ? "ready" : "press");
        push();
    }

    void angle(int a) { wanted = a; push(); }

    private void push() {
        if (gatt == null || !ready || busy || wanted == null || wanted.equals(sent)) return;
        byte[] t = (wanted + "\n").getBytes(StandardCharsets.US_ASCII), m = new byte[t.length + 1];
        m[0] = 6;                                 // أمر الكتابة إلى stdin
        System.arraycopy(t, 0, m, 1, t.length);
        control.setWriteType(BluetoothGattCharacteristic.WRITE_TYPE_DEFAULT);
        control.setValue(m);
        writing = wanted;
        busy = gatt.writeCharacteristic(control);
        if (!busy) ui.postDelayed(this::push, 300);
    }
}
