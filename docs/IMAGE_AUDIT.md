# Все изображения в проекте «Сдача» — где и зачем

Отчёт собран по `git ls-files` (PNG/JPEG/SVG/WebP/ICO/GIF/AVIF) и проверен по коду, конфигам и Android-ресурсам.
После чистки неиспользуемого в проекте осталось **57 исходных изображений**, суммарно **≈11,1 МБ**. Ещё два PNG в `docs/images/` — это готовые листы отчёта, они не входят в подсчёт и собираются из исходных картинок.

## Коротко

| Группа | Файлов | Где используется | Входит в APK/PWA |
|---|---:|---|---|
| Иконки и сплэш | 30 | `public/` → PWA/favicon; `android/.../res` → APK | да |
| Скриншоты документации | 20 | `docs/screens/` → README и docs | нет |
| Тестовые фото чеков | 7 | `samples/` — OCR-исследование и e2e-скан | нет |

Иконки интерфейса — не файлы, а SVG-компоненты `lucide-react` в `src/ui/Icon.tsx`; фоновых картинок в CSS нет.

## Цепочка иконок

1. [public/icon.svg](public/icon.svg) — единственный исходник марки (512×512, тёмная плитка, бирюзовый «чек с галочкой»).
2. [scripts/icons.mjs](scripts/icons.mjs) рендерит из него `public/icon-192.png`, `icon-512.png`, `icon-maskable-512.png` (у maskable логотип меньше).
3. [index.html](index.html:18-19) — favicon (`icon.svg`) и apple-touch-icon (`icon-192.png`).
4. [vite.config.ts](vite.config.ts:38) — `includeAssets` и `manifest.icons`: 192/512 (`any`) и 512 (`maskable`).
5. [scripts/apply-brand.mjs](scripts/apply-brand.mjs:75) рисует Android-ассеты: `mipmap-*/ic_launcher*.png`, `ic_launcher_foreground.png`, `drawable*/splash.png`.
6. Android: [AndroidManifest.xml](android/app/src/main/AndroidManifest.xml:8) (`icon`/`roundIcon`), `mipmap-anydpi-v26/ic_launcher.xml` (adaptive foreground), [styles.xml](android/app/src/main/res/values/styles.xml:20) и `values-v31/styles.xml` (splash; иконка Android 12+).
7. `ic_launcher.png` и `ic_launcher_round.png` побитово совпадают в каждой плотности — так и задумано: систему обрезает иконку под круг.

## Файлы-ассеты приложения (входят в APK/PWA)

