import { todayISO } from '@/lib/date'

/**
 * Разбор текста чека. Опирается на замеры из docs/OCR_RESEARCH.md и проверено
 * на реальном OCR-тексте Магнита (фикстура __fixtures__/ocr-magnit.txt).
 *
 * Две верстки, которые встречаются на практике:
 *  1) «строковая»: Название 1.000 129.99 129.99 — одна строка;
 *  2) «колоночная»: название строкой, ниже цена, цена со скидкой, количество, сумма.
 */

const NUM = String.raw`\d{1,6}(?:[ \u00a0]\d{3})*[.,]\d{2}`
const money = (s: string): number =>
  Math.round(
    Number.parseFloat(s.replace(/[ \u00a0]/g, '').replace(',', '.').replace(/\*/g, '')) * 100,
  )

const DATE_RE = /(\d{2})[.\-/](\d{2})[.\-/](\d{2,4})(?:[ ,T]+(\d{1,2}:\d{2}))?/
const FN_RE = /ФН[:\s]*([0-9OoОоlI|]{16})/i
const FD_RE = /ФД[:\s]*([0-9OoОоlI|]{2,10})/i
const FP_RE = /ФП[Д]?[:\s]*([0-9OoОоlI|]{8,12})/i

const ITEM_TAIL =
  /^(?<name>.*?[А-Яа-яЁёA-Za-z].*?)\s+(?<nums>(?:\d{1,6}[.,]\d{2}\*?\s*)+(?:\d{1,3}[.,]\d{1,3}\s*(?:шт|кг|г|л|мл|уп|пач)?\.?\s*)?)$/i

/** Строка целиком из одного денежного числа: «229.99», «179,97» */
const AMOUNT_ONLY = new RegExp(`^${NUM}\\*?$`)
/** Строка целиком из количества: «1.000», «0,620» */
const QTY_ONLY = /^\d{1,3}[.,]\d{3}$/
/** Строка с буквами (кандидат в название) */
const HAS_WORD = /[А-Яа-яЁёA-Za-z]{3}/

/** Служебные строки: не позиции, не магазин, не итог */
const SKIP_WORDS =
  /ИТОГ|ПОДЫ?ТОГ|СКИДК|НДС|НАЛИЧНЫМИ|БЕЗНАЛИЧНЫМИ|КАССИР|ИНН|ККТ|ФН[:\s]|ФД[:\s]|ФП|БАЛАНС|БОНУС|ЭЛЕКТРОНН|СУММ|СДАЧ|ВОЗВРАТ|ПРИХОД|РАСХОД|ОПЛАТ|№|Х-ОТЧЕТ|ТЕЛ\.|САЙТ|WWW|ПРОГРАММ|ЦЕНА|КОЛ\s*ВО|НАИМЕНОВ|КОЛИЧ|ОКРУГ|ПОЛУЧЕНО|НАЧИСЛЕНО|КАРТА|МЕСТО РАСЧЕТОВ|АКЦИОНЕРН|КАССА|СПАСИБО|ГОРЯЧАЯ|ЛИНИЯ|ТАНДЕР|ЧЕК/i

/** Шапки таблиц и служебные подписи — не магазин */
const HEADER_RE =
  /^(ЦЕНА|КОЛ|ИТОГ|СУММ|СКИДК|НАИМЕН|КОЛИЧ|СТОИМ|НДС|АКЦИ|ТОВАР|ПРИХОД|РАСХОД|КАСС|КАССИР|ИНН|ККТ|ФН|ФД|ФПД|САЙТ|ТЕЛ|МЕСТО|АКЦИОНЕРН|ПОЛУЧЕНО|НАЧИСЛЕНО|БАЛАНС|ОКРУГ|СПАСИБО|ГОРЯЧАЯ|ЧЕК|ПОКУПК)/i

