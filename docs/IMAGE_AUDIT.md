# Все изображения в проекте «Сдача» — где и зачем

Отчёт собран по `git ls-files` (расширения PNG/JPEG/SVG/WebP/ICO/GIF/AVIF) и проверен по коду, конфигам и Android-ресурсам.
Ни одного файла не пропущено: **62 изображения**, суммарно **10,9 МБ**.

## Коротко

| Группа | Файлов | Где используется | Входит в APK/PWA |
|---|---:|---|---|
| Иконки и сплэш | 30 | `public/` → PWA/favicon; `android/.../res` → APK | да |
| Скриншоты документации | 12 | `docs/screens/` → README и docs | нет |
| Бренд и дизайн-листы | 11 | `docs/brand`, `docs/icons`, `docs/logo` | нет |
| Тестовые фото чеков | 7 | `samples/receipts`, `samples/synthetic` | нет |
| Старые отладочные скриншоты | 2 | `shots/` | нет |

Иконки интерфейса (стрелки, категории, суммы) — не файлы, а SVG-компоненты `lucide-react` в `src/ui/Icon.tsx`; фоновых картинок в CSS нет (`background-image`/`url()` в `src` отсутствуют).

## Цепочка производства иконок

1. `public/icon.svg` — единственный исходник марки (512×512, тёмная плитка + бирюзовый «чек с галочкой»).
2. `scripts/icons.mjs` читает его и рендерит `public/icon-192.png`, `icon-512.png`, `icon-maskable-512.png` (для maskable — логотип уменьшен).
3. `vite.config.ts:38-60` кладёт SVG и PNG в PWA: `includeAssets` + `manifest.icons` (192/512/any, 512/maskable); `index.html:18-19` — favicon и apple-touch-icon.
4. `scripts/apply-brand.mjs` рисует иконки APK и сплэш из тех же путей SVG в `android/app/src/main/res/`: `mipmap-*/ic_launcher*.png`, `mipmap-*/ic_launcher_foreground.png`, `drawable*/splash.png`.
5. Android: `AndroidManifest.xml:8,10` (`android:icon`/`roundIcon`), `mipmap-anydpi-v26/ic_launcher.xml` (adaptive foreground), `values/styles.xml:20` и `values-v31/styles.xml:7-10` (splash, иконка Android 12+).
6. `scripts/shot.mjs` снимает экраны в `docs/screens/*.png`; `scripts/brand-*.mjs`, `icons-compare*.mjs`, `logo-ideas.mjs` — дизайнерские листы в `docs/brand`, `docs/icons`, `docs/logo`.

## Файлы-ассеты приложения (входят в APK/PWA)

