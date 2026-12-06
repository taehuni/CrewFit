package com.crewfit.app;

import android.content.res.Configuration;
import android.graphics.Color;
import android.graphics.drawable.ColorDrawable;
import android.os.Build;
import android.view.View;
import androidx.core.view.WindowCompat;
import androidx.core.view.WindowInsetsControllerCompat;
import androidx.test.core.app.ActivityScenario;
import androidx.test.ext.junit.runners.AndroidJUnit4;
import org.junit.Test;
import org.junit.runner.RunWith;
import static org.junit.Assert.*;

/** Exercises the actual activity/decor while leaving native inset ownership with Capacitor. */
@RunWith(AndroidJUnit4.class)
public class SystemBarsInstrumentedTest {
    @Test public void darkAndLightScreensKeepInsetsAndSurviveConfigurationChanges() {
        try (ActivityScenario<MainActivity> scenario = ActivityScenario.launch(MainActivity.class)) {
            scenario.onActivity(activity -> {
                View decor = activity.getWindow().getDecorView();
                int[] padding = {decor.getPaddingLeft(), decor.getPaddingTop(), decor.getPaddingRight(), decor.getPaddingBottom()};
                activity.setSystemBarColor(Color.rgb(24, 46, 37));
                assertAppearance(activity, Color.rgb(24, 46, 37), false, padding);

                // Built-in SystemBars restores its theme on configuration changes. Our screen
                // color and icon contrast must still win after all plugin callbacks finish.
                Configuration configuration = new Configuration(activity.getResources().getConfiguration());
                activity.onConfigurationChanged(configuration);
                assertAppearance(activity, Color.rgb(24, 46, 37), false, padding);

                activity.setSystemBarColor(Color.rgb(245, 247, 244));
                assertAppearance(activity, Color.rgb(245, 247, 244), true, padding);
            });
        }
    }

    private void assertAppearance(MainActivity activity, int color, boolean darkIcons, int[] padding) {
        View decor = activity.getWindow().getDecorView();
        assertEquals(color, ((ColorDrawable) decor.getBackground()).getColor());
        assertArrayEquals(padding, new int[] {decor.getPaddingLeft(), decor.getPaddingTop(), decor.getPaddingRight(), decor.getPaddingBottom()});
        WindowInsetsControllerCompat controller = WindowCompat.getInsetsController(activity.getWindow(), decor);
        assertEquals(darkIcons, controller.isAppearanceLightStatusBars());
        if (Build.VERSION.SDK_INT >= 26) assertEquals(darkIcons, controller.isAppearanceLightNavigationBars());
        if (Build.VERSION.SDK_INT >= 29) {
            assertFalse(activity.getWindow().isStatusBarContrastEnforced());
            assertFalse(activity.getWindow().isNavigationBarContrastEnforced());
        }
    }
}
