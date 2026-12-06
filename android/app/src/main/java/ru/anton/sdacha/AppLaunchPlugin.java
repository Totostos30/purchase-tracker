package ru.anton.sdacha;

import android.content.Intent;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

/**
 * Сообщает веб-части, что приложение открыли из виджета «Новая трата».
 * Надёжнее deep link: extra из Intent читается сразу, без ожидания событий URL.
 */
@CapacitorPlugin(name = "AppLaunch")
public class AppLaunchPlugin extends Plugin {

    public static final String EXTRA_NEW_EXPENSE = "ru.anton.sdacha.NEW_EXPENSE";

    @PluginMethod
    public void get(PluginCall call) {
        Intent intent = getActivity().getIntent();
        boolean fromWidget = false;
        if (intent != null) {
            fromWidget = intent.getBooleanExtra(EXTRA_NEW_EXPENSE, false);
            if (!fromWidget && intent.getData() != null) {
                String data = intent.getDataString();
                fromWidget = data != null && data.startsWith("sdacha://new");
            }
        }

        JSObject ret = new JSObject();
        ret.put("newExpense", fromWidget);
        call.resolve(ret);
    }
}