| № | Файл | Размер | Где используется | Зачем |
|---:|---|---|---|---|
| 1 | `android/app/src/main/res/drawable-land-hdpi/splash.png` | 800×480, 5 КБ | values/styles.xml:20; values-v31/styles.xml:10 | Экран запуска: тёмный фон с маркой, пока WebView грузит приложение (портрет/альбом, все плотности). |
| 2 | `android/app/src/main/res/drawable-land-mdpi/splash.png` | 480×320, 3 КБ | values/styles.xml:20; values-v31/styles.xml:10 | Экран запуска: тёмный фон с маркой, пока WebView грузит приложение (портрет/альбом, все плотности). |
| 3 | `android/app/src/main/res/drawable-land-xhdpi/splash.png` | 1280×720, 8 КБ | values/styles.xml:20; values-v31/styles.xml:10 | Экран запуска: тёмный фон с маркой, пока WebView грузит приложение (портрет/альбом, все плотности). |
| 4 | `android/app/src/main/res/drawable-land-xxhdpi/splash.png` | 1600×960, 11 КБ | values/styles.xml:20; values-v31/styles.xml:10 | Экран запуска: тёмный фон с маркой, пока WebView грузит приложение (портрет/альбом, все плотности). |
| 5 | `android/app/src/main/res/drawable-land-xxxhdpi/splash.png` | 1920×1280, 16 КБ | values/styles.xml:20; values-v31/styles.xml:10 | Экран запуска: тёмный фон с маркой, пока WebView грузит приложение (портрет/альбом, все плотности). |
| 6 | `android/app/src/main/res/drawable-port-hdpi/splash.png` | 480×800, 5 КБ | values/styles.xml:20; values-v31/styles.xml:10 | Экран запуска: тёмный фон с маркой, пока WebView грузит приложение (портрет/альбом, все плотности). |
| 7 | `android/app/src/main/res/drawable-port-mdpi/splash.png` | 320×480, 3 КБ | values/styles.xml:20; values-v31/styles.xml:10 | Экран запуска: тёмный фон с маркой, пока WebView грузит приложение (портрет/альбом, все плотности). |
| 8 | `android/app/src/main/res/drawable-port-xhdpi/splash.png` | 720×1280, 9 КБ | values/styles.xml:20; values-v31/styles.xml:10 | Экран запуска: тёмный фон с маркой, пока WebView грузит приложение (портрет/альбом, все плотности). |
| 9 | `android/app/src/main/res/drawable-port-xxhdpi/splash.png` | 960×1600, 13 КБ | values/styles.xml:20; values-v31/styles.xml:10 | Экран запуска: тёмный фон с маркой, пока WebView грузит приложение (портрет/альбом, все плотности). |
| 10 | `android/app/src/main/res/drawable-port-xxxhdpi/splash.png` | 1280×1920, 18 КБ | values/styles.xml:20; values-v31/styles.xml:10 | Экран запуска: тёмный фон с маркой, пока WebView грузит приложение (портрет/альбом, все плотности). |
| 11 | `android/app/src/main/res/drawable/splash.png` | 1080×1920, 16 КБ | values/styles.xml:20; values-v31/styles.xml:10 | Экран запуска: тёмный фон с маркой, пока WebView грузит приложение (портрет/альбом, все плотности). |
| 12 | `android/app/src/main/res/mipmap-hdpi/ic_launcher.png` | 72×72, 2 КБ | AndroidManifest.xml:8,10; mipmap-anydpi-v26/ic_launcher.xml | Иконка APK (ic_launcher и ic_launcher_round — побитово одинаковые файлы: система сама обрезает под круг). |
| 13 | `android/app/src/main/res/mipmap-hdpi/ic_launcher_foreground.png` | 162×162, 2 КБ | mipmap-anydpi-v26/ic_launcher.xml:4; values-v31/styles.xml:8 | Передний слой адаптивной иконки и иконка системного splash-экрана Android 12+ (на прозрачном фоне). |
| 14 | `android/app/src/main/res/mipmap-hdpi/ic_launcher_round.png` | 72×72, 2 КБ | AndroidManifest.xml:8,10; mipmap-anydpi-v26/ic_launcher.xml | Иконка APK (ic_launcher и ic_launcher_round — побитово одинаковые файлы: система сама обрезает под круг). |
| 15 | `android/app/src/main/res/mipmap-mdpi/ic_launcher.png` | 48×48, 1 КБ | AndroidManifest.xml:8,10; mipmap-anydpi-v26/ic_launcher.xml | Иконка APK (ic_launcher и ic_launcher_round — побитово одинаковые файлы: система сама обрезает под круг). |
| 16 | `android/app/src/main/res/mipmap-mdpi/ic_launcher_foreground.png` | 108×108, 2 КБ | mipmap-anydpi-v26/ic_launcher.xml:4; values-v31/styles.xml:8 | Передний слой адаптивной иконки и иконка системного splash-экрана Android 12+ (на прозрачном фоне). |
| 17 | `android/app/src/main/res/mipmap-mdpi/ic_launcher_round.png` | 48×48, 1 КБ | AndroidManifest.xml:8,10; mipmap-anydpi-v26/ic_launcher.xml | Иконка APK (ic_launcher и ic_launcher_round — побитово одинаковые файлы: система сама обрезает под круг). |
| 18 | `android/app/src/main/res/mipmap-xhdpi/ic_launcher.png` | 96×96, 3 КБ | AndroidManifest.xml:8,10; mipmap-anydpi-v26/ic_launcher.xml | Иконка APK (ic_launcher и ic_launcher_round — побитово одинаковые файлы: система сама обрезает под круг). |
| 19 | `android/app/src/main/res/mipmap-xhdpi/ic_launcher_foreground.png` | 216×216, 3 КБ | mipmap-anydpi-v26/ic_launcher.xml:4; values-v31/styles.xml:8 | Передний слой адаптивной иконки и иконка системного splash-экрана Android 12+ (на прозрачном фоне). |
| 20 | `android/app/src/main/res/mipmap-xhdpi/ic_launcher_round.png` | 96×96, 3 КБ | AndroidManifest.xml:8,10; mipmap-anydpi-v26/ic_launcher.xml | Иконка APK (ic_launcher и ic_launcher_round — побитово одинаковые файлы: система сама обрезает под круг). |
| 21 | `android/app/src/main/res/mipmap-xxhdpi/ic_launcher.png` | 144×144, 4 КБ | AndroidManifest.xml:8,10; mipmap-anydpi-v26/ic_launcher.xml | Иконка APK (ic_launcher и ic_launcher_round — побитово одинаковые файлы: система сама обрезает под круг). |
| 22 | `android/app/src/main/res/mipmap-xxhdpi/ic_launcher_foreground.png` | 324×324, 4 КБ | mipmap-anydpi-v26/ic_launcher.xml:4; values-v31/styles.xml:8 | Передний слой адаптивной иконки и иконка системного splash-экрана Android 12+ (на прозрачном фоне). |
| 23 | `android/app/src/main/res/mipmap-xxhdpi/ic_launcher_round.png` | 144×144, 4 КБ | AndroidManifest.xml:8,10; mipmap-anydpi-v26/ic_launcher.xml | Иконка APK (ic_launcher и ic_launcher_round — побитово одинаковые файлы: система сама обрезает под круг). |
| 24 | `android/app/src/main/res/mipmap-xxxhdpi/ic_launcher.png` | 192×192, 5 КБ | AndroidManifest.xml:8,10; mipmap-anydpi-v26/ic_launcher.xml | Иконка APK (ic_launcher и ic_launcher_round — побитово одинаковые файлы: система сама обрезает под круг). |
| 25 | `android/app/src/main/res/mipmap-xxxhdpi/ic_launcher_foreground.png` | 432×432, 6 КБ | mipmap-anydpi-v26/ic_launcher.xml:4; values-v31/styles.xml:8 | Передний слой адаптивной иконки и иконка системного splash-экрана Android 12+ (на прозрачном фоне). |
| 26 | `android/app/src/main/res/mipmap-xxxhdpi/ic_launcher_round.png` | 192×192, 5 КБ | AndroidManifest.xml:8,10; mipmap-anydpi-v26/ic_launcher.xml | Иконка APK (ic_launcher и ic_launcher_round — побитово одинаковые файлы: система сама обрезает под круг). |
| 27 | `public/icon-192.png` | 192×192, 4 КБ | index.html:19; vite.config.ts:42,57; scripts/icons.mjs:9 | PWA-иконка 192×192 и apple-touch-icon для Safari/iOS. |
| 28 | `public/icon-512.png` | 512×512, 11 КБ | vite.config.ts:42,58; scripts/icons.mjs:10 | PWA-манифест: крупная иконка для установки на домашний экран. |
| 29 | `public/icon-maskable-512.png` | 512×512, 8 КБ | vite.config.ts:59; scripts/icons.mjs:12 | PWA-манифест, purpose=maskable: логотип уменьшен, чтобы Android не обрезал края. |
| 30 | `public/icon.svg` | 512.0×512.0, 452 Б | index.html:18; vite.config.ts:42; scripts/icons.mjs:5 | Основная марка приложения (чек с галочкой) в SVG: favicon сайта и источник для всех PWA-иконок. |

