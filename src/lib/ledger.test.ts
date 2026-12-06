import { describe, expect, it } from 'vitest'
import type { Category, Entry, Loan } from '@/db/types'
import {
  byCategory,
  cashDelta,
  groupByDay,
  loanState,
  potBalance,
  totals,
} from '@/lib/ledger'

let seq = 0
function entry(partial: Partial<Entry> & Pick<Entry, 'kind' | 'amountCents'>): Entry {
  seq += 1
  return {
    id: `e${seq}`,
    date: '2026-12-04',
    createdAt: 1_700_000_000_000 + seq,
    updatedAt: 1_700_000_000_000 + seq,
    source: 'manual',
    ...partial,
  }
}

const categories: Category[] = [
  { id: 'exp-food', name: 'Продукты', icon: 'shopping-cart', color: '#3f7d58', kind: 'expense', sort: 10, archived: 0 },
  { id: 'exp-cafe', name: 'Кафе', icon: 'coffee', color: '#a4713a', kind: 'expense', sort: 20, archived: 0 },
  { id: 'inc-scholarship', name: 'Стипендия', icon: 'graduation-cap', color: '#2f7d5a', kind: 'income', sort: 10, archived: 0 },
]

describe('cashDelta', () => {
  it('покупка и доход двигают деньги в разные стороны', () => {
    expect(cashDelta({ kind: 'expense', amountCents: 100 })).toBe(-100)
    expect(cashDelta({ kind: 'income', amountCents: 100 })).toBe(100)
  })

  it('переводы в копилку не являются ни доходом, ни расходом по сути', () => {
    expect(cashDelta({ kind: 'save_in', amountCents: 100 })).toBe(-100)
    expect(cashDelta({ kind: 'save_out', amountCents: 100 })).toBe(100)
  })

  it('долги: дал — минус, вернули — плюс', () => {
    expect(cashDelta({ kind: 'loan_out', amountCents: 500 })).toBe(-500)
    expect(cashDelta({ kind: 'loan_out_back', amountCents: 200 })).toBe(200)
    expect(cashDelta({ kind: 'loan_in', amountCents: 500 })).toBe(500)
    expect(cashDelta({ kind: 'loan_in_repaid', amountCents: 200 })).toBe(-200)
  })
})

describe('totals', () => {
  it('считает доходы, покупки и копилки раздельно', () => {
    const t = totals([
      entry({ kind: 'income', amountCents: 800000 }),
      entry({ kind: 'expense', amountCents: 45000 }),
      entry({ kind: 'expense', amountCents: 20000 }),
      entry({ kind: 'save_in', amountCents: 100000 }),
      entry({ kind: 'save_out', amountCents: 30000 }),
      entry({ kind: 'loan_out', amountCents: 50000 }),
      entry({ kind: 'loan_out_back', amountCents: 10000 }),
    ])

    expect(t.incomeCents).toBe(800000)
    expect(t.spentCents).toBe(65000)
    expect(t.savedNetCents).toBe(70000)
    expect(t.lentNetCents).toBe(40000)
    expect(t.netCents).toBe(800000 - 65000 - 70000 - 40000)
  })

  it('пустой период даёт нули', () => {
    expect(totals([])).toEqual({
      incomeCents: 0,
      spentCents: 0,
      savedNetCents: 0,
      lentNetCents: 0,
      borrowedNetCents: 0,
      netCents: 0,
    })
  })
})

describe('groupByDay', () => {
  it('дни идут от новых к старым, внутри дня — от новых записей', () => {
    const days = groupByDay([
      entry({ kind: 'expense', amountCents: 100, date: '2026-12-03', createdAt: 300 }),
      entry({ kind: 'expense', amountCents: 200, date: '2026-12-04', createdAt: 100 }),
      entry({ kind: 'expense', amountCents: 300, date: '2026-12-04', createdAt: 400 }),
      entry({ kind: 'income', amountCents: 900, date: '2026-12-04', createdAt: 200 }),
    ])

    expect(days.map((d) => d.date)).toEqual(['2026-12-04', '2026-12-03'])
    expect(days[0]!.entries.map((e) => e.amountCents)).toEqual([300, 900, 200])
    expect(days[0]!.spentCents).toBe(500)
    expect(days[0]!.incomeCents).toBe(900)
  })
})

