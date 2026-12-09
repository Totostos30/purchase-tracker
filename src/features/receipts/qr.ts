/** Разбор QR-кода кассового чека (строка ФНС). */

export interface QrReceipt {
  /** 'YYYY-MM-DD' из параметра t */
  date: string
  /** сумма в копейках из s (в QR рубли) */
  sumCents: number
  /** 16 цифр: номер фискального накопителя */
  fn: string
  /** номер фискального документа */
  fd: string
  /** фискальный признак документа */
  fp: string
  /** тип операции: 1 — приход, 2 — возврат прихода и т. п. */
  operation: number
  /** исходная строка без изменений: её и нужно отправлять в ФНС */
  raw: string
  /** ключ дедупликации (fn, i, fp) */
  key: string
}

const DIGITS_FN = /^\d{16}$/
const DIGITS_FP = /^\d{1,10}$/

/**
 * Разбирает строку из QR. Толерантен к дополнительным параметрам и к вариантам
 * разделителей: официальный формат — `t=...&s=...&fn=...&i=...&fp=...&n=...`,
 * но в кассе могут добавлять свои поля.
 */
export function parseFnsQr(raw: string): QrReceipt | null {
  const text = raw.trim()
  if (!text) return null

  // Иногда сканер отдаёт URL целиком
  const queryPart = text.includes('?') ? text.slice(text.indexOf('?') + 1) : text
  const params = new URLSearchParams(queryPart.replace(/^&/, ''))

  const t = params.get('t')
  const s = params.get('s')
  const fn = params.get('fn')
  const fd = params.get('i') ?? params.get('fd')
  const fp = params.get('fp')
  const n = params.get('n')

  if (!t || !s || !fn || !fd || !fp) return null

  const date = parseQrDate(t)
  if (!date) return null

  if (!DIGITS_FN.test(fn)) return null
  if (!DIGITS_FP.test(fp)) return null
  if (!/^\d+$/.test(fd)) return null

  const sum = Number(s.replace(',', '.'))
  if (!Number.isFinite(sum) || sum < 0) return null

  const operation = n ? Number.parseInt(n, 10) : 1
  if (!Number.isFinite(operation)) return null

  return {
    date,
    sumCents: Math.round(sum * 100),
    fn,
    fd,
    fp,
    operation,
    raw: text,
    key: `${fn}-${fd}-${fp}`,
  }
}

/** t=20260115T1430 → '2026-01-15' */
export function parseQrDate(value: string): string | null {
  const match = /^(\d{4})(\d{2})(\d{2})T(\d{2})(\d{2})/.exec(value)
  if (!match) return null

  const [, year, month, day, hours, minutes] = match
  const monthNumber = Number(month)
  const dayNumber = Number(day)
  if (monthNumber < 1 || monthNumber > 12) return null
  if (dayNumber < 1 || dayNumber > 31) return null
  if (Number(hours) > 23 || Number(minutes) > 59) return null

  return `${year}-${month}-${day}`
}

/** Человеческая подпись: «Чек ФНС · 1250,00 ₽» */
export function describeQrReceipt(receipt: QrReceipt): string {
  const rubles = (receipt.sumCents / 100)
    .toLocaleString('ru-RU', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
    .replace(/\u00A0/g, ' ')
  return `Чек ФНС · ${rubles} ₽`
}
