package ru.anton.sdacha;

import android.content.Intent;
import android.net.Uri;
import android.os.Build;
import android.os.Handler;
import android.os.Looper;
import android.provider.Settings;

import androidx.core.content.FileProvider;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

import java.io.File;

/**
 * Запуск системного установщика APK.
 *
 * Файл уже скачан приложением (Filesystem.downloadFile), здесь мы отдаём его
 * установщику через FileProvider. После открытия установщика приложение
 * закрывается: иначе WebView остаётся в памяти со старыми файлами, и после
 * обновления пользователь видит старую версию до перезапуска.
 */
@CapacitorPlugin(name = "ApkInstaller")
public class ApkInstallerPlugin extends Plugin {

    @PluginMethod
    public void canInstall(PluginCall call) {
        boolean allowed = true;
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            allowed = getContext().getPackageManager().canRequestPackageInstalls();
        }
        JSObject result = new JSObject();
        result.put("allowed", allowed);
        call.resolve(result);
    }

    @PluginMethod
    public void openSettings(PluginCall call) {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            Intent intent = new Intent(Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES);
            intent.setData(Uri.parse("package:" + getContext().getPackageName()));
            intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            getContext().startActivity(intent);
        }
        call.resolve();
    }

    @PluginMethod
    public void install(PluginCall call) {
        String path = call.getString("path");
        if (path == null || path.isEmpty()) {
            call.reject("Не указан путь к APK");
            return;
        }

        try {
            File file = new File(path);
            if (!file.exists()) {
                call.reject("Файл обновления не найден");
                return;
            }

            Uri uri = FileProvider.getUriForFile(
                getContext(),
                getContext().getPackageName() + ".fileprovider",
                file
            );

            Intent intent = new Intent(Intent.ACTION_VIEW);
            intent.setDataAndType(uri, "application/vnd.android.package-archive");
            intent.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
            intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            getContext().startActivity(intent);

            JSObject result = new JSObject();
            result.put("opened", true);
            call.resolve(result);

            // Даём установщику подняться и закрываем приложение:
            // следующий запуск должен читать уже новые файлы, а не кэш WebView
            boolean exitAfter = call.getBoolean("exitAfter", true) == Boolean.TRUE;
            if (exitAfter) {
                new Handler(Looper.getMainLooper()).postDelayed(() -> {
                    try {
                        getActivity().finishAndRemoveTask();
                    } catch (Throwable ignored) {
                        // активность уже закрыта
                    }
                    System.exit(0);
                }, 900);
            }
        } catch (Exception error) {
            call.reject("Не удалось открыть установщик: " + error.getMessage());
        }
    }
}