const KNOWN_STORES = [
  'Пятёрочка',
  'Пятерочка',
  'Магнит',
  'ВкусВилл',
  'Вкусвилл',
  'Лента',
  'Ашан',
  'Дикси',
  'Перекрёсток',
  'Перекресток',
  'Самокат',
  'Окей',
  'O’Key',
  'Монетка',
  'Верный',
  'Fix Price',
  'Красное и Белое',
]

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
    // OCR иногда отрывает дробную часть: «623. 15» → «623.15»
    .replace(/(\d)\s*\.\s+(\d{2})(?!\d)/g, '$1.$2')
    .replace(/(\d)\s*,\s+(\d{2})(?!\d)/g, '$1,$2')
}

/**
 * Сумма чека. Смотрим построчно: ключевое слово может стоять в начале строки,
 * в середине («Округление: 0.00 Итог 1165.08») или отдельной строкой над числом.
 * Из чисел на строке берём ПЕРВОЕ после ключевого слова — иначе «БЕЗНАЛИЧНЫМИ 1165.08
 * Сдача: 0.00» вернуло бы сдачу.
 */
function pickTotal(text: string): number | undefined {
  const lines = text.split('\n')
  const keyword = String.raw`(итог|подытог|под\s?ытог|к\s*оплате|сумма без скидки|безналичными|наличными)`
  const inline = new RegExp(`${keyword}[^\\d\\n]{0,14}(${NUM})`, 'gi')
  const standalone = /^\s*(итог|подытог|к\s*оплате|безналичными|наличными)\s*[:.]?\s*$/i

  let best: { value: number; priority: number; index: number } | undefined

  const consider = (value: number, priority: number, index: number) => {
    if (!(value > 0)) return
    if (!best || priority > best.priority || (priority === best.priority && index >= best.index)) {
      best = { value, priority, index }
    }
  }

  lines.forEach((line, index) => {
    const priorityOf = (word: string) => {
      const w = word.toLowerCase()
      if (w.startsWith('итог') || w.startsWith('подытог') || w.startsWith('под ытог')) return 3
      if (w.includes('оплате')) return 3
      if (w.includes('без скидки')) return 2
      return 1
    }

    for (const match of line.matchAll(inline)) {
      consider(money(match[2]!), priorityOf(match[1]!), index)
    }

    if (standalone.test(line)) {
      const next = lines[index + 1]?.trim()
      if (next && AMOUNT_ONLY.test(next)) consider(money(next), 3, index)
    }
  })

  if (best) return best.value

  // Совсем плохой случай: итог и оплата напечатаны в конце столбцом.
  // Тогда берём самое частое число среди последних числовых строк — это обычно ИТОГ/ОПЛАТА.
  const tailAmounts = lines
    .filter((l) => AMOUNT_ONLY.test(l.trim()))
    .slice(-8)
    .map((l) => money(l.trim()))
  if (tailAmounts.length >= 2) {
    const counts = new Map<number, number>()
    for (const value of tailAmounts) counts.set(value, (counts.get(value) ?? 0) + 1)
    let bestValue: number | undefined
    let bestCount = 1
    for (const [value, count] of counts) {
      if (count >= bestCount) {
        bestValue = value
        bestCount = count
      }
    }
    if (bestValue && bestCount >= 2) return bestValue
  }

  return undefined
}

