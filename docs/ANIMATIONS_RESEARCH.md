# Анимации: что нашлось в вебе и как это оценивать

Отчёт по поиску через firecrawl: ИИ-скиллы для анимаций, библиотеки готовых
анимированных компонентов, датасеты. Внизу — оценка скиллов, которые нашёл пользователь.

Данные собраны 7 декабря 2026: звёзды/даты — через GitHub API
(`docs/animations-repos.json`, `docs/animations-repos-detail.json`),
метрики датасетов — через Hugging Face API (`docs/animations-datasets.json`).

## 1. Скиллы для агентов

| Репозиторий | ★ | Скиллов | Лицензия | Что внутри | Обновлён |
|---|---|---|---|---|---|
| [emilkowalski/skills](https://github.com/emilkowalski/skills) | 63 481 | 21 | MIT | Скриллы про решения в UI: `animate`, `animation-performance`, `choreograph`, `find-animation-opportunities`, `fix-layout-shift`, `apple-design` | 2026-12-02 |
| [iart-ai/web-animation-skills](https://github.com/iart-ai/web-animation-skills) | 132 | 9 | MIT | `gsap-web`, `svg-animation`, `lottie-animation`, `micro-interaction`, `page-transition-animation`, `60fps-animation`, `accessible-animation` | 2026-11-11 |
| [frankxai/awesome-motion-design-agent-skills](https://github.com/frankxai/awesome-motion-design-agent-skills) | 342 | 5 | CC0 | `motion-director`, `web-motion-auditor`, `site-motion-excellence-director`, `remotion-video-agent` + каталог GSAP/Motion/Rive/Lottie | 2026-12-07 |
| [NiazMorshed2007/reanimate](https://github.com/NiazMorshed2007/reanimate) | 3 527 | 1 | MIT | Обратная инженерия анимации с сайта/видео: записывает оригинал, собирает копию, сравнивает кадры | 2026-10-31 |
| [Limonchik-D/motion-workbench](https://github.com/Limonchik-D/motion-workbench) | 0 | 2 | не указана | `motion-library` (поиск компонентов в shadcn-реестрах), `motion-compose` (создание/перенос анимации) | 2026-11-19 |
| [freshtechbro/claudedesignskills](https://github.com/freshtechbro/claudedesignskills) | 1 510 | 90 | MIT | Огромный набор: `animated-component-libraries`, `motion-framer`, `gsap-scrolltrigger`, `lottie-animations`, 3D | 2025-11-20 |
| [artemnovitckii/claude-animation-skills](https://github.com/artemnovitckii/claude-animation-skills) | 2 179 | 11 | MIT | Анимации для reels: low-poly, voxel, Kurzgesagt, карты, графики — **не про интерфейсы** | 2026-12-06 |

## 2. Библиотеки готовых компонентов

По обзору [10 trending animated UI libraries](https://dev.to/jay_sarvaiya_reactjs/10-trending-animated-ui-component-libraries-2025-edition-1af4)
и [сравнению Aceternity vs Magic UI](https://uiarchives.com/blog/aceternity-ui-vs-magic-ui):

- **Magic UI** — 20+ компонентов под shadcn, всё на Motion; часть бесплатно, часть в Pro.
- **Aceternity UI** — «hero»-секции и визуальные эффекты, Next.js + Motion; копируется как код.
- **Cult UI** — MIT, shadcn-совместимые «пряные» дополнения.
- **Eldora UI, Syntax UI, Hover.dev, Animata, LunarUI** — точечные эффекты и микро-анимации.
- Для нас ближе всего не «лендинговые» библиотеки, а паттерны Motion: spring, layoutId, AnimatePresence.

## 3. Датасеты (для обучения моделей, не для приложения)

| Датасет | Скачиваний | ♥ | Лицензия | Смысл |
|---|---|---|---|---|
| [LottieSVG-10M](https://huggingface.co/datasets/LottieGPT/LottieSVG-10M) | 2 683 | 9 | CC-BY-NC-SA-4.0 | 10 млн пар «Lottie → SVG» |
| [LottieAnimation-660K](https://huggingface.co/datasets/LottieGPT/LottieAnimation-660K) | 2 775 | 6 | CC-BY-NC-SA-4.0 | 660 тыс. анимаций Lottie |
| [MMLottie-2M](https://huggingface.co/datasets/OmniLottie/MMLottie-2M) | 798 | 33 | CC-BY-NC-SA-4.0 | 2 млн Lottie + текстовые описания |
| [MMLottieBench](https://huggingface.co/datasets/OmniLottie/MMLottieBench) | 145 | 15 | CC-BY-NC-SA-4.0 | Бенчмарк «описание → анимация» |
| [AniMINT](https://huggingface.co/datasets/pubacc/AniMINT) | 1 432 | 0 | CC-BY-NC-ND-4.0 | Намерение → анимация (нельзя изменять) |

Все — **некоммерческие** лицензии (NC/ND) и весят гигабайты: для нашего приложения
бесполезны, интересны только как данные для обучения/исследований.

## 4. Оценка скиллов пользователя

Оценки — по двум осям: **польза для нашего проекта** (React 19 + Motion, офлайн PWA/APK,
60 fps, reduced-motion) и **качество материала** (авторитет автора, плотность, актуальность).

| Репозиторий | Польза | Качество | Итог |
|---|---|---|---|
| [emilkowalski/skills](https://github.com/emilkowalski/skills) | **9,5/10** | **9,5/10** | Must-have. 63k звёзд, MIT, автор Sonner/Vaul, работал в Vercel и Linear. Скиллы не «вставляют код», а помогают принимать решения: когда анимировать, как не сломать layout, как найти места, где анимация вообще нужна. Прямо про наш случай: `animation-performance`, `fix-layout-shift`, `choreograph`, `find-animation-opportunities`. |
| [iart-ai/web-animation-skills](https://github.com/iart-ai/web-animation-skills) | **8/10** | **7,5/10** | Полезно точечно: `micro-interaction`, `page-transition-animation`, `60fps-animation`, `accessible-animation` — это ровно наши задачи. Минус: сильный уклон в GSAP (мы на Motion), поэтому код из скиллов придётся переводить. 132 звезды — мало для проверки временем, но материал конкретный. |
| [frankxai/awesome-motion-design-agent-skills](https://github.com/frankxai/awesome-motion-design-agent-skills) | **7,5/10** | **7/10** | Ценность — в «доктрине» и проверках: `web-motion-auditor` (аудит анимации), правило «static hierarchy first», «проектируй reduced-motion, а не просто отключай», проверка на реальных устройствах. CC0 — можно брать без ограничений. Минус: часть скиллов про видео/Remotion, нам не нужна. |
| [NiazMorshed2007/reanimate](https://github.com/NiazMorshed2007/reanimate) | **7/10** | **8/10** | Сильная идея: снимает анимацию с референса (сайт, mp4, gif, Lottie), собирает копию и **сравнивает кадры**, пока движение не совпадёт. Для нас полезно, когда нужно «как в этом приложении». Минусы: нужен Bun, репозиторий 60 МБ, 323 файла примеров — тяжёлый; 1 скилл, не набор. |
| [Limonchik-D/motion-workbench](https://github.com/Limonchik-D/motion-workbench) | **4/10** | **5/10** | Полезная задумка (`motion-library` ищет компоненты в shadcn-реестрах, `motion-compose` переносит анимацию с проверкой клавиатуры и reduced-motion), но репозиторию 0 звёзд, создан и обновлён в один день, **лицензия не указана** — в проект брать рискованно. Можно подсмотреть структуру `SKILL.md`, но не как зависимость. |

### Итоговая рекомендация

1. **Взять в работу `emilkowalski/skills`** — как «мнение эксперта» при решениях об анимациях.
2. **Дополнить `iart-ai/web-animation-skills`** — конкретно `60fps-animation` и `page-transition-animation`,
   переписав паттерны на Motion.
3. **Держать `frankxai/...` как чек-лист аудита** — перед релизами.
4. **`reanimate` — по потребности**: когда нужно повторить чужую анимацию.
5. **`motion-workbench` — только как пример оформления скилла**, не внедрять.

## 5. Что это даёт нашему приложению

- **Анимации переходов**: View Transitions API + Motion; цели — 60 fps и отсутствие layout shift.
- **Микро-анимации**: нажатия, сохранение суммы, чек-лист дня — короткие (120–200 мс) spring-переходы.
- **Проверка**: добавить в `npm run perf` сценарий «переходы + свежесть кадра» и порог: худший кадр < 20 мс.
- **Reduced motion**: уже поддерживается; в новых компонентах — обязательная ветка.
- **Датасеты не нужны**: лицензии NC/ND и объём гигабайт; наши анимации — про интерфейс, а не про видео.
