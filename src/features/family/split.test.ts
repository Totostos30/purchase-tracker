import { describe, expect, it } from 'vitest'
import { splitEqually } from '@/features/family/split'

describe('деление с семьёй поровну', () => {
  it('без участников вся сумма остаётся мне', () => {
    expect(splitEqually(3389, [])).toEqual({ myCents: 3389, shares: [] })
  })

  it('на двоих: остаток отдаём мне, сумма сходится', () => {
    expect(splitEqually(1000, ['a'])).toEqual({
      myCents: 500,
      shares: [{ memberId: 'a', amountCents: 500 }],
    })
    expect(splitEqually(2389, ['a'])).toEqual({
      myCents: 1195,
      shares: [{ memberId: 'a', amountCents: 1194 }],
    })
  })

  it('1000 на троих: 334 + 333 + 333', () => {
    expect(splitEqually(1000, ['a', 'b'])).toEqual({
      myCents: 334,
      shares: [
        { memberId: 'a', amountCents: 333 },
        { memberId: 'b', amountCents: 333 },
      ],
    })
  })

  it('сумма долей всегда равна сумме покупки', () => {
    for (let total = 2; total <= 200; total += 1) {
      for (let count = 1; count <= 3; count += 1) {
        if (total < count + 1) continue
        const ids = Array.from({ length: count }, (_, index) => `m${index}`)
        const split = splitEqually(total, ids)
        const sum = split.myCents + split.shares.reduce((acc, share) => acc + share.amountCents, 0)
        expect(sum).toBe(total)
        expect(split.myCents).toBeGreaterThan(0)
        expect(split.shares.every((share) => share.amountCents > 0)).toBe(true)
      }
    }
  })

  it('не допускает сумму меньше числа людей', () => {
    expect(() => splitEqually(2, ['a', 'b'])).toThrow()
    expect(() => splitEqually(0, ['a'])).toThrow()
  })

  it('повторяющиеся id не считаются дважды', () => {
    expect(splitEqually(1000, ['a', 'a']).shares).toEqual([
      { memberId: 'a', amountCents: 500 },
    ])
  })
})
