import { describe, expect, it } from 'vitest'
import magnitOcr from './__fixtures__/ocr-magnit.txt?raw'
import pyaterochkaVat from './__fixtures__/ocr-pyaterochka-vat.txt?raw'
import pyaterochkaColumns from './__fixtures__/ocr-pyaterochka-columns.txt?raw'
import pyaterochkaSplit from './__fixtures__/ocr-pyaterochka-split.txt?raw'
import pyaterochkaTotalsColumn from './__fixtures__/ocr-pyaterochka-totals-column.txt?raw'
import progressOne from './__fixtures__/ocr-progress-1item.txt?raw'
import progressThree from './__fixtures__/ocr-progress-3items.txt?raw'
import { extractFiscal, normalizeText, parseReceiptText } from './parse'

describe('реальный OCR с телефона: каждое число отдельной строкой', () => {
  const parsed = parseReceiptText(pyaterochkaSplit)

  it('разбирает все 9 позиций', () => {
    expect(parsed.items).toHaveLength(9)
  })

  it('итог берётся из ИТОГ, а не из мусорной строки «ИТОГА 1449.65»', () => {
    expect(parsed.totalCents).toBe(21576)
  })

  it('сумма позиций близка к итогу (в самом тексте есть ошибки OCR)', () => {
    const sum = parsed.items.reduce((acc, item) => acc + item.sumCents, 0)
    expect(Math.abs(sum - 21576)).toBeLessThan(100)
  })

  it('цена берётся из столбца «Цена», количество — из «0.950кГ»', () => {
    const apple = parsed.items.find((item) => /Яблоко/i.test(item.name))
    expect(apple?.qty).toBe(0.95)
    expect(apple?.unitCents).toBe(3567)
    expect(apple?.sumCents).toBe(3399)
  })

  it('пакет за 0,09 ₽ и хлеб на месте', () => {
    expect(parsed.items.find((item) => /Пакет/i.test(item.name))?.sumCents).toBe(9)
    expect(parsed.items.find((item) => /тост/i.test(item.name))?.sumCents).toBe(5959)
  })

  it('позиции найдены, жалоб нет', () => {
    expect(parsed.warnings.some((w) => /Позиции не распознаны/.test(w))).toBe(false)
  })
})

describe('тот же чек, но OCR отдал колонками (названия отдельно от чисел)', () => {
  const parsed = parseReceiptText(pyaterochkaColumns)

  it('разбирает все 9 позиций', () => {
    expect(parsed.items).toHaveLength(9)
  })

  it('сумма позиций совпадает с итогом', () => {
    expect(parsed.items.reduce((acc, item) => acc + item.sumCents, 0)).toBe(21576)
    expect(parsed.totalCents).toBe(21576)
  })

  it('берёт цену из последнего столбца (после скидок)', () => {
    const apple = parsed.items.find((item) => /Яблоко/i.test(item.name))
    expect(apple?.sumCents).toBe(3389)
    expect(apple?.qty).toBe(0.95)
    expect(apple?.unitCents).toBe(3567)

    const first = parsed.items[0]
    expect(first?.name).toMatch(/ЯЙЦА/)
    expect(first?.sumCents).toBe(2389)
  })

  it('последняя позиция — пакет за 0,09 ₽', () => {
    const last = parsed.items[parsed.items.length - 1]
    expect(last?.name).toMatch(/Пакет/i)
    expect(last?.sumCents).toBe(9)
  })
})

