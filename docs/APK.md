# APK: сборка и обновления

Приложение «Сдача» собирается в APK через **Capacitor** (обёртка WebView):
`dist/` вшивается в APK, интерфейс и данные работают офлайн, база — IndexedDB внутри WebView.

## Что уже настроено

- `applicationId` — **`ru.anton.sdacha`** (менять нельзя: иначе Android будет считать это другим приложением и не даст обновиться);
- ключ подписи — `.keys/sdacha.jks`, пароли — `android/keystore.properties` (оба в `.gitignore`, **их нельзя терять**);
- версия — `package.json` → `scripts/set-android-version.mjs` → `android/version.properties` → `versionCode`/`versionName` в `build.gradle`;
- сборка — `npm run apk` → `release/sdacha-<версия>.apk` и `release/sdacha-<версия>.apk.sha256`;
- данные не уходят в облако Google: `android:allowBackup="false"`, а `res/xml/backup_rules.xml` и
  `res/xml/data_extraction_rules.xml` исключают базу и фото даже из переноса на новое устройство.

## Проверка скачанного APK

Рядом с APK публикуется контрольная сумма, приложение сверяет её перед установкой:

```powershell
# посчитать самому
Get-FileHash release\sdacha-1.12.1.apk -Algorithm SHA256

# что лежит в файле рядом с релизом
Get-Content dist-apk\sdacha-v1.12.1.apk.sha256
```

`npm run apk` пишет `.sha256` автоматически, workflow релиза считает сумму заново
и прикладывает её к релизу. Приложение скачивает `*.apk.sha256`, считает SHA-256
скачанного файла и запускает установщик только при совпадении; битый файл удаляется.
Если сумма к релизу не приложена, установка не блокируется — об этом честно написано
в настройках, а подпись APK всё равно проверяет Android.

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

## Публикация релиза

1. `npm run bump -- minor` (или `patch`) — версия выше предыдущей;
2. `npm run apk` — APK и `.sha256` в `release/`;
3. скопировать оба файла в `dist-apk/` с именем по тегу: `sdacha-v1.12.1.apk` и `.apk.sha256`
   (в репозиторий попадает только `dist-apk/`, папка `release/` в `.gitignore`);
4. закоммитить и поставить тег `v1.12.1`, запушить тег — workflow соберёт релиз,
   заново посчитает SHA-256 и приложит APK + сумму.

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

## Полезное

- `npm run apk -- --debug` — debug-сборка (подпись debug-ключом машины; для тестов, обновления тоже работают, но ключ привязан к машине);
- `adb install -r` — установить/обновить; `adb uninstall ru.anton.sdacha` — удалить вместе с данными;
- `adb shell dumpsys package ru.anton.sdacha | Select-String versionName` — какая версия стоит;
- первая сборка Gradle качает зависимости (~2–3 минуты), дальше 20–30 секунд.
