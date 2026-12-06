import { describe, expect, it } from 'vitest'
import { AiError, extractJson, parseAiAnswer } from './vision'

/** Так модель обычно отвечает: чистый JSON */
const GOOD = JSON.stringify({
  date: '2026-12-06',
  total: 215.76,
  items: [
    { name: 'Яблоко сезонное', qty: 0.95, price: 35.67, sum: 33.89 },
    { name: 'Молоко 3,2%', qty: 1, price: 89.9, sum: 89.9 },
    { name: 'Пакет', qty: 1, price: 0.09, sum: 0.09 },
  ],
})

describe('разбор ответа ИИ', () => {
  it('достаёт JSON из чистого ответа', () => {
    expect(extractJson(GOOD)?.total).toBe(215.76)
  })

  it('достаёт JSON из ответа в ```json-обёртке', () => {
    const fenced = 'Вот чек:\n```json\n' + GOOD + '\n```\n'
    expect(extractJson(fenced)?.items).toBeInstanceOf(Array)
  })

  it('переводит позиции в копейки и считает цену за единицу', () => {
    const parsed = parseAiAnswer(GOOD)
    expect(parsed.items).toHaveLength(3)
    const apple = parsed.items.find((item) => /Яблоко/i.test(item.name))
    expect(apple?.sumCents).toBe(3389)
    expect(apple?.unitCents).toBe(3567)
    expect(apple?.qty).toBe(0.95)
  })

  it('итог и дата из ответа модели', () => {
    const parsed = parseAiAnswer(GOOD)
    expect(parsed.totalCents).toBe(21576)
    expect(parsed.date).toBe('2026-12-06')
    expect(parsed.warnings).toEqual([])
  })

  it('сумма позиции считается по цене, если модель не дала sum', () => {
    const parsed = parseAiAnswer(
      JSON.stringify({ total: 100, items: [{ name: 'Хлеб', qty: 2, price: 25 }] }),
    )
    expect(parsed.items[0]?.sumCents).toBe(5000)
    expect(parsed.items[0]?.unitCents).toBe(2500)
  })

  it('строки без суммы и названия отбрасываются', () => {
    const parsed = parseAiAnswer(
      JSON.stringify({
        total: 100,
        items: [
          { name: 'Скидка', qty: 1, price: 0, sum: 0 },
          { name: '', qty: 1, price: 10, sum: 10 },
          { name: 'Хлеб', qty: 1, price: 10, sum: 10 },
        ],
      }),
    )
    expect(parsed.items).toHaveLength(1)
    expect(parsed.items[0]?.name).toBe('Хлеб')
  })

  it('принимает числа строками и запятой', () => {
    const parsed = parseAiAnswer(
      JSON.stringify({
        date: '2026-12-06',
        total: '59,99',
        items: [{ name: 'Бумага', qty: '1,000', price: '59,99', sum: '59,99' }],
      }),
    )
    expect(parsed.totalCents).toBe(5999)
    expect(parsed.items[0]?.sumCents).toBe(5999)
  })

  it('нет даты — предупреждение и сегодняшняя дата', () => {
    const parsed = parseAiAnswer(JSON.stringify({ total: 10, items: [{ name: 'Чай', qty: 1, sum: 10 }] }))
    expect(parsed.warnings.some((w) => /Дата не найдена/.test(w))).toBe(true)
    expect(parsed.date).toMatch(/^\d{4}-\d{2}-\d{2}$/)
  })

  it('если модель ответила текстом, работает обычный разбор', () => {
    const text = 'ПЯТЁРОЧКА\nХлеб Бородинский\n89.90\n89.90\nИТОГ\n89.90'
    const parsed = parseAiAnswer(text)
    expect(parsed.items.length).toBeGreaterThan(0)
    expect(parsed.totalCents).toBe(8990)
  })

  it('AiError несёт понятный код', () => {
    const error = new AiError('key', 'нет ключа')
    expect(error.code).toBe('key')
    expect(error.message).toBe('нет ключа')
  })
})