| № | Файл | Размер | Где используется | Зачем |
|---:|---|---|---|---|
| 1 | `android/app/src/main/res/drawable-land-hdpi/splash.png` | 800×480, 5 КБ | values/styles.xml:20; values-v31/styles.xml:10 | Экран запуска: тёмный фон с маркой, пока WebView грузит приложение. |
| 2 | `android/app/src/main/res/drawable-land-mdpi/splash.png` | 480×320, 3 КБ | values/styles.xml:20; values-v31/styles.xml:10 | Экран запуска: тёмный фон с маркой, пока WebView грузит приложение. |
| 3 | `android/app/src/main/res/drawable-land-xhdpi/splash.png` | 1280×720, 8 КБ | values/styles.xml:20; values-v31/styles.xml:10 | Экран запуска: тёмный фон с маркой, пока WebView грузит приложение. |
| 4 | `android/app/src/main/res/drawable-land-xxhdpi/splash.png` | 1600×960, 11 КБ | values/styles.xml:20; values-v31/styles.xml:10 | Экран запуска: тёмный фон с маркой, пока WebView грузит приложение. |
| 5 | `android/app/src/main/res/drawable-land-xxxhdpi/splash.png` | 1920×1280, 16 КБ | values/styles.xml:20; values-v31/styles.xml:10 | Экран запуска: тёмный фон с маркой, пока WebView грузит приложение. |
| 6 | `android/app/src/main/res/drawable-port-hdpi/splash.png` | 480×800, 5 КБ | values/styles.xml:20; values-v31/styles.xml:10 | Экран запуска: тёмный фон с маркой, пока WebView грузит приложение. |
| 7 | `android/app/src/main/res/drawable-port-mdpi/splash.png` | 320×480, 3 КБ | values/styles.xml:20; values-v31/styles.xml:10 | Экран запуска: тёмный фон с маркой, пока WebView грузит приложение. |
| 8 | `android/app/src/main/res/drawable-port-xhdpi/splash.png` | 720×1280, 9 КБ | values/styles.xml:20; values-v31/styles.xml:10 | Экран запуска: тёмный фон с маркой, пока WebView грузит приложение. |
| 9 | `android/app/src/main/res/drawable-port-xxhdpi/splash.png` | 960×1600, 13 КБ | values/styles.xml:20; values-v31/styles.xml:10 | Экран запуска: тёмный фон с маркой, пока WebView грузит приложение. |
| 10 | `android/app/src/main/res/drawable-port-xxxhdpi/splash.png` | 1280×1920, 18 КБ | values/styles.xml:20; values-v31/styles.xml:10 | Экран запуска: тёмный фон с маркой, пока WebView грузит приложение. |
| 11 | `android/app/src/main/res/drawable/splash.png` | 1080×1920, 16 КБ | values/styles.xml:20; values-v31/styles.xml:10 | Экран запуска: тёмный фон с маркой, пока WebView грузит приложение. |
| 12 | `android/app/src/main/res/mipmap-hdpi/ic_launcher.png` | 72×72, 2 КБ | AndroidManifest.xml:8,10; mipmap-anydpi-v26/ic_launcher.xml | Иконка APK (ic_launcher и ic_launcher_round — побитово одинаковые файлы). |
| 13 | `android/app/src/main/res/mipmap-hdpi/ic_launcher_foreground.png` | 162×162, 2 КБ | mipmap-anydpi-v26/ic_launcher.xml:4; values-v31/styles.xml:8 | Передний слой адаптивной иконки и иконка системного splash-экрана Android 12+. |
| 14 | `android/app/src/main/res/mipmap-hdpi/ic_launcher_round.png` | 72×72, 2 КБ | AndroidManifest.xml:8,10; mipmap-anydpi-v26/ic_launcher.xml | Иконка APK (ic_launcher и ic_launcher_round — побитово одинаковые файлы). |
| 15 | `android/app/src/main/res/mipmap-mdpi/ic_launcher.png` | 48×48, 1 КБ | AndroidManifest.xml:8,10; mipmap-anydpi-v26/ic_launcher.xml | Иконка APK (ic_launcher и ic_launcher_round — побитово одинаковые файлы). |
| 16 | `android/app/src/main/res/mipmap-mdpi/ic_launcher_foreground.png` | 108×108, 2 КБ | mipmap-anydpi-v26/ic_launcher.xml:4; values-v31/styles.xml:8 | Передний слой адаптивной иконки и иконка системного splash-экрана Android 12+. |
| 17 | `android/app/src/main/res/mipmap-mdpi/ic_launcher_round.png` | 48×48, 1 КБ | AndroidManifest.xml:8,10; mipmap-anydpi-v26/ic_launcher.xml | Иконка APK (ic_launcher и ic_launcher_round — побитово одинаковые файлы). |
| 18 | `android/app/src/main/res/mipmap-xhdpi/ic_launcher.png` | 96×96, 3 КБ | AndroidManifest.xml:8,10; mipmap-anydpi-v26/ic_launcher.xml | Иконка APK (ic_launcher и ic_launcher_round — побитово одинаковые файлы). |
| 19 | `android/app/src/main/res/mipmap-xhdpi/ic_launcher_foreground.png` | 216×216, 3 КБ | mipmap-anydpi-v26/ic_launcher.xml:4; values-v31/styles.xml:8 | Передний слой адаптивной иконки и иконка системного splash-экрана Android 12+. |
| 20 | `android/app/src/main/res/mipmap-xhdpi/ic_launcher_round.png` | 96×96, 3 КБ | AndroidManifest.xml:8,10; mipmap-anydpi-v26/ic_launcher.xml | Иконка APK (ic_launcher и ic_launcher_round — побитово одинаковые файлы). |
| 21 | `android/app/src/main/res/mipmap-xxhdpi/ic_launcher.png` | 144×144, 4 КБ | AndroidManifest.xml:8,10; mipmap-anydpi-v26/ic_launcher.xml | Иконка APK (ic_launcher и ic_launcher_round — побитово одинаковые файлы). |
| 22 | `android/app/src/main/res/mipmap-xxhdpi/ic_launcher_foreground.png` | 324×324, 4 КБ | mipmap-anydpi-v26/ic_launcher.xml:4; values-v31/styles.xml:8 | Передний слой адаптивной иконки и иконка системного splash-экрана Android 12+. |
| 23 | `android/app/src/main/res/mipmap-xxhdpi/ic_launcher_round.png` | 144×144, 4 КБ | AndroidManifest.xml:8,10; mipmap-anydpi-v26/ic_launcher.xml | Иконка APK (ic_launcher и ic_launcher_round — побитово одинаковые файлы). |
| 24 | `android/app/src/main/res/mipmap-xxxhdpi/ic_launcher.png` | 192×192, 5 КБ | AndroidManifest.xml:8,10; mipmap-anydpi-v26/ic_launcher.xml | Иконка APK (ic_launcher и ic_launcher_round — побитово одинаковые файлы). |
| 25 | `android/app/src/main/res/mipmap-xxxhdpi/ic_launcher_foreground.png` | 432×432, 6 КБ | mipmap-anydpi-v26/ic_launcher.xml:4; values-v31/styles.xml:8 | Передний слой адаптивной иконки и иконка системного splash-экрана Android 12+. |
| 26 | `android/app/src/main/res/mipmap-xxxhdpi/ic_launcher_round.png` | 192×192, 5 КБ | AndroidManifest.xml:8,10; mipmap-anydpi-v26/ic_launcher.xml | Иконка APK (ic_launcher и ic_launcher_round — побитово одинаковые файлы). |
| 27 | `public/icon-192.png` | 192×192, 4 КБ | index.html:19; vite.config.ts:42,57; scripts/icons.mjs:9 | PWA-иконка 192×192 и apple-touch-icon для Safari/iOS. |
| 28 | `public/icon-512.png` | 512×512, 11 КБ | vite.config.ts:42,58; scripts/icons.mjs:10 | PWA-манифест: крупная иконка для установки на домашний экран. |
| 29 | `public/icon-maskable-512.png` | 512×512, 8 КБ | vite.config.ts:59; scripts/icons.mjs:12 | PWA-манифест, purpose=maskable: логотип уменьшен, чтобы Android не обрезал края. |
| 30 | `public/icon.svg` | 512.0×512.0, 452 Б | index.html:18; vite.config.ts:42; scripts/icons.mjs:5 | Основная марка приложения (чек с галочкой) в SVG: favicon сайта и источник для всех PWA-иконок. |

