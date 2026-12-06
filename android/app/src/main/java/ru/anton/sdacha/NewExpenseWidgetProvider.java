package ru.anton.sdacha;

import android.app.PendingIntent;
import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProvider;
import android.content.Context;
import android.content.Intent;
import android.net.Uri;
import android.widget.RemoteViews;

/**
 * Виджет 1×1 «Новая трата»: логотип и плюс.
 * Нажатие открывает приложение сразу на вводе покупки (deep link sdacha://new).
 */
public class NewExpenseWidgetProvider extends AppWidgetProvider {

    public static final String ACTION_NEW_EXPENSE = "ru.anton.sdacha.NEW_EXPENSE";

    @Override
    public void onUpdate(Context context, AppWidgetManager manager, int[] appWidgetIds) {
        for (int widgetId : appWidgetIds) {
            RemoteViews views = new RemoteViews(context.getPackageName(), R.layout.widget_new_expense);

            Intent intent = new Intent(Intent.ACTION_VIEW, Uri.parse("sdacha://new"));
            intent.setPackage(context.getPackageName());
            intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_CLEAR_TOP);

            int flags = PendingIntent.FLAG_UPDATE_CURRENT;
            if (android.os.Build.VERSION.SDK_INT >= android.os.Build.VERSION_CODES.M) {
                flags |= PendingIntent.FLAG_IMMUTABLE;
            }
            PendingIntent pending = PendingIntent.getActivity(context, widgetId, intent, flags);

            views.setOnClickPendingIntent(R.id.widget_root, pending);
            manager.updateAppWidget(widgetId, views);
        }
    }
}
