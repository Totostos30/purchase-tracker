---
name: "Web animation 60fps"
description: "Как доводить анимации до 60 fps в этом проекте: профилирование, типичные причины дропов, проверки, View Transitions и Motion на телефоне."
---

# Анимации на 60 fps

Основа — материал [iart-ai/web-animation-skills](https://github.com/iart-ai/web-animation-skills)
(MIT): `60fps-animation`, `page-transition-animation`, `accessible-animation`,
переписанный под Motion и наш проект.

## Что уже есть в проекте

- `npm run perf` — чанки, время загрузки, длинные задачи, fps на переходах;
- View Transitions в `src/lib/router.ts` (с откатом при `prefers-reduced-motion`);
- spring-переходы Motion в шитах, аудит `npm run audit` на 360/390/412 px.

## Диагностика дропов

1. Открой DevTools → Performance, запиши переход ширины телефона (390 px), включи CPU 4×.
2. Ищи фиолетовые «Recalculate Style / Layout» на кадрах — обычно это анимация
   размеров или чтение `offsetHeight` в цикле анимации.
3. Проверь, что анимируемые элементы не перерисовывают списки: transform у родителя,
   а не у 200 строк.
4. Длинные задачи (> 50 мс) в момент перехода — почти всегда вычисления в render:
   выноси в `useMemo` или Web Worker.

## Правила

- Только `transform` и `opacity`; `will-change` — точечно и снимать после анимации.
- `contain: layout paint` для длинных списков, `content-visibility: auto` — для строк дня.
- Шрифты цифр `tabular-nums` — чтобы суммы не «дышали».
- Не запускать анимацию в обработчике, который сам читает layout.
- Тест: `npm run perf` → `худший кадр < 20 мс`, иначе задача не закрыта.
