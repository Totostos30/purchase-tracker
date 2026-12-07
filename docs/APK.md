# APK: сборка и обновления

Приложение «Сдача» собирается в APK через **Capacitor** (обёртка WebView):
`dist/` вшивается в APK, интерфейс и данные работают офлайн, база — IndexedDB внутри WebView.

## Что уже настроено

- `applicationId` — **`ru.anton.sdacha`** (менять нельзя: иначе Android будет считать это другим приложением и не даст обновиться);
- ключ подписи — `.keys/sdacha.jks`, пароли — `android/keystore.properties` (оба в `.gitignore`, **их нельзя терять**);
- версия — `package.json` → `scripts/set-android-version.mjs` → `android/version.properties` → `versionCode`/`versionName` в `build.gradle`;
- сборка — `npm run apk` → `release/sdacha-<версия>.apk`.

## Почему обновления «поверх» работают

Android установит APK на место старого, только если выполнены **три условия** (подтверждено [документацией](https://developer.android.com/studio/publish/versioning) и практикой):

1. `applicationId` совпадает;
2. APK подписан **тем же ключом**;
3. `versionCode` **больше**, чем у установленной версии.

Поэтому: тот же `.keys/sdacha.jks`, те же `keystore.properties`, и версия всегда выше.

## Релиз в три команды

```powershell
npm run bump        # 1.0.1 → 1.0.2 (versionCode 10001 → 10002)
npm run apk         # build → sync → подписанный APK в release/
adb install -r release/sdacha-1.0.2.apk
```

`adb install -r` = «replace», данные приложения (история, настройки, ключ ИИ) сохраняются.

## Первичная настройка машины (один раз)

Нужны JDK 21 и Android SDK (Capacitor 9 требует Java 21):

```powershell
# JDK 21
Invoke-WebRequest -UseBasicParsing `
  'https://api.adoptium.net/v3/binary/latest/21/ga/windows/x64/jdk/hotspot/normal/eclipse' `
  -OutFile .tools\jdk21.zip
Expand-Archive .tools\jdk21.zip .tools\jdk21-tmp
Move-Item (Get-ChildItem .tools\jdk21-tmp -Directory)[0].FullName .tools\jdk21

# Android SDK (cmdline-tools)
Invoke-WebRequest -UseBasicParsing `
  'https://dl.google.com/android/repository/commandlinetools-win-11076708_latest.zip' `
  -OutFile .tools\cmdline-tools.zip
Expand-Archive .tools\cmdline-tools.zip .tools\sdk-tmp
New-Item -ItemType Directory -Force .tools\android-sdk\cmdline-tools | Out-Null
Move-Item .tools\sdk-tmp\cmdline-tools .tools\android-sdk\cmdline-tools\latest

$env:JAVA_HOME = "$PWD\.tools\jdk21"
$env:ANDROID_HOME = "$PWD\.tools\android-sdk"
$env:PATH = "$env:JAVA_HOME\bin;$env:PATH"
'y' * 60 | .tools\android-sdk\cmdline-tools\latest\bin\sdkmanager.bat --licenses
.tools\android-sdk\cmdline-tools\latest\bin\sdkmanager.bat platform-tools "platforms;android-34" "build-tools;34.0.0"
```

`.tools/` в git не попадает — его можно поставить заново в любой момент.

## Ключ подписи

Создан один раз:

```powershell
& .tools\jdk21\bin\keytool.exe -genkeypair -v -keystore .keys\sdacha.jks -alias sdacha `
  -keyalg RSA -keysize 4096 -validity 10000 -storepass <пароль> -keypass <пароль> `
  -dname "CN=Sdacha, OU=Personal, O=Anton, L=Moscow, C=RU"
```

Проверить, что APK подписан нужным ключом:

```powershell
.tools\android-sdk\build-tools\34.0.0\apksigner.bat verify --print-certs release\sdacha-<версия>.apk
```

Отпечаток текущего ключа: `SHA-256 6e3e388a5657a653c298ecf3d15f09a3efefa49afd21c917bad1a58dbcac7b94`.

⚠️ Если потерять `.keys/sdacha.jks` и пароль — обновить установленное приложение будет невозможно,
придётся удалять его (и данные) или публиковать новый `applicationId`. Держите копию ключа в надёжном месте.

## Виджет «Новая трата»

Виджет 1×1 выглядит как иконка приложения, поверх неё плюс. Нажатие открывает
приложение сразу с формой покупки, после сохранения оно закрывается.

- виджет: `android/app/src/main/java/ru/anton/sdacha/NewExpenseWidgetProvider.java`;
- флаг запуска передаётся extra `ru.anton.sdacha.NEW_EXPENSE`, читает его плагин
  `AppLaunchPlugin` (регистрируется в `MainActivity`), deep link `sdacha://new` — запасной путь;
- проверить логику без телефона: `npm run e2e:widget` (дев-хук `?dev=1`);
- на телефоне: долгое нажатие на рабочем столе → «Виджеты» → «Сдача» → «Новая трата».

## Превью виджета и выравнивание

Лаунчеры кэшируют и превью виджета, и его положение. Решения (по официальной доке и практике):

- **Android 15+**: приложение само «пушит» превью через AppWidgetManager.setWidgetPreview(...) — вызываем при запуске приложения и в onUpdate. Это единственный способ обновить картинку в списке виджетов без перезапуска лаунчера (API лимитирован ~2 вызова/час).
- **Android 12–14**: ndroid:previewLayout (теперь отдельный widget_new_expense_preview.xml), **до 12**: ndroid:previewImage.
- **Положение в клетке**: лаунчеры дают 1×1 виджету клетку больше иконки и с разными полями, поэтому размер и центр считаются из AppWidgetManager.getAppWidgetOptions(...) и применяются через RemoteViews.setViewPadding() в onUpdate/onAppWidgetOptionsChanged.
- Если превью всё равно старое: перезапустить лаунчер или очистить его кэш (Settings → Apps → <лаунчер> → Clear cache).

## Полезное

- `npm run apk -- --debug` — debug-сборка (подпись debug-ключом машины; для тестов, обновления тоже работают, но ключ привязан к машине);
- `adb install -r` — установить/обновить; `adb uninstall ru.anton.sdacha` — удалить вместе с данными;
- `adb shell dumpsys package ru.anton.sdacha | Select-String versionName` — какая версия стоит;
- первая сборка Gradle качает зависимости (~2–3 минуты), дальше 20–30 секунд.
