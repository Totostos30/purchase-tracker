/**
 * Настройки ИИ-распознавания чеков.
 *
 * Ключ можно положить двумя способами:
 *  1) в файл `.env.local` (не попадает в git): `VITE_ANYMODEL_KEY=sk-...`
 *  2) прямо в приложении: «Ещё → Распознавание чеков».
 *
 * Значение из настроек важнее файла — так на телефоне можно ввести ключ без пересборки.
 */
export const AI_BASE_URL = 'https://anymodel.org/v1'

/** Показывается как подсказка; реальный id уточняется запросом /models */
export const AI_MODEL_HINT = 'nemotron-3-nano-omni-30b-a3b-reasoning'

/** Ключ из .env.local (пустая строка, если файла нет) */
export const AI_KEY_FROM_ENV: string = (import.meta.env.VITE_ANYMODEL_KEY ?? '').trim()

/** Модель из .env.local — необязательно, по умолчанию ищем Nemotron */
export const AI_MODEL_FROM_ENV: string = (import.meta.env.VITE_ANYMODEL_MODEL ?? '').trim()