/** Магазин: известные сети, затем «Магазин X», затем первая человеческая строка */
function detectMerchant(lines: string[]): string | undefined {
  const joined = lines.join('\n').toLowerCase()
  for (const store of KNOWN_STORES) {
    if (joined.includes(store.toLowerCase())) return store
  }

  for (const line of lines) {
    // название после слова «Магазин» должно начинаться с заглавной буквы,
    // иначе «Магазин у дома» превратится в «у дома»
    const viaWord = line.match(/Магазин\s+([А-ЯЁA-Z][А-Яа-яЁёA-Za-z0-9\s«»"'.-]{1,30})/)
    if (viaWord?.[1]) {
      const name = viaWord[1].replace(/\s+/g, ' ').trim()
      if (name.length >= 2) return name
    }
  }

  return lines.find(
    (line) =>
      line.length >= 3 &&
      line.length <= 40 &&
      !/\d{2,}/.test(line) &&
      !SKIP_WORDS.test(line) &&
      !HEADER_RE.test(line) &&
      HAS_WORD.test(line) &&
      !/ООО|АО\b|ИП\b/.test(line),
  )
}

/** Разбор позиций в «строковой» верстке */
export function parseLineItems(lines: string[]): ParsedItem[] {
  const items: ParsedItem[] = []
  let pending: string | null = null

  const push = (item: ParsedItem) => {
    const prev = items[items.length - 1]
    if (prev && prev.name === item.name && prev.sumCents === item.sumCents) return
    items.push(item)
  }

  const flush = (line: string) => {
    const pendingName = pending
    pending = null
    const trimmed = line.trim()

    // Строка с НДС — это числа позиции под названием выше:
    // «НДС 10% 39.99 16.10 23.89 1ШТ 23.89» (до скидки, скидка, цена, кол-во, итого)
    if (VAT_LINE.test(trimmed)) {
      if (!pendingName) return // итоговые строки НДС в конце чека
      const item = parseVatItem(pendingName, trimmed)
      if (item) push(item)
      return
    }

    const text = pendingName ? `${pendingName} ${line}` : line
    if (SKIP_WORDS.test(text)) return
    const m = text.match(ITEM_TAIL)
    if (!m?.groups) {
      // название может содержать цифры («…НОВ.300Г», «… 6ШТ»), но денег в нём нет
      if (
        !new RegExp(NUM).test(text) &&
        HAS_WORD.test(text) &&
        text.length > 2 &&
        text.length <= 70 &&
        !HEADER_RE.test(text)
      ) {
        pending = text
      }
      return
    }
    const name = (m.groups.name ?? '').replace(/[*\s]+$/g, '').trim()
    const numbers = (m.groups.nums ?? '').match(new RegExp(NUM, 'g')) ?? []
    if (numbers.length === 0) return

    const values = numbers.map(money)
    const sum = values[values.length - 1] ?? 0
    if (sum <= 0) return

    const qtyMatch = text.match(/(\d{1,3})[.,](\d{3})\s*(?:шт|кг|г|л|мл|уп|пач)?\.?\s*$/i)
    let qty = 1
    let confidence = 0.6
    if (qtyMatch) {
      qty = Number.parseFloat(`${qtyMatch[1]}.${qtyMatch[2]}`)
      if (qty > 50) qty = 1
    }

    let unit = Math.round(sum / (qty || 1))
    let matched = false
    for (const a of values) {
      for (const b of values) {
        if (a === b) continue
        if (Math.abs(a * qty - b) <= Math.max(2, b * 0.01) && b >= sum - 1 && a > 0) {
          unit = a
          matched = true
        }
      }
    }
    if (matched) confidence = 0.95
    if (qty === 1 && values.length >= 2) {
      unit = values[values.length - 2] ?? sum
      confidence = Math.max(confidence, 0.8)
    }

    const cyrillic = (name.match(/[А-Яа-яЁё]/g) ?? []).length
    const latin = (name.match(/[A-Za-z]/g) ?? []).length
    if (name.length < 4 || cyrillic + latin < 3) return
    if (/^\d+$/.test(name)) return

    const prev = items[items.length - 1]
    if (prev && prev.name === name && prev.sumCents === sum) return

    push({
      name,
      qty: qty > 0 ? qty : 1,
      unitCents: Math.max(0, Math.round(unit)),
      sumCents: sum,
      confidence,
    })
  }

  for (const line of lines) flush(line)
  if (pending) flush(pending)
  return items
}

/**
 * Разбор «колоночной» верстки: название (иногда в две строки), затем
 * цена, цена со скидкой, количество и сумма — каждое на своей строке.
 */
export function parseColumnItems(lines: string[]): ParsedItem[] {
  const items: ParsedItem[] = []
  const used = new Set<number>()

  for (let i = 0; i < lines.length; i++) {
    if (used.has(i)) continue
    const line = lines[i]!
    if (!HAS_WORD.test(line)) continue
    if (SKIP_WORDS.test(line) || HEADER_RE.test(line)) continue
    if (AMOUNT_ONLY.test(line)) continue

    // название может расползтись на 2–3 строки без чисел
    let name = line
    let k = i + 1
    while (k < lines.length) {
      const next = lines[k]!
      if (!HAS_WORD.test(next) || AMOUNT_ONLY.test(next) || QTY_ONLY.test(next)) break
      if (SKIP_WORDS.test(next) || HEADER_RE.test(next)) break
      // строка, начинающаяся с числа, — уже не название (а «220г» внутри названия можно)
      if (/^\s*\d/.test(next)) break
      name = `${name} ${next}`
      used.add(k)
      k++
    }

    const values: number[] = []
    let qty = 1
    let last = i
    for (let j = k; j < Math.min(k + 6, lines.length); j++) {
      const l = lines[j]!.trim()
      if (!l) continue
      if (AMOUNT_ONLY.test(l)) {
        values.push(money(l))
        last = j
      } else if (QTY_ONLY.test(l)) {
        const q = Number.parseFloat(l.replace(',', '.'))
        if (q > 0 && q <= 50) qty = q
        last = j
      } else {
        break
      }
    }

    if (values.length < 2) continue
    const sum = values[values.length - 1] ?? 0
    if (sum <= 0) continue

    for (let m = k; m <= last; m++) used.add(m)
    const cleanName = name.replace(/[*\s]+$/g, '').trim()
    if (cleanName.length < 4) continue

    items.push({
      name: cleanName,
      qty,
      unitCents: Math.max(0, Math.round(sum / (qty || 1))),
      sumCents: sum,
      confidence: 0.8,
    })
  }

  return items
}

/**
 * Третий тип верстки, который отдаёт OCR-движок: сначала блок названий,
 * затем блок «1.000 × 89,90», затем блок сумм. Сопоставляем по порядку.
 */
export function parseQtyPriceItems(lines: string[]): ParsedItem[] {
  const qtyPriceRe = /^(\d{1,3}[.,]\d{1,3})\s*[×x*]\s*(\d{1,6}[.,]\d{2})$/
  const pairs: { qty: number; unitCents: number }[] = []
  let lastPairIndex = -1

  for (let i = 0; i < lines.length; i++) {
    const m = lines[i]!.trim().match(qtyPriceRe)
    if (!m) continue
    const qty = Number.parseFloat(m[1]!.replace(',', '.'))
    if (!(qty > 0)) continue
    pairs.push({ qty, unitCents: money(m[2]!) })
    lastPairIndex = i
  }
  if (pairs.length === 0) return []

  // суммы идут сразу после блока «qty × price»
  const sums: number[] = []
  for (let i = lastPairIndex + 1; i < lines.length && sums.length < pairs.length; i++) {
    const l = lines[i]!.trim()
    if (AMOUNT_ONLY.test(l)) sums.push(money(l))
  }

  // названия — блоком выше, без чисел и служебных строк
  const names = lines
    .filter(
      (l) =>
        HAS_WORD.test(l) &&
        !SKIP_WORDS.test(l) &&
        !HEADER_RE.test(l) &&
        !AMOUNT_ONLY.test(l) &&
        !QTY_ONLY.test(l) &&
        !qtyPriceRe.test(l.trim()) &&
        l.length <= 48,
    )
    .slice(-pairs.length)

  return pairs.map((pair, i) => ({
    name: names[i] ?? `Позиция ${i + 1}`,
    qty: pair.qty,
    unitCents: pair.unitCents,
    sumCents: sums[i] ?? Math.round(pair.qty * pair.unitCents),
    confidence: names[i] ? 0.8 : 0.5,
  }))
}

/** Строка с НДС и числами позиции: «НДС 10% 39.99 16.10 23.89 1ШТ 23.89» */
const VAT_LINE = /^НДС\s*\d{1,2}\s*%/i
/** Количество с единицей: «1ШТ», «0.950КГ», «1,620КГ» */
const QTY_UNIT = /(\d{1,3}(?:[.,]\d{1,3})?)\s*(?:ШТ|КГ|ГР|Г|Л|МЛ|УП|ПАЧ)\.?/i

/**
 * Позиция, у которой числа стоят на отдельной строке с НДС.
 * Колонки Пятёрочки: цена до скидки · скидка · цена · количество · итого.
 */
function parseVatItem(name: string, line: string): ParsedItem | null {
  const values = [...line.matchAll(new RegExp(NUM, 'g'))].map((m) => money(m[0]))
  if (values.length < 2) return null

  const sum = values[values.length - 1] ?? 0
  if (sum <= 0) return null

  const qtyMatch = line.match(QTY_UNIT)
  const qty = qtyMatch ? Number.parseFloat(qtyMatch[1]!.replace(',', '.')) : 1
  if (!(qty > 0) || qty > 100) return null

  const unit = Math.round(sum / qty)
  // если в строке есть колонка «цена», она должна совпадать с суммой/кол-вом
  let confidence = 0.85
  const priceColumn = values.length >= 4 ? values[values.length - 2] : undefined
  if (priceColumn !== undefined && Math.abs(priceColumn - unit) <= Math.max(2, unit * 0.02)) {
    confidence = 0.95
  }

  const cleanName = name.replace(/[*\s]+$/g, '').trim()
  if (cleanName.length < 4) return null

  return { name: cleanName, qty, unitCents: Math.max(0, unit), sumCents: sum, confidence }
}

/**
 * «Колоночная» вёрстка Пятёрочки, когда OCR отдаёт сначала блок названий,
 * а потом блок строк с НДС:
 *   Яблоко сезонное 1кг
 *   Свекла 1кг
 *   …
 *   НДС 10% 112.99 77.32 35.67 0.950КГ 33.89
 *   НДС 10% 33.99 16.05 17.94 0.456КГ 8.18
 * Сопоставляем блоки по порядку и считаем цену по последнему столбцу (итого).
 */
export function parseVatBlocks(lines: string[]): ParsedItem[] {
  const names: string[] = []
  const numberLines: string[] = []

  for (const raw of lines) {
    const line = raw.trim()
    if (!line) continue

    if (VAT_LINE.test(line)) {
      const values = [...line.matchAll(new RegExp(NUM, 'g'))]
      if (values.length >= 2) numberLines.push(line)
      continue
    }

    if (SKIP_WORDS.test(line) || HEADER_RE.test(line)) continue
    if (new RegExp(NUM).test(line)) continue
    if (!HAS_WORD.test(line)) continue
    if (/^\d/.test(line)) continue
    if (line.length > 70) continue

    names.push(line)
  }

  const count = numberLines.length
  if (count < 2 || names.length < count) return []

  // берём последние названия: служебные строки в шапке уже отсеяны, а хвост — это позиции
  const aligned = names.slice(names.length - count)
  const items: ParsedItem[] = []
  for (let i = 0; i < count; i++) {
    const item = parseVatItem(aligned[i]!, numberLines[i]!)
    if (item) items.push(item)
  }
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

  const merchant = detectMerchant(lines)

  // Четыре типа вёрстки — берём ту, что ближе к итогу, а при равенстве — где больше позиций
  const candidates = [
    parseLineItems(lines),
    parseColumnItems(lines),
    parseQtyPriceItems(lines),
    parseVatBlocks(lines),
  ]
  const sumOf = (list: ParsedItem[]) => list.reduce((s, item) => s + item.sumCents, 0)
  const target = totalCents ?? 0
  const scored = candidates
    .filter((list) => list.length > 0)
    .map((list) => ({
      list,
      diff: target ? Math.abs(sumOf(list) - target) : 0,
      count: list.length,
    }))
  scored.sort((a, b) => (target ? a.diff - b.diff || b.count - a.count : b.count - a.count))
  const items = scored[0]?.list ?? []

  const itemsSum = sumOf(items)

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
  const normalizeDigits = (s: string) =>
    s.replace(/[OoОоlI|]/g, (c) => (/[OoОо]/.test(c) ? '0' : '1'))
  const fn = text.match(FN_RE)?.[1]
  const fd = text.match(FD_RE)?.[1]
  const fp = text.match(FP_RE)?.[1]
  return {
    ...(fn ? { fn: normalizeDigits(fn) } : {}),
    ...(fd ? { fd: normalizeDigits(fd) } : {}),
    ...(fp ? { fp: normalizeDigits(fp) } : {}),
  }
}
