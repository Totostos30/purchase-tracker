import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'ru.anton.sdacha',
  appName: 'Сдача',
  webDir: 'dist',
  plugins: {
    // Запросы в ФНС идут из нативного слоя: у их API нет CORS-заголовков
    CapacitorHttp: { enabled: true },
  }
};

export default config;