## Скриншоты документации

| № | Файл | Размер | Где используется | Зачем |
|---:|---|---|---|---|
| 31 | `docs/screens/categories-360.png` | 1080×1920, 134 КБ | README.md:11-14 (390-версии); scripts/shot.mjs:4,54,62 | Скриншот документации: витрина экранов и регрессия вёрстки. |
| 32 | `docs/screens/categories-390.png` | 1170×2532, 170 КБ | README.md:11-14 (390-версии); scripts/shot.mjs:4,54,62 | Скриншот документации: витрина экранов и регрессия вёрстки. |
| 33 | `docs/screens/categories-sheet-360.png` | 1080×1920, 127 КБ | README.md:11-14 (390-версии); scripts/shot.mjs:4,54,62 | Скриншот документации: витрина экранов и регрессия вёрстки. |
| 34 | `docs/screens/categories-sheet-390.png` | 1170×2532, 166 КБ | README.md:11-14 (390-версии); scripts/shot.mjs:4,54,62 | Скриншот документации: витрина экранов и регрессия вёрстки. |
| 35 | `docs/screens/history-360.png` | 1080×1920, 189 КБ | README.md:11-14 (390-версии); scripts/shot.mjs:4,54,62 | Скриншот документации: витрина экранов и регрессия вёрстки. |
| 36 | `docs/screens/history-390.png` | 1170×2532, 259 КБ | README.md:11-14 (390-версии); scripts/shot.mjs:4,54,62 | Скриншот документации: витрина экранов и регрессия вёрстки. |
| 37 | `docs/screens/money-360.png` | 1080×1920, 142 КБ | README.md:11-14 (390-версии); scripts/shot.mjs:4,54,62 | Скриншот документации: витрина экранов и регрессия вёрстки. |
| 38 | `docs/screens/money-390.png` | 1170×2532, 149 КБ | README.md:11-14 (390-версии); scripts/shot.mjs:4,54,62 | Скриншот документации: витрина экранов и регрессия вёрстки. |
| 39 | `docs/screens/settings-360.png` | 1080×1920, 178 КБ | README.md:11-14 (390-версии); scripts/shot.mjs:4,54,62 | Скриншот документации: витрина экранов и регрессия вёрстки. |
| 40 | `docs/screens/settings-390.png` | 1170×2532, 232 КБ | README.md:11-14 (390-версии); scripts/shot.mjs:4,54,62 | Скриншот документации: витрина экранов и регрессия вёрстки. |
| 41 | `docs/screens/stats-360.png` | 1080×1920, 161 КБ | README.md:11-14 (390-версии); scripts/shot.mjs:4,54,62 | Скриншот документации: витрина экранов и регрессия вёрстки. |
| 42 | `docs/screens/stats-390.png` | 1170×2532, 196 КБ | README.md:10-15 (390-версии); scripts/shot.mjs | Скриншот документации: витрина экранов и регрессия вёрстки. |
| 43 | `docs/screens/entry-sheet-360.png` | 1080×1920 | README.md:10-15 (390-версия); scripts/shot.mjs | Новая покупка с семейным делением. |
| 44 | `docs/screens/entry-sheet-390.png` | 1170×2532 | README.md:10-15; scripts/shot.mjs | Новая покупка с семейным делением. |
| 45 | `docs/screens/debts-360.png` | 1080×1920 | README.md:10-15 (390-версия); scripts/shot.mjs | Долги: кому и сколько. |
| 46 | `docs/screens/debts-390.png` | 1170×2532 | README.md:10-15; scripts/shot.mjs | Долги: кому и сколько. |
| 47 | `docs/screens/family-sheet-360.png` | 1080×1920 | README.md:10-15 (390-версия); scripts/shot.mjs | Семья в настройках. |
| 48 | `docs/screens/family-sheet-390.png` | 1170×2532 | README.md:10-15; scripts/shot.mjs | Семья в настройках. |
| 49 | `docs/screens/receipt-review-360.png` | 1080×1920 | README.md:10-15 (390-версия); scripts/shot.mjs | Проверка чека: доля на конкретной позиции. |
| 50 | `docs/screens/receipt-review-390.png` | 1170×2532 | README.md:10-15; scripts/shot.mjs | Проверка чека: доля на конкретной позиции. |

