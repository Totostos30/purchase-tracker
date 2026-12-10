import { describe, expect, it } from 'vitest'
import { nextScrollLeft } from '@/lib/wheelScroll'

describe('колесо мыши в горизонтальном ряду', () => {
  it('двигает ряд вбок на дельту колеса', () => {
    expect(nextScrollLeft(0, 120, 900)).toBe(120)
    expect(nextScrollLeft(300, -120, 900)).toBe(180)
  })

  it('не выходит за край', () => {
    expect(nextScrollLeft(850, 200, 900)).toBe(900)
    expect(nextScrollLeft(50, -200, 900)).toBe(0)
  })

  it('если прокручивать некуда — остаёмся на месте', () => {
    expect(nextScrollLeft(0, 120, 0)).toBe(0)
    expect(nextScrollLeft(0, 120, -5)).toBe(0)
  })

  it('битые числа не превращаются в NaN', () => {
    expect(nextScrollLeft(Number.NaN, 10, 100)).toBe(0)
    expect(nextScrollLeft(0, Number.NaN, 100)).toBe(0)
    expect(nextScrollLeft(0, 10, Number.NaN)).toBe(0)
  })
})
