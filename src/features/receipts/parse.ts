import { todayISO } from '@/lib/date'

/**
 * Разбор текста чека. Опирается на замеры из docs/OCR_RESEARCH.md и проверено
 * на реальном OCR-тексте Магнита (фикстура __fixtures__/ocr-magnit.txt).
 *
 * Две верстки, которые встречаются на практике:
 *  1) «строковая»: Название 1.000 129.99 129.99 — одна строка;
 *  2) «колоночная»: название строкой, ниже цена, цена со скидкой, количество, сумма.
 */

const NUM = String.raw`\d{1,6}(?:[ \u00a0]\d{3})*[.,]\d{2}(?!\d)`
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

/** Служебные строки: не позиции и не итог */
const SKIP_WORDS =
  /ИТОГ|ПОДЫ?ТОГ|СКИДК|НДС|НАЛИЧНЫМИ|БЕЗНАЛИЧНЫМИ|КАССИР|ИНН|ККТ|ФН[:\s]|ФД[:\s]|ФП|БАЛАНС|БОНУС|ЭЛЕКТРОНН|СУММ|СДАЧ|ВОЗВРАТ|ПРИХОД|РАСХОД|ОПЛАТ|№|Х-ОТЧЕТ|ТЕЛ\.|САЙТ|WWW|ПРОГРАММ|ЦЕНА|КОЛ\s*ВО|НАИМЕНОВ|КОЛИЧ|ОКРУГ|ПОЛУЧЕНО|НАЧИСЛЕНО|КАРТА|МЕСТО РАСЧЕТОВ|АКЦИОНЕРН|КАССА|СПАСИБО|ГОРЯЧАЯ|ЛИНИЯ|ТАНДЕР|ЧЕК/i

/** Шапки таблиц и служебные подписи */
const HEADER_RE =
  /^(ЦЕНА|КОЛ|ИТОГ|СУММ|СКИДК|НАИМЕН|КОЛИЧ|СТОИМ|НДС|АКЦИ|ТОВАР|ПРИХОД|РАСХОД|КАСС|КАССИР|ИНН|ККТ|ФН|ФД|ФПД|САЙТ|ТЕЛ|МЕСТО|АКЦИОНЕРН|ПОЛУЧЕНО|НАЧИСЛЕНО|БАЛАНС|ОКРУГ|СПАСИБО|ГОРЯЧАЯ|ЧЕК|ПОКУПК)/i
export interface ParsedItem {
  name: string
  qty: number
  unitCents: number
  sumCents: number
  /** уверенность разбора позиции 0..1 */
  confidence: number
  /** внутреннее: денежные значения блока (цена до скидки, скидка, цена) */
  _prices?: number[]
  /** внутреннее: кандидаты количества из блока */
  _qtys?: number[]
}

