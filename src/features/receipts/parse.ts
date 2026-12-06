import { todayISO } from '@/lib/date'

/**
 * Разбор текста чека. Опирается на замеры из docs/OCR_RESEARCH.md:
 * у Пятёрочки и Магнита позиции выглядят как «Название  1.000  129.99  129.99».
 */

const NUM = String.raw`\d{1,6}(?:[ \u00a0]\d{3})*[.,]\d{2}`
const money = (s: string): number =>
  Math.round(
    Number.parseFloat(s.replace(/[ \u00a0]/g, '').replace(',', '.').replace(/\*/g, '')) * 100,
  )

const TOTAL_KOPLATE = /К\s*ОПЛАТЕ[^\d]{0,12}(\d{1,6}(?:[ \u00a0]\d{3})*[.,]\d{2})/i
const TOTAL_ITOG = /(?:^|\n)\s*ИТО?Г[^\d]{0,20}(\d{1,6}(?:[ \u00a0]\d{3})*[.,]\d{2})/i
const TOTAL_POD = /(?:ПОДЫ?ТОГ|СУММА БЕЗ СКИДКИ)[^\d]{0,12}(\d{1,6}(?:[ \u00a0]\d{3})*[.,]\d{2})/i
const CASH = /НАЛИЧНЫМИ[^\d]{0,12}(\d{1,6}(?:[ \u00a0]\d{3})*[.,]\d{2})/i
const CARD = /БЕЗНАЛИЧНЫМИ[^\d]{0,12}(\d{1,6}(?:[ \u00a0]\d{3})*[.,]\d{2})/i

const DATE_RE = /(\d{2})[.\-/](\d{2})[.\-/](\d{2,4})(?:[ ,T]+(\d{1,2}:\d{2}))?/
const FN_RE = /ФН[:\s]*([0-9OoОоlI|]{16})/i
const FD_RE = /ФД[:\s]*([0-9OoОоlI|]{2,10})/i
const FP_RE = /ФП[Д]?[:\s]*([0-9OoОоlI|]{8,12})/i

const ITEM_TAIL =
  /^(?<name>.*?[А-Яа-яЁёA-Za-z].*?)\s+(?<nums>(?:\d{1,6}[.,]\d{2}\*?\s*)+(?:\d{1,3}[.,]\d{1,3}\s*(?:шт|кг|г|л|мл|уп|пач)?\.?\s*)?)$/i

const SKIP_WORDS =
  /ИТОГ|ПОДЫ?ТОГ|СКИДК|НДС|НАЛИЧНЫМИ|БЕЗНАЛИЧНЫМИ|КАССИР|ИНН|ККТ|ФН[:\s]|ФД[:\s]|ФП|БАЛАНС|БОНУС|ЭЛЕКТРОНН|СУММА|СДАЧ|ВОЗВРАТ|ПРИХОД|РАСХОД|ОПЛАТ|№|Х-ОТЧЕТ|ТЕЛ\.|САЙТ|WWW|ПРОГРАММ/i

export interface ParsedItem {
  name: string
  qty: number
  unitCents: number
  sumCents: number
  /** уверенность разбора позиции 0..1 */
  confidence: number
}

export interface ParsedReceipt {
  merchant?: string
  totalCents?: number
  date?: string
  items: ParsedItem[]
  rawText: string
  /** что не сошлось — показываем пользователю спокойным текстом */
  warnings: string[]
}

/** Нормализация текста перед разбором */
export function normalizeText(raw: string): string {
  return raw
    .replace(/\u00a0/g, ' ')
    .replace(/[¦|]/g, ' ')
    .replace(/\r\n?/g, '\n')
    .split('\n')
    .map((line) => line.replace(/[ \t]+/g, ' ').trim())
    .filter((line) => line.length > 0)
    .join('\n')
}

/** Сумма позиции: последний денежный токен в строке */
function pickTotal(text: string): number | undefined {
  for (const re of [TOTAL_KOPLATE, TOTAL_ITOG, TOTAL_POD]) {
    const m = text.match(re)
    if (m?.[1]) {
      const cents = money(m[1])
      if (cents > 0) return cents
    }
  }
  const card = text.match(CARD)?.[1]
  const cash = text.match(CASH)?.[1]
  if (card) return money(card)
  if (cash) return money(cash)
  return undefined
}