Пять пар `mipmap-*/ic_launcher.png` и `ic_launcher_round.png` **побитово совпадают** (одинаковый SHA-1) — так и задумано: система сама обрезает иконку под круг, отдельный файл дублирует её.

## Скриншоты документации

| № | Файл | Размер | Где используется | Зачем |
|---:|---|---|---|---|
| 31 | `docs/screens/categories-360.png` | 1080×1920, 134 КБ | README.md:11-14 (390-версии); scripts/shot.mjs:4,54,62 | Скриншот документации: витрина экранов и регрессия вёрстки (генерируется плейрайтом). |
| 32 | `docs/screens/categories-390.png` | 1170×2532, 170 КБ | README.md:11-14 (390-версии); scripts/shot.mjs:4,54,62 | Скриншот документации: витрина экранов и регрессия вёрстки (генерируется плейрайтом). |
| 33 | `docs/screens/categories-sheet-360.png` | 1080×1920, 127 КБ | README.md:11-14 (390-версии); scripts/shot.mjs:4,54,62 | Скриншот документации: витрина экранов и регрессия вёрстки (генерируется плейрайтом). |
| 34 | `docs/screens/categories-sheet-390.png` | 1170×2532, 166 КБ | README.md:11-14 (390-версии); scripts/shot.mjs:4,54,62 | Скриншот документации: витрина экранов и регрессия вёрстки (генерируется плейрайтом). |
| 35 | `docs/screens/history-360.png` | 1080×1920, 189 КБ | README.md:11-14 (390-версии); scripts/shot.mjs:4,54,62 | Скриншот документации: витрина экранов и регрессия вёрстки (генерируется плейрайтом). |
| 36 | `docs/screens/history-390.png` | 1170×2532, 259 КБ | README.md:11-14 (390-версии); scripts/shot.mjs:4,54,62 | Скриншот документации: витрина экранов и регрессия вёрстки (генерируется плейрайтом). |
| 37 | `docs/screens/money-360.png` | 1080×1920, 142 КБ | README.md:11-14 (390-версии); scripts/shot.mjs:4,54,62 | Скриншот документации: витрина экранов и регрессия вёрстки (генерируется плейрайтом). |
| 38 | `docs/screens/money-390.png` | 1170×2532, 149 КБ | README.md:11-14 (390-версии); scripts/shot.mjs:4,54,62 | Скриншот документации: витрина экранов и регрессия вёрстки (генерируется плейрайтом). |
| 39 | `docs/screens/settings-360.png` | 1080×1920, 178 КБ | README.md:11-14 (390-версии); scripts/shot.mjs:4,54,62 | Скриншот документации: витрина экранов и регрессия вёрстки (генерируется плейрайтом). |
| 40 | `docs/screens/settings-390.png` | 1170×2532, 232 КБ | README.md:11-14 (390-версии); scripts/shot.mjs:4,54,62 | Скриншот документации: витрина экранов и регрессия вёрстки (генерируется плейрайтом). |
| 41 | `docs/screens/stats-360.png` | 1080×1920, 161 КБ | README.md:11-14 (390-версии); scripts/shot.mjs:4,54,62 | Скриншот документации: витрина экранов и регрессия вёрстки (генерируется плейрайтом). |
| 42 | `docs/screens/stats-390.png` | 1170×2532, 196 КБ | README.md:11-14 (390-версии); scripts/shot.mjs:4,54,62 | Скриншот документации: витрина экранов и регрессия вёрстки (генерируется плейрайтом). |

