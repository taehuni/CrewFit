package com.crewfit.app;

import android.graphics.Color;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

/** Colors the space reserved by Capacitor SystemBars without changing its inset policy. */
@CapacitorPlugin(name = "CrewFitSystemBars")
public final class CrewFitSystemBarsPlugin extends Plugin {
    @PluginMethod public void setColor(PluginCall call) {
        String color = call.getString("color");
        if (color == null || !color.matches("^#[0-9a-fA-F]{6}$")) {
            call.reject("System bar color must be an opaque #RRGGBB value.");
            return;
        }
        int parsed = Color.parseColor(color);
        getActivity().runOnUiThread(() -> {
            ((MainActivity) getActivity()).setSystemBarColor(parsed);
            call.resolve();
        });
    }
}
