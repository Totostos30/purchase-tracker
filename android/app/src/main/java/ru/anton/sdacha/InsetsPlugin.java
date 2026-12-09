package ru.anton.sdacha;

import android.os.Build;

import androidx.core.graphics.Insets;
import androidx.core.view.ViewCompat;
import androidx.core.view.WindowInsetsCompat;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

/**
 * Высота системных панелей в CSS-пикселях.
 *
 * В Android WebView `env(safe-area-inset-top)` часто равен нулю, из-за этого
 * липкие плашки (месяц в истории) уезжают под часы и батарею. Отдаём реальные
 * отступы, а веб-часть кладёт их в переменные --safe-top / --safe-bottom.
 */
@CapacitorPlugin(name = "Insets")
public class InsetsPlugin extends Plugin {

    @PluginMethod
    public void get(PluginCall call) {
        float density = getContext().getResources().getDisplayMetrics().density;
        if (density <= 0) density = 1f;

        int top = 0;
        int bottom = 0;

        try {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
                WindowInsetsCompat insets = ViewCompat.getRootWindowInsets(getActivity().getWindow().getDecorView());
                if (insets != null) {
                    Insets systemBars = insets.getInsets(WindowInsetsCompat.Type.systemBars());
                    top = systemBars.top;
                    bottom = systemBars.bottom;
                }
            }
        } catch (Throwable ignored) {
            // на старых прошивках отступов нет — вернём нули
        }

        JSObject result = new JSObject();
        result.put("top", Math.round(top / density));
        result.put("bottom", Math.round(bottom / density));
        call.resolve(result);
    }
}