export interface ParsedReceipt {
  totalCents?: number
  date?: string
  /** 1 — приход, 2 — возврат прихода, 3 — расход, 4 — возврат расхода */
  operationType?: number
  /** фискальные данные из QR: нужны для проверки и дедупликации */
  fiscal?: { fn?: string; fd?: string; fp?: string }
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

interface TotalCandidate {
  value: number
  priority: number
  index: number
}

/**
 * Кандидаты на итог чека. Ключевое слово может стоять в начале строки,
 * в середине («Округление: 0.00 Итог 1165.08») или отдельной строкой,
 * а число — на следующей строке (OCR иногда печатает каждое число отдельно).
 * Из чисел на строке берём ПЕРВОЕ после ключевого слова — иначе
 * «БЕЗНАЛИЧНЫМИ 1165.08 Сдача: 0.00» вернуло бы сдачу.
 */
function collectTotalCandidates(text: string): TotalCandidate[] {
  const lines = text.split('\n')
  const keyword = String.raw`(итог|подытог|под\s?ытог|к\s*оплате|сумма без скидки|безналичными|наличными)`
  const inline = new RegExp(`${keyword}[^\\d\\n]{0,14}(${NUM})`, 'gi')
  const standalone = /^\s*(итог|подытог|к\s*оплате|безналичными|наличными)[\s:.]*$/i

  const priorityOf = (word: string) => {
    const w = word.toLowerCase()
    if (w.startsWith('итог') || w.startsWith('подытог') || w.startsWith('под ытог')) return 3
    if (w.includes('оплате')) return 3
    if (w.includes('без скидки')) return 2
    return 1
  }

  const rrn = new RegExp(`(${NUM})\\s*RRN`, 'gi')
  const out: TotalCandidate[] = []
  const add = (value: number, priority: number, index: number) => {
    if (value > 0) out.push({ value, priority, index })
  }

  lines.forEach((line, index) => {
    for (const match of line.matchAll(inline)) {
      add(money(match[2]!), priorityOf(match[1]!), index)
    }
    // «59.99 RRN 634085884540» — сумма оплаты рядом с RRN
    for (const match of line.matchAll(rrn)) {
      add(money(match[1]!), 3, index)
    }

    if (!standalone.test(line)) return
    // число может оказаться на 1–3 строки ниже: «ИТОГ», «ПОДЫТОГ :», «215.76»
    for (let step = 1; step <= 3; step++) {
      const next = lines[index + step]?.trim()
      if (!next) continue
      if (AMOUNT_ONLY.test(next)) {
        add(money(next), 3, index)
        break
      }
      if (/[А-Яа-яЁёA-Za-z]{2}/.test(next)) break
    }
  })

  // Запасной вариант: в конце чека итог и оплата напечатаны столбцом.
  // Берём самое частое число среди последних числовых строк.
  const tail = lines
    .filter((line) => AMOUNT_ONLY.test(line.trim()))
    .slice(-8)
    .map((line) => money(line.trim()))
  if (tail.length >= 2) {
    const counts = new Map<number, number>()
    for (const value of tail) counts.set(value, (counts.get(value) ?? 0) + 1)
    let value: number | undefined
    let count = 1
    for (const [candidate, hits] of counts) {
      if (hits >= count) {
        value = candidate
        count = hits
      }
    }
    if (value && count >= 2) add(value, 0, lines.length)
  }

  return out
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


/**
 * Вёрстка «код товара + название» и строкой ниже «1.000ШТ*59.99 =59.99»:
 *   50496 БУМАГА ТУАЛЕТ. "ВЕЙРО" ДОМАШНЯЯ 2СЛ 4
 *   1.000ШТ*59.99 =59.99
 * Количество с единицей, знак умножения и сумма после «=».
 */
export function parseUnitPriceLines(lines: string[]): ParsedItem[] {
  const unitPriceRe = /^(\d{1,3}(?:[.,]\d{1,3})?)\s*(?:ШТ|КГ|ГР|Г|Л|МЛ|УП|ПАЧ)\.?\s*[*×x]\s*(\d{1,6}[.,]\d{2})(?:\s*=\s*(\d{1,6}[.,]\d{2}))?$/i
  const items: ParsedItem[] = []

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i]!.trim()
    const m = line.match(unitPriceRe)
    if (!m) continue

    const qty = Number.parseFloat(m[1]!.replace(',', '.'))
    if (!(qty > 0) || qty > 100) continue
    const unitCents = money(m[2]!)
    const sumCents = m[3] ? money(m[3]) : Math.round(qty * unitCents)
    if (sumCents <= 0) continue

    // название — предыдущая «человеческая» строка, без кода товара в начале
    let name = ''
    for (let k = i - 1; k >= Math.max(0, i - 3); k--) {
      const prev = lines[k]!.trim()
      if (!prev) continue
      if (!HAS_WORD.test(prev) || SKIP_WORDS.test(prev) || HEADER_RE.test(prev)) break
      if (AMOUNT_ONLY.test(prev) || QTY_ONLY.test(prev)) continue
      name = prev.replace(/^\d{4,6}\s+/, '').replace(/[*\s]+$/g, '').trim()
      break
    }
    if (name.length < 4) continue

    items.push({
      name,
      qty,
      unitCents,
      sumCents,
      confidence: m[3] ? 0.95 : 0.85,
      _prices: [unitCents, sumCents],
      _qtys: [qty],
    })
  }

  return items
}