README использует восемь `-390.png` (История, Новая покупка, Чек, Деньги, Долги, Статистика, Семья, Настройки), остальные — витрина и визуальная регрессия.

## Тестовые фото чеков

| № | Файл | Размер | Где используется | Зачем |
|---:|---|---|---|---|
| 51 | `samples/receipts/magnit-1-kassopttorg.jpg` | 1316×812, 390 КБ | docs/OCR_RESEARCH.md:7,540-549; docs/CROP_AND_COMPRESSION.md:30; docs/SOURCES.md; ROADMAP.md:205 | Реальное фото чека для исследования OCR/QR; в приложение не входит, автотесты его не грузят. |
| 52 | `samples/receipts/magnit-2-pikabu.jpg` | 2048×3641, 3,3 МБ | docs/OCR_RESEARCH.md:7,540-549; docs/CROP_AND_COMPRESSION.md:30; docs/SOURCES.md; ROADMAP.md:205 | Реальное фото чека для исследования OCR/QR; в приложение не входит, автотесты его не грузят. |
| 53 | `samples/receipts/magnit-3-proseverouralsk.jpg` | 765×1024, 94 КБ | docs/OCR_RESEARCH.md:7,540-549; docs/CROP_AND_COMPRESSION.md:30; docs/SOURCES.md; ROADMAP.md:205 | Реальное фото чека для исследования OCR/QR; в приложение не входит, автотесты его не грузят. |
| 54 | `samples/receipts/paterochka-2-pikabu.jpg` | 2048×3641, 2,6 МБ | docs/OCR_RESEARCH.md:7,540-549; docs/CROP_AND_COMPRESSION.md:30; docs/SOURCES.md; ROADMAP.md:205 | Реальное фото чека для исследования OCR/QR; в приложение не входит, автотесты его не грузят. |
| 55 | `samples/receipts/paterochka-3-fixogram.jpg` | 768×1024, 104 КБ | docs/OCR_RESEARCH.md:7,540-549; docs/CROP_AND_COMPRESSION.md:30; docs/SOURCES.md; ROADMAP.md:205 | Реальное фото чека для исследования OCR/QR; в приложение не входит, автотесты его не грузят. |
| 56 | `samples/receipts/paterochka-4-irecommend.jpg` | 1090×2000, 457 КБ | docs/OCR_RESEARCH.md:7,540-549; docs/CROP_AND_COMPRESSION.md:30; docs/SOURCES.md; ROADMAP.md:205 | Реальное фото чека для исследования OCR/QR; в приложение не входит, автотесты его не грузят. |
| 57 | `samples/synthetic/simple-receipt.png` | 1520×1800, 61 КБ | scripts/e2e-ai.mjs:70; scripts/e2e-scan-states.mjs:36; scripts/make-synthetic-receipt.mjs:50 | Синтетический чек для e2e-скана (без персональных данных). |