README использует четыре `-390.png` (История, Деньги, Статистика, Настройки), остальные — витрина и визуальная регрессия.

## Бренд и дизайн-листы (в приложение не входят)

| № | Файл | Размер | Где используется | Зачем |
|---:|---|---|---|---|
| 43 | `docs/brand/applied.png` | 1560×1716, 169 КБ | scripts/brand-applied.mjs:5-7,54 | Мокап «как иконки и сплэш выглядят на телефоне»; скрипт читает APK-иконки и рисует лист. |
| 44 | `docs/brand/icon-app-512.png` | 512×512, 12 КБ | нет ссылок в коде | Брендовый исходник иконки в PNG (исторический артефакт дизайна, в APK не входит). |
| 45 | `docs/brand/icon-app-512.svg` | 512.0×512.0, 477 Б | нет ссылок в коде | Брендовый исходник иконки (исторический артефакт дизайна). |
| 46 | `docs/brand/icon-app-mono-512.svg` | 512.0×512.0, 477 Б | нет ссылок в коде | Монохромная версия иконки для брендовых материалов. |
| 47 | `docs/brand/icon-app-teal-512.svg` | 512.0×512.0, 477 Б | нет ссылок в коде | Бирюзовая версия иконки для брендовых материалов. |
| 48 | `docs/brand/icon-app.png` | 2012×5328, 697 КБ | scripts/brand-icon.mjs:171-172 | Лист превью иконки в разных размерах и на фоне (генератор брендовых листов). |
| 49 | `docs/brand/icon-mark.svg` | 192.0×192.0, 251 Б | нет ссылок в коде | Марка «чек с галочкой» на прозрачном фоне — исходник для брендовых макетов. |
| 50 | `docs/brand/widget-1x1.svg` | 336.0×336.0, 747 Б | нет ссылок в коде | Макет виджета 1×1 (брендовая идея, в приложении виджета нет). |
| 51 | `docs/icons/compare-ui.png` | 2300×920, 134 КБ | scripts/icons-compare-ui.mjs:145 | Сравнение тех же наборов в контексте интерфейса. |
| 52 | `docs/icons/compare.png` | 2472×1080, 204 КБ | scripts/icons-compare.mjs:159 | Сводный лист сравнения иконочных наборов (Tabler, Hugeicons и др.) для выбора стиля. |
| 53 | `docs/logo/ideas.png` | 2360×3114, 316 КБ | scripts/logo-ideas.mjs:137 | Лист идей логотипа из SVG-вариантов. |