/** Строка с НДС и числами позиции: «НДС 10% 39.99 16.10 23.89 1ШТ 23.89» */
const VAT_LINE = /^НДС\s*\d{1,2}\s*%/i
/** Количество с единицей: «1ШТ», «0.950КГ», «1,620КГ» */
const QTY_UNIT = /(\d{1,3}(?:[.,]\d{1,3})?)\s*(?:ШТ|КГ|ГР|Г|Л|МЛ|УП|ПАЧ)\.?/i
/** Строка целиком из количества: «1Шт», «0.950кГ» */
const QTY_TOKEN = /^\d{1,3}(?:[.,]\d{1,3})?\s*(?:ШТ|КГ|ГР|Г|Л|МЛ|УП|ПАЧ)\.?$/i
/** Количество внутри строки: «35.67 0.950КГ» */
const QTY_INLINE = /(\d{1,3}(?:[.,]\d{1,3})?)\s*(?:ШТ|КГ|ГР|Г|Л|МЛ|УП|ПАЧ)(?![А-Яа-яЁё])/gi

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
  const qtyCandidates = [...line.matchAll(QTY_INLINE)].map((m) => Number.parseFloat(m[1]!.replace(',', '.')))
  const qty = qtyMatch ? Number.parseFloat(qtyMatch[1]!.replace(',', '.')) : 1
  if (!(qty > 0) || qty > 100) return null

  let unit = Math.round(sum / qty)
  let confidence = 0.8

  // Колонка «Цена» точнее, чем сумма/количество (OCR иногда путает цифру в итоге):
  // если она близка к расчётной, показываем именно её
  const priceColumn = values.length >= 2 ? values[values.length - 2] : undefined
  if (priceColumn !== undefined && priceColumn > 0) {
    const tolerance = Math.max(3, unit * 0.05)
    if (Math.abs(priceColumn - unit) <= tolerance) {
      unit = priceColumn
      confidence = 0.95
    }
  }

  const cleanName = name.replace(/[*\s]+$/g, '').trim()
  if (cleanName.length < 4) return null

  return {
    name: cleanName,
    qty,
    unitCents: Math.max(0, unit),
    sumCents: sum,
    confidence,
    _prices: values,
    _qtys: qtyCandidates.length > 0 ? qtyCandidates : [qty],
  }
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

/**
 * Пятая вёрстка, которую отдаёт OCR с телефона: каждое число — отдельной строкой.
 *   Яблоко сезонное 1кг
 *   НДС 10%
 *   112.99
 *   77.32
 *   35.67
 *   0.950кГ
 *   33.99
 * Название берём из предыдущей строки, числа — из строк подряд после НДС,
 * последнее число — итого по позиции (после всех скидок).
 */
export function parseVatSplitLines(lines: string[]): ParsedItem[] {
  const items: ParsedItem[] = []

  const push = (item: ParsedItem) => {
    const prev = items[items.length - 1]
    if (prev && prev.name === item.name && prev.sumCents === item.sumCents) return
    items.push(item)
  }

  const nameBefore = (index: number): string | null => {
    for (let k = index - 1; k >= Math.max(0, index - 3); k--) {
      const prev = lines[k]!.trim()
      if (!prev) continue
      if (!HAS_WORD.test(prev)) return null
      if (SKIP_WORDS.test(prev) || HEADER_RE.test(prev)) return null
      if (AMOUNT_ONLY.test(prev) || QTY_TOKEN.test(prev)) return null
      const trailing = prev.match(new RegExp(`(${NUM})\\s*$`))
      const name = (trailing ? prev.slice(0, trailing.index) : prev).trim()
      return name.length >= 3 && name.length <= 70 ? name : null
    }
    return null
  }

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i]!.trim()
    if (!VAT_LINE.test(line)) continue

    const inline = [...line.matchAll(new RegExp(NUM, 'g'))].map((m) => m[0])
    let numbers = inline
    if (numbers.length < 2) {
      numbers = []
      for (let j = i + 1; j < lines.length; j++) {
        const next = lines[j]!.trim()
        if (!next) continue

        // строка с полноценными словами — это уже название следующей позиции
        if (/[А-Яа-яЁёA-Za-z]{3}/.test(next)) break

        // строка может содержать несколько токенов сразу: «35.67 0.950КГ», «34.99 18.94»
        const moneyTokens = [...next.matchAll(new RegExp(NUM, 'g'))].map((m) => m[0])
        const qtyTokens = [...next.matchAll(QTY_INLINE)].map((m) => m[0])
        if (moneyTokens.length > 0 || qtyTokens.length > 0) {
          numbers.push(...moneyTokens, ...qtyTokens)
          continue
        }
        break
      }
    }
    if (numbers.length < 2) continue

    const name = nameBefore(i)
    if (!name) continue

    const parsed = parseVatItem(name, numbers.join(' '))
    if (parsed) push(parsed)
  }

  return items
}
/**
 * Колонка «Итого» иногда печатается отдельным блоком в самом конце чека:
 *   ИтОго
 *   23.89
 *   23.79
 *   …
 * Берём числа сразу после такой строки.
 */
function extractTotalsColumn(lines: string[], limit: number): number[] | null {
  for (let i = lines.length - 1; i >= 0; i--) {
    if (!/^итого\s*[:.]?$/i.test(lines[i]!.trim())) continue
    const values: number[] = []
    for (let j = i + 1; j < lines.length && values.length < limit; j++) {
      const next = lines[j]!.trim()
      if (!next) continue
      if (AMOUNT_ONLY.test(next)) {
        values.push(money(next))
        continue
      }
      if (QTY_TOKEN.test(next)) continue
      break
    }
    if (values.length === limit) return values
  }
  return null
}

