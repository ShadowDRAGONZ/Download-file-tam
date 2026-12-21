package com.crimsonedge.game;

import android.content.Context;
import android.content.SharedPreferences;
import android.os.Bundle;
import android.view.WindowManager;
import androidx.core.view.WindowCompat;
import androidx.core.view.WindowInsetsCompat;
import androidx.core.view.WindowInsetsControllerCompat;
import com.getcapacitor.BridgeActivity;
import java.io.File;

public class MainActivity extends BridgeActivity {
    @Override
    protected void onCreate(Bundle savedInstanceState) {
        // Register native hardened OTA Self-Updater plugin before Bridge initialization
        registerPlugin(OtaUpdaterPlugin.class);
        super.onCreate(savedInstanceState);

        // Restore active verified OTA bundle if present
        restoreVerifiedOtaBundle();

        getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
        enableImmersiveMode();
    }

    private void restoreVerifiedOtaBundle() {
        try {
            SharedPreferences prefs = getSharedPreferences(OtaUpdaterPlugin.PREFS_NAME, Context.MODE_PRIVATE);
            String activePath = prefs.getString(OtaUpdaterPlugin.KEY_ACTIVE_PATH, null);
            if (activePath != null && !activePath.isEmpty()) {
                File dir = new File(activePath);
                File idx = new File(dir, "index.html");
                if (dir.isDirectory() && idx.isFile()) {
                    getBridge().setServerBasePath(dir.getCanonicalPath());
                } else {
                    prefs.edit().remove(OtaUpdaterPlugin.KEY_ACTIVE_PATH).apply();
                }
            }
        } catch (Exception ignored) {
            // Fall back safely to bundled APK web assets
        }
    }

    @Override
    public void onWindowFocusChanged(boolean hasFocus) {
        super.onWindowFocusChanged(hasFocus);
        if (hasFocus) {
            enableImmersiveMode();
        }
    }

    private void enableImmersiveMode() {
        WindowCompat.setDecorFitsSystemWindows(getWindow(), false);
        WindowInsetsControllerCompat controller =
            WindowCompat.getInsetsController(getWindow(), getWindow().getDecorView());
        if (controller != null) {
            controller.setSystemBarsBehavior(
                WindowInsetsControllerCompat.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE
            );
            controller.hide(WindowInsetsCompat.Type.systemBars());
        }
    }
}