## Тестовые фото чеков

| № | Файл | Размер | Где используется | Зачем |
|---:|---|---|---|---|
| 54 | `samples/receipts/magnit-1-kassopttorg.jpg` | 1316×812, 390 КБ | docs/OCR_RESEARCH.md:7,540-549; docs/CROP_AND_COMPRESSION.md:30; docs/SOURCES.md; ROADMAP.md:205 | Реальное фото чека для исследования OCR/QR; в приложение не входит, автоматические тесты его не грузят. |
| 55 | `samples/receipts/magnit-2-pikabu.jpg` | 2048×3641, 3,3 МБ | docs/OCR_RESEARCH.md:7,540-549; docs/CROP_AND_COMPRESSION.md:30; docs/SOURCES.md; ROADMAP.md:205 | Реальное фото чека для исследования OCR/QR; в приложение не входит, автоматические тесты его не грузят. |
| 56 | `samples/receipts/magnit-3-proseverouralsk.jpg` | 765×1024, 94 КБ | docs/OCR_RESEARCH.md:7,540-549; docs/CROP_AND_COMPRESSION.md:30; docs/SOURCES.md; ROADMAP.md:205 | Реальное фото чека для исследования OCR/QR; в приложение не входит, автоматические тесты его не грузят. |
| 57 | `samples/receipts/paterochka-2-pikabu.jpg` | 2048×3641, 2,6 МБ | docs/OCR_RESEARCH.md:7,540-549; docs/CROP_AND_COMPRESSION.md:30; docs/SOURCES.md; ROADMAP.md:205 | Реальное фото чека для исследования OCR/QR; в приложение не входит, автоматические тесты его не грузят. |
| 58 | `samples/receipts/paterochka-3-fixogram.jpg` | 768×1024, 104 КБ | docs/OCR_RESEARCH.md:7,540-549; docs/CROP_AND_COMPRESSION.md:30; docs/SOURCES.md; ROADMAP.md:205 | Реальное фото чека для исследования OCR/QR; в приложение не входит, автоматические тесты его не грузят. |
| 59 | `samples/receipts/paterochka-4-irecommend.jpg` | 1090×2000, 457 КБ | docs/OCR_RESEARCH.md:7,540-549; docs/CROP_AND_COMPRESSION.md:30; docs/SOURCES.md; ROADMAP.md:205 | Реальное фото чека для исследования OCR/QR; в приложение не входит, автоматические тесты его не грузят. |
| 60 | `samples/synthetic/simple-receipt.png` | 1520×1800, 61 КБ | scripts/e2e-ai.mjs:70; scripts/e2e-scan-states.mjs:36; scripts/make-synthetic-receipt.mjs:50 | Синтетический чек, который e2e-тесты загружают в форму скана (без персональных данных). |

