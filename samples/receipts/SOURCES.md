# Тестовые фото чеков — манифест

6 реальных фотографий чеков Пятёрочка/Магнит для ручной и автоматической проверки OCR-пайплайна.
Файлы используются **только как тестовые данные** (исследование/отладка парсера); права принадлежат
авторам исходных публикаций. Перед публикацией приложения замените их на собственные фото или
синтетические чеки (см. `docs/OCR_RESEARCH.md`, §5.2).

Замеры по этим файлам — в `docs/OCR_RESEARCH.md` (§1.5, §2.3, §3.2, §4.5).

| Файл | Разрешение | Размер | Источник (страница) | Прямой URL изображения |
|---|---|---|---|---|
| `paterochka-2-pikabu.jpg` | 2048×3641 | 2,6 МБ | https://pikabu.ru/story/pyatyorochka_prodayot_podarochnyie_biletyi_po_55_rub_vsegda_berite_i_proveryayte_cheki_11625257 | https://cs15.pikabu.ru/post_img/big/2024/07/21/10/172157928214241992.jpg |
| `paterochka-3-fixogram.jpg` | 768×1024 | 104 КБ | https://fixogram.ru/pyaterochka-21-yanvarya-2025/ | https://fixogram.ru/wp-content/uploads/2025/01/img_20250121_143423-768x1024.jpg |
| `paterochka-4-irecommend.jpg` | 1090×2000 | 457 КБ | https://irecommend.ru/content/tseny-vyrosli-na-vse-dazhe-na-lishnie-tovary-v-cheke-pyaterochka-zato-ryadom-s-domom | https://irecommend.ru/sites/default/files/imagecache/copyright1/user-images/2021842/attach/xFcgL9RnuyeqH7SFDIgA.jpg |
| `magnit-1-kassopttorg.jpg` | 1316×812 | 390 КБ | https://kassopttorg.ru/questions/12694/ | https://kassopttorg.ru/upload/medialibrary/70c/ykpabk5s4zaf37ouv250p1iitl6k1q9l/chek_magnit_atol_55f_zavodskoy_nomer_kassopttorg.jpg |
| `magnit-2-pikabu.jpg` | 2048×3641 | 3,4 МБ | https://pikabu.ru/story/chek_iz_magnita_9967285 | https://cs13.pikabu.ru/post_img/big/2023/02/20/3/167686331215024517.jpg |
| `magnit-3-proseverouralsk.jpg` | 765×1024 | 96 КБ | https://proseverouralsk.ru/istorii/pensionerka-kupivshaya-v-magnite-syr-i-ikru-schitaet-chto-ostalas-bez-skidki-prodavtsy-pokazyvayut-zh/ | https://proseverouralsk.ru/upload/medialibrary/975/975af6a10aa91880c7319d69e2f9d352.jpg |

## Эталонные значения (golden data)

QR декодирован локально `zxing-wasm@3.1.8` (см. §3.2 исследования).

| Файл | QR-строка | Ожидаемый итог | Дата/время | Позиций (примерно) |
|---|---|---|---|---|
| `paterochka-2-pikabu.jpg` | `t=20240721T1752&s=1165.08&fn=7282440500175219&i=153269&fp=2250915181&n=1` | 1165.08 | 21.07.2024 17:52 | ~15 |
| `paterochka-3-fixogram.jpg` | `t=20250121T1432&s=247.96&fn=7380440700005435&i=95259&fp=2996616862&n=1` | 247.96 | 21.01.2025 14:32 | 4 |
| `paterochka-4-irecommend.jpg` | `t=20220705T1832&s=1866.33&fn=9960440301088996&i=152022&fp=2289063011&n=1` | 1866.33 | 05.07.2022 18:32 | ~20 |
| `magnit-1-kassopttorg.jpg` | QR не читается (обрезан) | 623.15 (сумма позиций; OCR: 623.13/623.15) | — | 8 |
| `magnit-2-pikabu.jpg` | QR не читается (блик/изгиб) | 276.05 | — | 4–5 |
| `magnit-3-proseverouralsk.jpg` | QR не читается (засветка) | 409.00 | 27.09.2021 09:09 | 3 |

## Базовые результаты OCR (для регрессии)

Tesseract.js 7, `rus+eng`, PSM 6, сырые JPEG (десктоп, Node 26):

| Файл | Время | `confidence` | Итог, прочитанный Tesseract | Верно? |
|---|---|---|---|---|
| `paterochka-2-pikabu.jpg` | 27,4 с | 44 | «1125.0» (но «БЕЗНАЛИЧНЫМИ 1165.08») | нет |
| `paterochka-3-fixogram.jpg` | 6,4 с | 52 | 247.96 | да |
| `paterochka-4-irecommend.jpg` | 17,8 с | 45 | 1866.33 | да |
| `magnit-1-kassopttorg.jpg` | 5,5 с | 48 | «623 15» | да, после нормализации пробела |
| `magnit-2-pikabu.jpg` | 13,9 с | 48 | — | нет |
| `magnit-3-proseverouralsk.jpg` | 6,4 с | 55 | — | нет |

OCR.space (free, `language=rus`, Engine 2): `paterochka-3` — 1,44 с, итог и реквизиты верны;
`paterochka-2` (сжато до 1237×2200, 390 КБ) — 1,72 с, итог восстановлен как `ПОДЫТОГ−СКИДКА`;
`magnit-1` — 1,44 с, `ИТОГ 623.13` и `623. 15` (верно 623.15); `magnit-3` — 0,77 с, `ИТОГ 409.00`.

## Как пересоздать/добавить

1. Скачайте фото по прямым URL (Referer можно не указывать).
2. Проверьте, что в кадре есть QR (иначе сумма берётся только из текста).
3. Декодируйте QR (`zxing-wasm`, `formats: ['QRCode']`, `tryHarder/tryRotate/tryInvert`).
4. Добавьте строку в таблицы выше и прогоните `docs/OCR_RESEARCH.md` §1.5/§2.3.