Реальные фото (`samples/receipts/`) скачаны из открытых источников; ссылки — в `samples/receipts/SOURCES.md`, замеры — в `docs/OCR_RESEARCH.md`. В APK не попадают, юнит-тесты их не грузят.

## Пользовательские изображения (файлов в репозитории нет)

- **Фото чека** приходит из камеры/галереи/файла (`<input type="file">` в `ReceiptScanSheet.tsx`), хранится как `Blob` в IndexedDB `db.photos` и показывается `<img src={previewUrl}>` ([ReceiptScanSheet.tsx:280](src/features/receipts/ReceiptScanSheet.tsx:280)).
- **Миниатюры** последних 9 чеков — в `db.thumbnails` ([thumbCache.ts](src/features/receipts/thumbCache.ts)), сетка `<img>` в том же шите; оригинал декодируется через `createImageBitmap` только для миниатюры/превью ([preview.ts:143](src/features/receipts/preview.ts:143)).
- **Архив фото** — `receipt-*.jpg` в `Документы/Сдача` (APK) или выбранной папке (веб), см. [photoFolder.ts](src/features/receipts/photoFolder.ts).
- **Бэкап фото не включает** (`photosSkipped`); «Сбросить данные» и очистка старых фото удаляют `db.photos`, кэш миниатюр чистится отдельно.

## Что удалено при чистке