Реальные фото (`samples/receipts/`) скачаны из открытых источников; ссылки и датасет — в `samples/receipts/SOURCES.md`, результаты замеров — в `docs/OCR_RESEARCH.md`. Они **не попадают в APK** и не являются фикстурами юнит-тестов.

## Старые отладочные скриншоты

| № | Файл | Размер | Где используется | Зачем |
|---:|---|---|---|---|
| 61 | `shots/receipt-row.png` | 780×1688, 138 КБ | нет ссылок (коммит 2936fb9) | Старый отладочный скриншот строки чека; в приложении и документации не используется. |
| 62 | `shots/stats-donut.png` | 780×1688, 133 КБ | нет ссылок (коммит 2936fb9) | Старый отладочный скриншот доната статистики; не используется. |

## Изображения, которые создаёт пользователь (файлов в репозитории нет)

- **Фото чека** приходит из камеры/галереи/файла (`<input type="file">` в `ReceiptScanSheet.tsx`), хранится как `Blob` в IndexedDB `db.photos` (схема `photos: 'id, createdAt'`) и показывается `<img src={previewUrl}>` (`ReceiptScanSheet.tsx:280`).
- **Миниатюры** последних 9 чеков из папки кэшируются в IndexedDB `db.thumbnails` (`thumbCache.ts`) и показываются в сетке `<img>` (`ReceiptScanSheet.tsx:398`); оригинал декодируется через `createImageBitmap` только для миниатюры/превью (`preview.ts:143,154`).
- **Архив фото** — файлы `receipt-*.jpg` в `Документы/Сдача` (APK) или выбранной папке (веб): `photoFolder.ts` (`savePhotoToFolder`, `listPhotoEntries`, `loadFolderPhoto`), `Filesystem`/File System Access.
- **Бэкап изображения не включает**: `backup.ts` экспортирует только данные, фото считаются `photosSkipped` и в JSON не попадают; импорт их не восстанавливает.
- **Удаление**: «Сбросить данные» (`reset.ts`) и очистка старых фото (`storage.ts`) удаляют `db.photos`; `clearThumbs()` — кэш миниатюр.

## Где лежат готовые изображения

- Все production-ассеты и бренд-исходники: [`docs/images/app-icons.zip`](images/app-icons.zip) (36 файлов, 140 КБ, с `MANIFEST.txt`).
- Сводный лист production-иконок и сплэша: [`docs/images/app-icons-sheet.png`](images/app-icons-sheet.png).
- Все 62 изображения репозитория одним листом: [`docs/images/all-images-sheet.png`](images/all-images-sheet.png).

## Что можно удалить/почистить (не используется)

- `shots/receipt-row.png`, `shots/stats-donut.png` — старые отладочные снимки, ссылок нет.
- `docs/brand/icon-app-512.*`, `icon-app-mono-512.svg`, `icon-app-teal-512.svg`, `icon-mark.svg`, `widget-1x1.svg` — брендовые исходники без ссылок в коде (материалы дизайна, не ассеты приложения).
- `docs/icons/compare*.png`, `docs/logo/ideas.png` — листы исследования, нужны только как история дизайна.

