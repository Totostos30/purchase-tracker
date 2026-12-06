/**
 * Работа с датами в локальном поясе.
 * Формат хранения — 'YYYY-MM-DD' (UTC-сдвиги не участвуют, поэтому день не «уезжает»).
 */

export type ISODate = string

export function toISODate(d: Date): ISODate {
  const y = d.getFullYear()
  const m = String(d.getMonth() + 1).padStart(2, '0')
  const day = String(d.getDate()).padStart(2, '0')
  return `${y}-${m}-${day}`
}

/** Полдень локального дня — страховка от переходов на летнее время */
export function fromISODate(iso: ISODate): Date {
  const [y, m, d] = iso.split('-').map(Number)
  return new Date(y ?? 1970, (m ?? 1) - 1, d ?? 1, 12, 0, 0, 0)
}

export function todayISO(): ISODate {
  return toISODate(new Date())
}

export function addDays(iso: ISODate, days: number): ISODate {
  const d = fromISODate(iso)
  d.setDate(d.getDate() + days)
  return toISODate(d)
}

export function addMonths(iso: ISODate, n: number): ISODate {
  const d = fromISODate(iso)
  d.setMonth(d.getMonth() + n, 1)
  return toISODate(d)
}

export function startOfMonth(iso: ISODate): ISODate {
  return `${iso.slice(0, 7)}-01`
}

export function endOfMonth(iso: ISODate): ISODate {
  const d = fromISODate(iso)
  d.setMonth(d.getMonth() + 1, 0)
  return toISODate(d)
}

/** '2026-12-04' → '2026-12' */
export function monthKey(iso: ISODate): string {
  return iso.slice(0, 7)
}

const WEEKDAYS = ['воскресенье', 'понедельник', 'вторник', 'среда', 'четверг', 'пятница', 'суббота']
const WEEKDAYS_SHORT = ['вс', 'пн', 'вт', 'ср', 'чт', 'пт', 'сб']
const MONTHS = [
  'января', 'февраля', 'марта', 'апреля', 'мая', 'июня',
  'июля', 'августа', 'сентября', 'октября', 'ноября', 'декабря',
]

export function weekdayName(iso: ISODate, short = false): string {
  const i = fromISODate(iso).getDay()
  return (short ? WEEKDAYS_SHORT[i] : WEEKDAYS[i]) ?? ''
}

/** '4 декабря' */
export function dayMonth(iso: ISODate): string {
  const d = fromISODate(iso)
  return `${d.getDate()} ${MONTHS[d.getMonth()]}`
}

/** 'декабрь 2026' */
/** Названия месяцев в именительном падеже: «декабрь 2026» */
const MONTHS_NOM = [
  'январь', 'февраль', 'март', 'апрель', 'май', 'июнь',
  'июль', 'август', 'сентябрь', 'октябрь', 'ноябрь', 'декабрь',
]

export function monthLabel(iso: ISODate): string {
  const d = fromISODate(iso)
  const name = MONTHS_NOM[d.getMonth()] ?? ''
  return `${name} ${d.getFullYear()}`
}

/** Заголовок дня: «Сегодня», «Вчера», иначе «среда, 4 декабря» */
export function dayHeading(iso: ISODate, today = todayISO()): string {
  if (iso === today) return 'Сегодня'
  if (iso === addDays(today, -1)) return 'Вчера'
  return `${weekdayName(iso)}, ${dayMonth(iso)}`
}

/** 'HH:MM' из timestamp */
export function timeOf(ts: number): string {
  const d = new Date(ts)
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`
}

/** Сколько дней между датами (b − a) */
export function daysBetween(a: ISODate, b: ISODate): number {
  const ms = fromISODate(b).getTime() - fromISODate(a).getTime()
  return Math.round(ms / 86_400_000)
}