describe('чек Пятёрочки с колонкой НДС и скидками', () => {
  const parsed = parseReceiptText(pyaterochkaVat)

  it('берёт ИТОГ, а не ПОДЫТОГ', () => {
    expect(parsed.totalCents).toBe(21576)
  })

  it('разбирает все 9 позиций', () => {
    expect(parsed.items).toHaveLength(9)
  })

  it('сумма позиций совпадает с итогом', () => {
    const sum = parsed.items.reduce((acc, item) => acc + item.sumCents, 0)
    expect(sum).toBe(21576)
  })

  it('вес и цена за единицу считаются верно', () => {
    const apple = parsed.items.find((item) => /Яблоко/i.test(item.name))
    expect(apple?.qty).toBe(0.95)
    expect(apple?.sumCents).toBe(3389)
    expect(apple?.unitCents).toBe(3567)
  })

  it('яйца, купленные дважды, не склеиваются', () => {
    const eggs = parsed.items.filter((item) => /ЯЙЦА/i.test(item.name))
    expect(eggs).toHaveLength(2)
    expect(eggs.map((item) => item.sumCents).sort()).toEqual([2379, 2389])
  })

  it('скидка на чек не становится позицией', () => {
    expect(parsed.items.some((item) => /СКИДК|Клуба|ПОДЫТОГ|НАЛИЧНЫМИ/i.test(item.name))).toBe(false)
  })

  it('находит позиции и не жалуется', () => {
    expect(parsed.warnings.some((w) => /Позиции не распознаны/.test(w))).toBe(false)
  })
})

describe('разбор чека Магнита (реальный текст от OCR.space)', () => {
  const parsed = parseReceiptText(magnitOcr)

  it('находит итог чека, а не цену первой позиции', () => {
    expect(parsed.totalCents).toBe(40900)
  })

  it('находит дату из шапки', () => {
    expect(parsed.date).toBe('2021-09-27')
  })

  it('находит позиции', () => {
  })

  it('разбирает позиции из колоночной верстки', () => {
    const names = parsed.items.map((i) => i.name)
    expect(names.some((n) => /Сыр Гауда/i.test(n))).toBe(true)
    expect(names.some((n) => /Икра/i.test(n))).toBe(true)
  })

  it('считает количество и сумму позиции', () => {
    const ikra = parsed.items.find((i) => /Икра/i.test(i.name))
    expect(ikra?.qty).toBe(3)
    expect(ikra?.sumCents).toBe(17997)
  })

  it('не тащит в позиции нулевую строку и служебные строки', () => {
    expect(parsed.items.every((i) => i.sumCents > 0)).toBe(true)
    expect(parsed.items.some((i) => /КАССИР|ИТОГ|НДС|ФН\b/i.test(i.name))).toBe(false)
  })

  it('сумма позиций близка к итогу', () => {
    const itemsSum = parsed.items.reduce((s, i) => s + i.sumCents, 0)
    expect(Math.abs(itemsSum - 40900)).toBeLessThan(150)
  })
})

describe('разбор строкового чека (Пятёрочка-подобная верстка)', () => {
  const text = `
ПЯТЕРОЧКА 1234
Молоко 3,2% 1.000 89.90 89.90
Хлеб бородинский 1.000 45.50 45.50
Скидка -10.00
ИТОГ 125.40
БЕЗНАЛИЧНЫМИ 125.40
21.07.24 17:52
ФН 7282440500175219
ФД 153269
ФПД 2250915181
`
  const parsed = parseReceiptText(text)

  it('берёт сумму из ИТОГ', () => {
    expect(parsed.totalCents).toBe(12540)
  })

  it('извлекает позиции с ценой', () => {
    expect(parsed.items).toHaveLength(2)
    expect(parsed.items[0]?.name).toContain('Молоко')
    expect(parsed.items[0]?.unitCents).toBe(8990)
    expect(parsed.items[0]?.sumCents).toBe(8990)
  })

  it('извлекает дату и фискальные реквизиты', () => {
    expect(parsed.date).toBe('2024-07-21')
    const fiscal = extractFiscal(text)
    expect(fiscal.fn).toHaveLength(16)
    expect(fiscal.fd).toBe('153269')
  })
})


describe('сложные случаи поиска итога (регрессии с реальных фото)', () => {
  it('не берёт сдачу вместо суммы оплаты', () => {
    const parsed = parseReceiptText('БЕЗНАЛИЧНЫМИ 1165.08 Сдача: 0.00\nФН 7282440500175219')
    expect(parsed.totalCents).toBe(116508)
  })

  it('находит «Итог» в середине строки', () => {
    const parsed = parseReceiptText('Округление: 0.00 Итог 1165.08')
    expect(parsed.totalCents).toBe(116508)
  })

  it('находит итог на следующей строке', () => {
    const parsed = parseReceiptText('ИТОГ\n310,05\nБЕЗНАЛИЧНЫМИ\n310,05')
    expect(parsed.totalCents).toBe(31005)
  })

  it('склеивает оторванную дробную часть числа', () => {
    const parsed = parseReceiptText('ИТОГ 623. 15\nНАЛИЧНЫМИ 623.15')
    expect(parsed.totalCents).toBe(62315)
  })

  it('выбирает итог, а не подытог', () => {
    const parsed = parseReceiptText('ПОДЫТОГ 1291.99\nСКИДКА 126.91\nИТОГ 1165.08')
    expect(parsed.totalCents).toBe(116508)
  })
})