## Полный список (все 62 файла по алфавиту)

| № | Файл | Формат | Размер | Байт | Статус |
|---:|---|---|---|---:|---|
| 1 | `android/app/src/main/res/drawable-land-hdpi/splash.png` | PNG | 800×480 | 4833 | используется |
| 2 | `android/app/src/main/res/drawable-land-mdpi/splash.png` | PNG | 480×320 | 2946 | используется |
| 3 | `android/app/src/main/res/drawable-land-xhdpi/splash.png` | PNG | 1280×720 | 8110 | используется |
| 4 | `android/app/src/main/res/drawable-land-xxhdpi/splash.png` | PNG | 1600×960 | 11728 | используется |
| 5 | `android/app/src/main/res/drawable-land-xxxhdpi/splash.png` | PNG | 1920×1280 | 16845 | используется |
| 6 | `android/app/src/main/res/drawable-port-hdpi/splash.png` | PNG | 480×800 | 5539 | используется |
| 7 | `android/app/src/main/res/drawable-port-mdpi/splash.png` | PNG | 320×480 | 3223 | используется |
| 8 | `android/app/src/main/res/drawable-port-xhdpi/splash.png` | PNG | 720×1280 | 9273 | используется |
| 9 | `android/app/src/main/res/drawable-port-xxhdpi/splash.png` | PNG | 960×1600 | 12975 | используется |
| 10 | `android/app/src/main/res/drawable-port-xxxhdpi/splash.png` | PNG | 1280×1920 | 18045 | используется |
| 11 | `android/app/src/main/res/drawable/splash.png` | PNG | 1080×1920 | 15994 | используется |
| 12 | `android/app/src/main/res/mipmap-hdpi/ic_launcher.png` | PNG | 72×72 | 2200 | используется |
| 13 | `android/app/src/main/res/mipmap-hdpi/ic_launcher_foreground.png` | PNG | 162×162 | 2264 | используется |
| 14 | `android/app/src/main/res/mipmap-hdpi/ic_launcher_round.png` | PNG | 72×72 | 2200 | используется |
| 15 | `android/app/src/main/res/mipmap-mdpi/ic_launcher.png` | PNG | 48×48 | 1503 | используется |
| 16 | `android/app/src/main/res/mipmap-mdpi/ic_launcher_foreground.png` | PNG | 108×108 | 1572 | используется |
| 17 | `android/app/src/main/res/mipmap-mdpi/ic_launcher_round.png` | PNG | 48×48 | 1503 | используется |
| 18 | `android/app/src/main/res/mipmap-xhdpi/ic_launcher.png` | PNG | 96×96 | 2790 | используется |
| 19 | `android/app/src/main/res/mipmap-xhdpi/ic_launcher_foreground.png` | PNG | 216×216 | 3039 | используется |
| 20 | `android/app/src/main/res/mipmap-xhdpi/ic_launcher_round.png` | PNG | 96×96 | 2790 | используется |
| 21 | `android/app/src/main/res/mipmap-xxhdpi/ic_launcher.png` | PNG | 144×144 | 4054 | используется |
| 22 | `android/app/src/main/res/mipmap-xxhdpi/ic_launcher_foreground.png` | PNG | 324×324 | 4395 | используется |
| 23 | `android/app/src/main/res/mipmap-xxhdpi/ic_launcher_round.png` | PNG | 144×144 | 4054 | используется |
| 24 | `android/app/src/main/res/mipmap-xxxhdpi/ic_launcher.png` | PNG | 192×192 | 5545 | используется |
| 25 | `android/app/src/main/res/mipmap-xxxhdpi/ic_launcher_foreground.png` | PNG | 432×432 | 6292 | используется |
| 26 | `android/app/src/main/res/mipmap-xxxhdpi/ic_launcher_round.png` | PNG | 192×192 | 5545 | используется |
| 27 | `docs/brand/applied.png` | PNG | 1560×1716 | 173250 | используется |
| 28 | `docs/brand/icon-app-512.png` | PNG | 512×512 | 12097 | не используется |
| 29 | `docs/brand/icon-app-512.svg` | SVG | 512.0×512.0 | 477 | не используется |
| 30 | `docs/brand/icon-app-mono-512.svg` | SVG | 512.0×512.0 | 477 | не используется |
| 31 | `docs/brand/icon-app-teal-512.svg` | SVG | 512.0×512.0 | 477 | не используется |
| 32 | `docs/brand/icon-app.png` | PNG | 2012×5328 | 713412 | используется |
| 33 | `docs/brand/icon-mark.svg` | SVG | 192.0×192.0 | 251 | не используется |
| 34 | `docs/brand/widget-1x1.svg` | SVG | 336.0×336.0 | 747 | не используется |
| 35 | `docs/icons/compare-ui.png` | PNG | 2300×920 | 136777 | используется |
| 36 | `docs/icons/compare.png` | PNG | 2472×1080 | 209201 | используется |
| 37 | `docs/logo/ideas.png` | PNG | 2360×3114 | 323713 | используется |
| 38 | `docs/screens/categories-360.png` | PNG | 1080×1920 | 137237 | используется |
| 39 | `docs/screens/categories-390.png` | PNG | 1170×2532 | 174295 | используется |
| 40 | `docs/screens/categories-sheet-360.png` | PNG | 1080×1920 | 130503 | используется |
| 41 | `docs/screens/categories-sheet-390.png` | PNG | 1170×2532 | 169823 | используется |
| 42 | `docs/screens/history-360.png` | PNG | 1080×1920 | 193269 | используется |
| 43 | `docs/screens/history-390.png` | PNG | 1170×2532 | 265074 | используется |
| 44 | `docs/screens/money-360.png` | PNG | 1080×1920 | 145542 | используется |
| 45 | `docs/screens/money-390.png` | PNG | 1170×2532 | 152848 | используется |
| 46 | `docs/screens/settings-360.png` | PNG | 1080×1920 | 181794 | используется |
| 47 | `docs/screens/settings-390.png` | PNG | 1170×2532 | 237292 | используется |
| 48 | `docs/screens/stats-360.png` | PNG | 1080×1920 | 164571 | используется |
| 49 | `docs/screens/stats-390.png` | PNG | 1170×2532 | 201124 | используется |
| 50 | `public/icon-192.png` | PNG | 192×192 | 4087 | используется |
| 51 | `public/icon-512.png` | PNG | 512×512 | 11131 | используется |
| 52 | `public/icon-maskable-512.png` | PNG | 512×512 | 8028 | используется |
| 53 | `public/icon.svg` | SVG | 512.0×512.0 | 452 | используется |
| 54 | `samples/receipts/magnit-1-kassopttorg.jpg` | JPEG | 1316×812 | 399434 | используется |
| 55 | `samples/receipts/magnit-2-pikabu.jpg` | JPEG | 2048×3641 | 3445809 | используется |
| 56 | `samples/receipts/magnit-3-proseverouralsk.jpg` | JPEG | 765×1024 | 96549 | используется |
| 57 | `samples/receipts/paterochka-2-pikabu.jpg` | JPEG | 2048×3641 | 2678134 | используется |
| 58 | `samples/receipts/paterochka-3-fixogram.jpg` | JPEG | 768×1024 | 106298 | используется |
| 59 | `samples/receipts/paterochka-4-irecommend.jpg` | JPEG | 1090×2000 | 467804 | используется |
| 60 | `samples/synthetic/simple-receipt.png` | PNG | 1520×1800 | 62273 | используется |
| 61 | `shots/receipt-row.png` | PNG | 780×1688 | 141524 | не используется |
| 62 | `shots/stats-donut.png` | PNG | 780×1688 | 136039 | не используется |

_Сгенерировано автоматически: `docs/images/all-images-sheet.png` и этот файл собираются из `git ls-files`; при добавлении картинок отчёт нужно перегенерировать._