Удалено **350 файлов** (~2,8 МБ) неиспользуемых ассетов и генераторов — продовые иконки и сплэш не тронуты:

- `docs/brand/` — 9 файлов: старые брендовые SVG/PNG и мокапы (`icon-app-512.*`, mono/teal, `icon-mark.svg`, `widget-1x1.svg`, `applied.png`, `icon-app.png`, html).
- `docs/icons/` — 300 файлов: листы сравнения иконочных наборов (`compare*.png/html`) и кэш запросов к Iconify.
- `docs/logo/` — 32 файла: 30 SVG-идей логотипа, лист `ideas.png` и `ideas.html`.
- `shots/` — 2 старых отладочных скриншота (`receipt-row.png`, `stats-donut.png`) и локальный `apk-screen.png`.
- `scripts/` — 7 генераторов, которые создавали только удалённые материалы: `brand-icon.mjs`, `brand-applied.mjs`, `icons-compare.mjs`, `icons-compare-ui.mjs`, `logo-ideas.mjs`, `check-screen.py`, `_qr-flow-debug.mjs`.

`scripts/apply-brand.mjs`, `scripts/icons.mjs`, `scripts/shot.mjs` и `scripts/make-synthetic-receipt.mjs` оставлены: они создают production-иконки, PWA-иконки, скриншоты и тестовую фикстуру.

## Где лежат готовые изображения

- Production-ассеты: [`docs/images/app-icons.zip`](images/app-icons.zip) (30 файлов + `MANIFEST.txt`).
- Сводный лист иконок и сплэша: [`docs/images/app-icons-sheet.png`](images/app-icons-sheet.png).
- Все 49 изображения репозитория: [`docs/images/all-images-sheet.png`](images/all-images-sheet.png).

## Полный список (все 49 файлов по алфавиту)

