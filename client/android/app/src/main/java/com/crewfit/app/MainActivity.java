package com.crewfit.app;

import com.getcapacitor.BridgeActivity;
import android.content.res.Configuration;
import android.graphics.Color;
import android.os.Build;
import android.os.Bundle;
import android.view.View;
import android.view.Window;
import androidx.core.graphics.ColorUtils;
import androidx.core.view.WindowCompat;
import androidx.core.view.WindowInsetsControllerCompat;

public class MainActivity extends BridgeActivity {
    private int systemBarColor = Color.rgb(245, 246, 245);

    @Override public void onCreate(Bundle savedInstanceState) {
        registerPlugin(CrewFitTrackingPlugin.class);
        registerPlugin(CrewFitSystemBarsPlugin.class);
        super.onCreate(savedInstanceState);
        applySystemBarColor();
        // SystemBars posts its initial theme style while BridgeActivity is loading.
        getWindow().getDecorView().post(this::applySystemBarColor);
    }

    @Override public void onResume() {
        super.onResume();
        applySystemBarColor();
    }

    @Override public void onConfigurationChanged(Configuration newConfig) {
        super.onConfigurationChanged(newConfig);
        // Capacitor SystemBars resets the decor background and icon style on configuration changes.
        applySystemBarColor();
    }

    void setSystemBarColor(int color) {
        systemBarColor = color;
        applySystemBarColor();
    }

    @SuppressWarnings("deprecation")
    private void applySystemBarColor() {
        Window window = getWindow();
        View decor = window.getDecorView();
        boolean darkIcons = ColorUtils.calculateContrast(Color.BLACK, systemBarColor)
            >= ColorUtils.calculateContrast(Color.WHITE, systemBarColor);

        // Keep Capacitor's native inset padding and keyboard handling. These reserved areas
        // expose the decor background beneath Android 15+'s transparent system bars.
        decor.setBackgroundColor(systemBarColor);
        window.setStatusBarColor(Build.VERSION.SDK_INT >= 35 ? Color.TRANSPARENT : systemBarColor);
        // Android 7 cannot show dark navigation icons; retain contrast there.
        int navigationColor = Build.VERSION.SDK_INT < 26 && darkIcons ? Color.BLACK : systemBarColor;
        window.setNavigationBarColor(Build.VERSION.SDK_INT >= 35 ? Color.TRANSPARENT : navigationColor);
        if (Build.VERSION.SDK_INT >= 28) window.setNavigationBarDividerColor(Color.TRANSPARENT);
        if (Build.VERSION.SDK_INT >= 29) {
            window.setStatusBarContrastEnforced(false);
            window.setNavigationBarContrastEnforced(false);
        }
        WindowInsetsControllerCompat controller = WindowCompat.getInsetsController(window, decor);
        controller.setAppearanceLightStatusBars(darkIcons);
        controller.setAppearanceLightNavigationBars(darkIcons);
    }
}
