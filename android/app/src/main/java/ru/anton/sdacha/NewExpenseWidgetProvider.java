package ru.anton.sdacha;

import android.app.PendingIntent;
import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProvider;
import android.appwidget.AppWidgetProviderInfo;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.widget.RemoteViews;

/**
 * Виджет 1×1 «Новая трата»: иконка приложения и плюс поверх неё.
 *
 * Композиция считается от реального размера клетки: берём options виджета,
 * выравниваем квадрат по центру клетки через setViewPadding — поэтому виджет
 * не съезжает вниз на лаунчерах с высокими рядами.
 */
public class NewExpenseWidgetProvider extends AppWidgetProvider {

    @Override
    public void onUpdate(Context context, AppWidgetManager manager, int[] appWidgetIds) {
        for (int widgetId : appWidgetIds) {
            manager.updateAppWidget(widgetId, buildViews(context, manager, widgetId));
        }
        publishPreview(context);
    }

    /** Клетка изменилась (поворот, другой лаунчер) — пересчитываем отступы */
    @Override
    public void onAppWidgetOptionsChanged(Context context, AppWidgetManager manager, int widgetId, Bundle newOptions) {
        manager.updateAppWidget(widgetId, buildViews(context, manager, widgetId));
    }

    private RemoteViews buildViews(Context context, AppWidgetManager manager, int widgetId) {
        RemoteViews views = new RemoteViews(context.getPackageName(), R.layout.widget_new_expense);

        Intent intent = new Intent(context, MainActivity.class);
        intent.setAction(Intent.ACTION_VIEW);
        intent.setData(Uri.parse("sdacha://new"));
        intent.putExtra(AppLaunchPlugin.EXTRA_NEW_EXPENSE, true);
        intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_CLEAR_TOP);

        int flags = PendingIntent.FLAG_UPDATE_CURRENT;
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
            flags |= PendingIntent.FLAG_IMMUTABLE;
        }
        PendingIntent pending = PendingIntent.getActivity(context, widgetId, intent, flags);
        views.setOnClickPendingIntent(R.id.widget_root, pending);

        /* Центрируем квадратную картинку внутри клетки: отступы сверху/снизу и
           слева/справа считаются от фактических размеров клетки. */
        Bundle options = manager.getAppWidgetOptions(widgetId);
        int width = Math.min(
            options.getInt(AppWidgetManager.OPTION_APPWIDGET_MIN_WIDTH, 0),
            options.getInt(AppWidgetManager.OPTION_APPWIDGET_MAX_WIDTH, 0));
        int height = Math.min(
            options.getInt(AppWidgetManager.OPTION_APPWIDGET_MIN_HEIGHT, 0),
            options.getInt(AppWidgetManager.OPTION_APPWIDGET_MAX_HEIGHT, 0));

        if (width > 0 && height > 0) {
            int side = Math.min(width, height);
            int padX = Math.max(0, (width - side) / 2);
            int padY = Math.max(0, (height - side) / 2);
            views.setViewPadding(R.id.widget_root, padX, padY, padX, padY);
        }

        return views;
    }

    /**
     * Android 15+ показывает в списке виджетов превью, которое приложение
     * «пушит» само; без этого лаунчеры держат закэшированную старую картинку.
     */
    static void publishPreview(Context context) {
        if (Build.VERSION.SDK_INT < 35) return;
        try {
            AppWidgetManager manager = AppWidgetManager.getInstance(context);
            RemoteViews preview = new RemoteViews(context.getPackageName(), R.layout.widget_new_expense_preview);
            manager.setWidgetPreview(
                new ComponentName(context, NewExpenseWidgetProvider.class),
                AppWidgetProviderInfo.WIDGET_CATEGORY_HOME_SCREEN,
                preview);
        } catch (Throwable ignored) {
            // на прошивках без API 35 вызова нет — не критично
        }
    }
}
