package ru.anton.sdacha;

import android.os.Bundle;
import androidx.activity.EdgeToEdge;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        // Плагин сообщает веб-части, что запуск пришёл из виджета
        registerPlugin(AppLaunchPlugin.class);
        super.onCreate(savedInstanceState);
        EdgeToEdge.enable(this);

        // Android 15+: обновляем превью виджета в списке (лаунчеры кэшируют старое)
        NewExpenseWidgetProvider.publishPreview(getApplicationContext());
    }
}