/** Позиции: склейка висячих строк и проверка price × qty ≈ sum */
function parseItems(lines: string[]): ParsedItem[] {
  const items: ParsedItem[] = []
  let pending: string | null = null

  const flush = (line: string) => {
    const text = pending ? `${pending} ${line}` : line
    pending = null

    if (SKIP_WORDS.test(text)) return
    const m = text.match(ITEM_TAIL)
    if (!m?.groups) {
      // строка без чисел — возможно, название перенеслось
      if (!/\d/.test(text) && text.length > 2) pending = text
      return
    }
    const name = (m.groups.name ?? '').replace(/[*\s]+$/g, '').trim()
    const numbers = (m.groups.nums ?? '').match(new RegExp(NUM, 'g')) ?? []
    if (numbers.length === 0) return

    const values = numbers.map(money)
    const sum = values[values.length - 1] ?? 0
    if (sum <= 0) return

    // qty: число с единицей измерения или три знака после точки
    const qtyMatch = text.match(/(\d{1,3})[.,](\d{3})\s*(?:шт|кг|г|л|мл|уп|пач)?\.?\s*$/i)
    let qty = 1
    let confidence = 0.6
    if (qtyMatch) {
      qty = Number.parseFloat(`${qtyMatch[1]}.${qtyMatch[2]}`)
      if (qty > 50) qty = 1
    }

    // price: подбираем пару (a × qty ≈ b), берём наибольшее b
    let unit = Math.round(sum / (qty || 1))
    let matched = false
    for (const a of values) {
      for (const b of values) {
        if (a === b) continue
        if (Math.abs(a * qty - b) <= Math.max(2, b * 0.01)) {
          if (b >= sum - 1 && a > 0) {
            unit = a
            matched = true
          }
        }
      }
    }
    if (matched) confidence = 0.95
    if (qty === 1 && values.length >= 2) {
      unit = values[values.length - 2] ?? sum
      confidence = Math.max(confidence, 0.8)
    }

    // мусорные «названия»
    const cyrillic = (name.match(/[А-Яа-яЁё]/g) ?? []).length
    const latin = (name.match(/[A-Za-z]/g) ?? []).length
    if (name.length < 4 || cyrillic + latin < 3) return
    if (/^\d+$/.test(name)) return

    const prev = items[items.length - 1]
    if (prev && prev.name === name && prev.sumCents === sum) return

    items.push({ name, qty: qty > 0 ? qty : 1, unitCents: Math.max(0, Math.round(unit)), sumCents: sum, confidence })
  }

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i]!
    flush(line)
  }
  if (pending) flush(pending)

  return items
}

export function parseReceiptText(rawText: string): ParsedReceipt {
  const text = normalizeText(rawText)
  const lines = text.split('\n')
  const warnings: string[] = []

  const totalCents = pickTotal(text)
  const dateMatch = text.match(DATE_RE)
  let date: string | undefined
  if (dateMatch) {
    const [, d, m, y] = dateMatch
    const year = y && y.length === 4 ? y : `20${y}`
    const iso = `${year}-${m!.padStart(2, '0')}-${d!.padStart(2, '0')}`
    if (!Number.isNaN(Date.parse(iso))) date = iso
  }

  // Название магазина: первая «человеческая» строка без цифр и служебных слов
  const merchant = lines.find(
    (line) =>
      line.length >= 3 &&
      line.length <= 40 &&
      !/\d{2,}/.test(line) &&
      !SKIP_WORDS.test(line) &&
      /[А-Яа-яЁёA-Za-z]{3}/.test(line) &&
      !/ООО|АО|ИП\b/.test(line),
  )

  const items = parseItems(lines)
  const itemsSum = items.reduce((sum, item) => sum + item.sumCents, 0)

  if (items.length === 0) warnings.push('Позиции не распознаны — проверьте сумму и введите вручную.')
  if (totalCents && items.length > 0 && Math.abs(itemsSum - totalCents) > 300) {
    warnings.push('Сумма позиций не совпадает с итогом чека.')
  }
  if (!date) warnings.push('Дата не найдена — поставлена сегодняшняя.')
  if (!totalCents) warnings.push('Итог чека не найден — введите сумму вручную.')

  return {
    ...(merchant ? { merchant } : {}),
    ...(totalCents ? { totalCents } : {}),
    date: date ?? todayISO(),
    items,
    rawText: text,
    warnings,
  }
}

/** Фискальные реквизиты из текста — пригодятся, если QR не читается */
export function extractFiscal(text: string): { fn?: string; fd?: string; fp?: string } {
  const normalizeDigits = (s: string) => s.replace(/[OoОоlI|]/g, (c) => (/[OoОо]/.test(c) ? '0' : '1'))
  const fn = text.match(FN_RE)?.[1]
  const fd = text.match(FD_RE)?.[1]
  const fp = text.match(FP_RE)?.[1]
  return {
    ...(fn ? { fn: normalizeDigits(fn) } : {}),
    ...(fd ? { fd: normalizeDigits(fd) } : {}),
    ...(fp ? { fp: normalizeDigits(fp) } : {}),
  }
}