describe('byCategory', () => {
  it('сортирует по сумме и считает доли', () => {
    const slices = byCategory(
      [
        entry({ kind: 'expense', amountCents: 300, categoryId: 'exp-food' }),
        entry({ kind: 'expense', amountCents: 100, categoryId: 'exp-food' }),
        entry({ kind: 'expense', amountCents: 600, categoryId: 'exp-cafe' }),
        entry({ kind: 'income', amountCents: 5000, categoryId: 'inc-scholarship' }),
      ],
      categories,
    )

    expect(slices).toHaveLength(2)
    expect(slices[0]!.categoryId).toBe('exp-cafe')
    expect(slices[0]!.share).toBeCloseTo(0.6)
    expect(slices[1]!.count).toBe(2)
    expect(slices[1]!.totalCents).toBe(400)
  })

  it('запись без категории не теряется', () => {
    const slices = byCategory([entry({ kind: 'expense', amountCents: 100 })], categories)
    expect(slices[0]!.name).toBe('Без категории')
  })
})

describe('potBalance', () => {
  it('складывает пополнения и вычитает снятия', () => {
    const entries = [
      entry({ kind: 'save_in', amountCents: 100000, potId: 'p1' }),
      entry({ kind: 'save_in', amountCents: 50000, potId: 'p1' }),
      entry({ kind: 'save_out', amountCents: 20000, potId: 'p1' }),
      entry({ kind: 'save_in', amountCents: 99999, potId: 'p2' }),
      entry({ kind: 'expense', amountCents: 1234, potId: 'p1' }),
    ]
    expect(potBalance(entries, 'p1')).toBe(130000)
    expect(potBalance(entries, 'p2')).toBe(99999)
  })
})

describe('loanState', () => {
  const loan: Loan = {
    id: 'l1',
    person: 'Кирилл',
    direction: 'given',
    principalCents: 500000,
    date: '2026-12-01',
    dueDate: '2026-12-20',
    status: 'open',
    createdAt: 1,
    updatedAt: 1,
  }

  it('считает остаток по частичным возвратам', () => {
    const state = loanState(
      loan,
      [
        entry({ kind: 'loan_out', amountCents: 500000, loanId: 'l1' }),
        entry({ kind: 'loan_out_back', amountCents: 200000, loanId: 'l1' }),
      ],
      '2026-12-10',
    )
    expect(state.repaidCents).toBe(200000)
    expect(state.outstandingCents).toBe(300000)
    expect(state.closed).toBe(false)
    expect(state.daysLeft).toBe(10)
    expect(state.overdue).toBe(false)
  })

  it('просроченный долг', () => {
    const state = loanState(loan, [], '2026-12-25')
    expect(state.daysLeft).toBe(-5)
    expect(state.overdue).toBe(true)
  })

  it('закрывается при полном возврате', () => {
    const state = loanState(
      loan,
      [entry({ kind: 'loan_out_back', amountCents: 500000, loanId: 'l1' })],
      '2026-12-10',
    )
    expect(state.outstandingCents).toBe(0)
    expect(state.closed).toBe(true)
    expect(state.overdue).toBe(false)
  })

  it('«я занял» считает возвраты с другой стороны', () => {
    const taken: Loan = { ...loan, direction: 'taken' }
    const state = loanState(
      taken,
      [entry({ kind: 'loan_in_repaid', amountCents: 100000, loanId: 'l1' })],
      '2026-12-10',
    )
    expect(state.repaidCents).toBe(100000)
    expect(state.outstandingCents).toBe(400000)
  })
})