/**
 * Если в конце чека нашлась колонка «Итого» ровно по числу позиций —
 * она главнее: суммы и количество в блоках могли «съехать».
 */
function applyTotalsColumn(
  items: ParsedItem[],
  lines: string[],
  totals: { value: number }[],
): ParsedItem[] {
  const column = extractTotalsColumn(lines, items.length)
  if (!column) return items

  // колонка должна сходиться с одним из кандидатов на итог, иначе это чужие числа
  const columnSum = column.reduce((sum, value) => sum + value, 0)
  const looksRight = totals.some(
    (total) => Math.abs(total.value - columnSum) <= Math.max(100, total.value * 0.01),
  )
  if (!looksRight) return items

  return items.map((item, index) => {
    const sumCents = column[index]!
    const prices = item._prices ?? []
    const price = prices.length > 0 ? prices[prices.length - 1]! : 0

    let qty = item.qty
    let unitCents = item.unitCents
    if (price > 0) {
      const target = sumCents / price
      const candidates = item._qtys ?? []
      const matched = candidates.find((value) => Math.abs(value - target) <= Math.max(0.01, target * 0.05))
      qty = matched ?? Math.max(0.001, Math.round(target * 1000) / 1000)
      unitCents = price
    } else if (qty > 0) {
      unitCents = Math.round(sumCents / qty)
    }

    return { ...item, sumCents, qty, unitCents, confidence: Math.max(item.confidence, 0.9) }
  })
}
export function parseReceiptText(rawText: string): ParsedReceipt {
  const text = normalizeText(rawText)
  const lines = text.split('\n')
  const warnings: string[] = []

  const totalCandidates = collectTotalCandidates(text)
  const dateMatch = text.match(DATE_RE)
  let date: string | undefined
  if (dateMatch) {
    const [, d, m, y] = dateMatch
    const year = y && y.length === 4 ? y : `20${y}`
    const iso = `${year}-${m!.padStart(2, '0')}-${d!.padStart(2, '0')}`
    if (!Number.isNaN(Date.parse(iso))) date = iso
  }


  // Пять типов вёрстки и несколько кандидатов на итог: выбираем ПАРУ
  // «список позиций + итог», у которой сумма позиций ближе всего к итогу.
  const lists = [
    parseLineItems(lines),
    parseColumnItems(lines),
    parseQtyPriceItems(lines),
    parseVatBlocks(lines),
    parseVatSplitLines(lines),
    parseUnitPriceLines(lines),
  ]
    .filter((list) => list.length > 0)
    .map((list) => applyTotalsColumn(list, lines, totalCandidates))

  const sumOf = (list: ParsedItem[]) => list.reduce((s, item) => s + item.sumCents, 0)

  let items: ParsedItem[] = []
  let totalCents: number | undefined

  if (lists.length > 0) {
    let best: { list: ParsedItem[]; total?: number; diff: number; count: number; index: number } | null = null
    const options: { total?: number; index: number }[] =
      totalCandidates.length > 0
        ? totalCandidates.map((candidate) => ({ total: candidate.value, index: candidate.index }))
        : [{ total: undefined, index: -1 }]

    for (const list of lists) {
      const sum = sumOf(list)
      for (const option of options) {
        const diff =
          option.total === undefined ? Number.POSITIVE_INFINITY : Math.abs(sum - option.total)
        const better =
          !best ||
          diff < best.diff ||
          (diff === best.diff &&
            (list.length > best.count || (list.length === best.count && option.index > best.index)))
        if (better) {
          best = { list, total: option.total, diff, count: list.length, index: option.index }
        }
      }
    }
    items = best!.list
    totalCents = best!.total
  } else {
    totalCents = [...totalCandidates].sort((a, b) => b.priority - a.priority || b.index - a.index)[0]?.value
  }

  const itemsSum = sumOf(items)

  if (items.length === 0) warnings.push('Позиции не распознаны — проверьте сумму и введите вручную.')
  if (totalCents && items.length > 0 && Math.abs(itemsSum - totalCents) > 300) {
    warnings.push('Сумма позиций не совпадает с итогом чека.')
  }
  if (!date) warnings.push('Дата не найдена — поставлена сегодняшняя.')
  if (!totalCents) warnings.push('Итог чека не найден — введите сумму вручную.')

  return {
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
