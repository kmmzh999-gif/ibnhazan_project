package com.balloon.sound;

import android.net.Uri;
import android.os.Handler;
import android.os.Looper;
import android.view.TextureView;
import androidx.annotation.OptIn;
import androidx.media3.common.MediaItem;
import androidx.media3.common.PlaybackException;
import androidx.media3.common.Player;
import androidx.media3.common.util.UnstableApi;
import androidx.media3.exoplayer.DefaultLoadControl;
import androidx.media3.exoplayer.ExoPlayer;
import androidx.media3.exoplayer.rtsp.RtspMediaSource;

/** بث الكاميرا من الشبكة المحلية (RTSP) دون المرور بالإنترنت. */
@OptIn(markerClass = UnstableApi.class)
class Camera {
    private final MainActivity app;
    private final TextureView view;
    private final Handler ui = new Handler(Looper.getMainLooper());
    private ExoPlayer player;
    private String url;

    Camera(MainActivity app, TextureView view) { this.app = app; this.view = view; }

    void start(String ip, String user, String pass, String path) {
        start("rtsp://" + Uri.encode(user) + ":" + Uri.encode(pass) + "@" + ip + ":554/" + path);
    }

    private void start(String url) {
        stop();
        this.url = url;
        app.js("onCam", "connecting");
        player = new ExoPlayer.Builder(app)
            .setLoadControl(new DefaultLoadControl.Builder().setBufferDurationsMs(500, 2000, 250, 500).build())
            .build();
        player.setVideoTextureView(view);
        player.setVolume(0);                      // كي لا يلتقط المايكان صوت البث
        player.addListener(new Player.Listener() {
            @Override public void onRenderedFirstFrame() { app.js("onCam", "live"); }
            @Override public void onPlayerError(PlaybackException e) {
                app.js("onCam", "error", e.getErrorCodeName());
                ui.post(Camera.this::stop);
            }
            @Override public void onPlaybackStateChanged(int s) {
                if (s == Player.STATE_ENDED) { app.js("onCam", "error", "ENDED"); ui.post(Camera.this::stop); }
            }
        });
        player.setMediaSource(new RtspMediaSource.Factory().setForceUseRtpTcp(true)
            .createMediaSource(MediaItem.fromUri(url)));
        player.setPlayWhenReady(true);
        player.prepare();
    }

    void stop() {
        if (player != null) player.release();
        player = null;
    }

    boolean playing() { return player != null; }
    void resume() { if (url != null) start(url); }
}