| № | Файл | Формат | Размер | Байт |
|---:|---|---|---|---:|
| 1 | `android/app/src/main/res/drawable-land-hdpi/splash.png` | PNG | 800×480 | 4833 |
| 2 | `android/app/src/main/res/drawable-land-mdpi/splash.png` | PNG | 480×320 | 2946 |
| 3 | `android/app/src/main/res/drawable-land-xhdpi/splash.png` | PNG | 1280×720 | 8110 |
| 4 | `android/app/src/main/res/drawable-land-xxhdpi/splash.png` | PNG | 1600×960 | 11728 |
| 5 | `android/app/src/main/res/drawable-land-xxxhdpi/splash.png` | PNG | 1920×1280 | 16845 |
| 6 | `android/app/src/main/res/drawable-port-hdpi/splash.png` | PNG | 480×800 | 5539 |
| 7 | `android/app/src/main/res/drawable-port-mdpi/splash.png` | PNG | 320×480 | 3223 |
| 8 | `android/app/src/main/res/drawable-port-xhdpi/splash.png` | PNG | 720×1280 | 9273 |
| 9 | `android/app/src/main/res/drawable-port-xxhdpi/splash.png` | PNG | 960×1600 | 12975 |
| 10 | `android/app/src/main/res/drawable-port-xxxhdpi/splash.png` | PNG | 1280×1920 | 18045 |
| 11 | `android/app/src/main/res/drawable/splash.png` | PNG | 1080×1920 | 15994 |
| 12 | `android/app/src/main/res/mipmap-hdpi/ic_launcher.png` | PNG | 72×72 | 2200 |
| 13 | `android/app/src/main/res/mipmap-hdpi/ic_launcher_foreground.png` | PNG | 162×162 | 2264 |
| 14 | `android/app/src/main/res/mipmap-hdpi/ic_launcher_round.png` | PNG | 72×72 | 2200 |
| 15 | `android/app/src/main/res/mipmap-mdpi/ic_launcher.png` | PNG | 48×48 | 1503 |
| 16 | `android/app/src/main/res/mipmap-mdpi/ic_launcher_foreground.png` | PNG | 108×108 | 1572 |
| 17 | `android/app/src/main/res/mipmap-mdpi/ic_launcher_round.png` | PNG | 48×48 | 1503 |
| 18 | `android/app/src/main/res/mipmap-xhdpi/ic_launcher.png` | PNG | 96×96 | 2790 |
| 19 | `android/app/src/main/res/mipmap-xhdpi/ic_launcher_foreground.png` | PNG | 216×216 | 3039 |
| 20 | `android/app/src/main/res/mipmap-xhdpi/ic_launcher_round.png` | PNG | 96×96 | 2790 |
| 21 | `android/app/src/main/res/mipmap-xxhdpi/ic_launcher.png` | PNG | 144×144 | 4054 |
| 22 | `android/app/src/main/res/mipmap-xxhdpi/ic_launcher_foreground.png` | PNG | 324×324 | 4395 |
| 23 | `android/app/src/main/res/mipmap-xxhdpi/ic_launcher_round.png` | PNG | 144×144 | 4054 |
| 24 | `android/app/src/main/res/mipmap-xxxhdpi/ic_launcher.png` | PNG | 192×192 | 5545 |
| 25 | `android/app/src/main/res/mipmap-xxxhdpi/ic_launcher_foreground.png` | PNG | 432×432 | 6292 |
| 26 | `android/app/src/main/res/mipmap-xxxhdpi/ic_launcher_round.png` | PNG | 192×192 | 5545 |
| 27 | `docs/screens/categories-360.png` | PNG | 1080×1920 | 137237 |
| 28 | `docs/screens/categories-390.png` | PNG | 1170×2532 | 174295 |
| 29 | `docs/screens/categories-sheet-360.png` | PNG | 1080×1920 | 130503 |
| 30 | `docs/screens/categories-sheet-390.png` | PNG | 1170×2532 | 169823 |
| 31 | `docs/screens/history-360.png` | PNG | 1080×1920 | 193269 |
| 32 | `docs/screens/history-390.png` | PNG | 1170×2532 | 265074 |
| 33 | `docs/screens/money-360.png` | PNG | 1080×1920 | 145542 |
| 34 | `docs/screens/money-390.png` | PNG | 1170×2532 | 152848 |
| 35 | `docs/screens/settings-360.png` | PNG | 1080×1920 | 181794 |
| 36 | `docs/screens/settings-390.png` | PNG | 1170×2532 | 237292 |
| 37 | `docs/screens/stats-360.png` | PNG | 1080×1920 | 164571 |
| 38 | `docs/screens/stats-390.png` | PNG | 1170×2532 | 201124 |
| 39 | `public/icon-192.png` | PNG | 192×192 | 4087 |
| 40 | `public/icon-512.png` | PNG | 512×512 | 11131 |
| 41 | `public/icon-maskable-512.png` | PNG | 512×512 | 8028 |
| 42 | `public/icon.svg` | SVG | 512.0×512.0 | 452 |
| 51 | `samples/receipts/magnit-1-kassopttorg.jpg` | JPEG | 1316×812 | 399434 |
| 52 | `samples/receipts/magnit-2-pikabu.jpg` | JPEG | 2048×3641 | 3445809 |
| 53 | `samples/receipts/magnit-3-proseverouralsk.jpg` | JPEG | 765×1024 | 96549 |
| 54 | `samples/receipts/paterochka-2-pikabu.jpg` | JPEG | 2048×3641 | 2678134 |
| 55 | `samples/receipts/paterochka-3-fixogram.jpg` | JPEG | 768×1024 | 106298 |
| 56 | `samples/receipts/paterochka-4-irecommend.jpg` | JPEG | 1090×2000 | 467804 |
| 57 | `samples/synthetic/simple-receipt.png` | PNG | 1520×1800 | 62273 |

_Сгенерировано автоматически из `git ls-files`; листы и zip пересобираются скриптами из этой же папки._