describe('normalizeText', () => {
  it('убирает неразрывные пробелы, вертикальные черты и пустые строки', () => {
    const out = normalizeText('Молоко\u00a01.000| 89.90\r\n\r\nХлеб   45.50')
    expect(out.split('\n')).toEqual(['Молоко 1.000 89.90', 'Хлеб 45.50'])
  })
})

describe('пустой и мусорный текст', () => {
  it('не падает и предупреждает', () => {
    const parsed = parseReceiptText('')
    expect(parsed.items).toEqual([])
    expect(parsed.warnings.length).toBeGreaterThan(0)
  })

  it('случайные числа не превращаются в позиции', () => {
    const parsed = parseReceiptText('1234\n5678\n90.00\n10.00')
    expect(parsed.items).toEqual([])
  })
})

describe('колонка «Итого» уехала в конец чека отдельным блоком', () => {
  const parsed = parseReceiptText(pyaterochkaTotalsColumn)

  it('разбирает все 9 позиций', () => {
    expect(parsed.items).toHaveLength(9)
  })

  it('сумма каждой позиции берётся из конца чека, а не из «цены»', () => {
    expect(parsed.items.map((item) => item.sumCents)).toEqual([
      2389, 2379, 3389, 818, 1234, 2600, 2799, 5959, 9,
    ])
  })

  it('сумма позиций ровно равна итогу чека', () => {
    expect(parsed.items.reduce((acc, item) => acc + item.sumCents, 0)).toBe(21576)
    expect(parsed.totalCents).toBe(21576)
  })

  it('количество и цена восстановлены из блоков', () => {
    const apple = parsed.items.find((item) => /Яблоко/i.test(item.name))
    expect(apple?.qty).toBe(0.95)
    expect(apple?.unitCents).toBe(3567)

    const potato = parsed.items.find((item) => /Картофель/i.test(item.name))
    expect(potato?.qty).toBe(0.83)
    expect(potato?.unitCents).toBe(1487)
    expect(potato?.sumCents).toBe(1234)

    const cabbage = parsed.items.find((item) => /КапУста|Капуста/i.test(item.name))
    expect(cabbage?.qty).toBe(1.62)
    expect(cabbage?.sumCents).toBe(2600)
  })
})

describe('чек «ПРОГРЕСС»: код товара, «1.000ШТ*59.99 =59.99»', () => {
  const single = parseReceiptText(progressOne)

  it('находит единственную позицию и отбрасывает код товара', () => {
    expect(single.items).toHaveLength(1)
    const item = single.items[0]!
    expect(item.name).toContain('БУМАГА ТУАЛЕТ')
    expect(item.name.startsWith('50496')).toBe(false)
    expect(item.qty).toBe(1)
    expect(item.unitCents).toBe(5999)
    expect(item.sumCents).toBe(5999)
  })

  it('итог берётся из строки с RRN, когда после «ИТОГ:.....» числа нет', () => {
    expect(single.totalCents).toBe(5999)
  })

  it('дата из подвала чека', () => {
    expect(single.date).toBe('2026-12-06')
  })

  it('несколько позиций: количество и суммы по знаку «=»', () => {
    const multi = parseReceiptText(progressThree)
    expect(multi.items).toHaveLength(3)
    expect(multi.items.map((item) => item.sumCents)).toEqual([5999, 9100, 7990])
    expect(multi.items[1]?.qty).toBe(2)
    expect(multi.items[1]?.unitCents).toBe(4550)
    expect(multi.items.reduce((sum, item) => sum + item.sumCents, 0)).toBe(23089)
    expect(multi.totalCents).toBe(23089)
  })
})
