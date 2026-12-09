import { create } from 'zustand'

/**
 * Валюта интерфейса. Храним только символ для отображения: сами суммы
 * остаются в минорных единицах (копейках/центах), пересчёта курсов нет.
 *
 * ИИ распознаёт язык чека, но не валюту — поэтому валюту задаёт пользователь.
 */

export interface Currency {
  code: string
  symbol: string
  title: string
}

export const CURRENCIES: Currency[] = [
  { code: 'RUB', symbol: '₽', title: 'Рубль' },
  { code: 'USD', symbol: '$', title: 'Доллар' },
  { code: 'EUR', symbol: '€', title: 'Евро' },
  { code: 'KZT', symbol: '₸', title: 'Тенге' },
  { code: 'BYN', symbol: 'Br', title: 'Белорусский рубль' },
  { code: 'UAH', symbol: '₴', title: 'Гривна' },
  { code: 'GEL', symbol: '₾', title: 'Лари' },
  { code: 'AMD', symbol: '֏', title: 'Драм' },
  { code: 'TRY', symbol: '₺', title: 'Лира' },
  { code: 'CNY', symbol: '¥', title: 'Юань' },
  { code: 'AED', symbol: 'AED', title: 'Дирхам' },
  { code: 'THB', symbol: '฿', title: 'Бат' },
  { code: 'VND', symbol: '₫', title: 'Донг' },
  { code: 'RSD', symbol: 'RSD', title: 'Сербский динар' },
  { code: 'INR', symbol: '₹', title: 'Рупия' },
  { code: 'KRW', symbol: '₩', title: 'Вона' },
]

const KEY = 'pt.currency'
const DEFAULT_CODE = 'RUB'

let active: Currency = CURRENCIES[0]!

export function findCurrency(code: string | null | undefined): Currency {
  return CURRENCIES.find((currency) => currency.code === code) ?? CURRENCIES[0]!
}

/** Символ текущей валюты для форматтеров (синхронно, без хуков) */
export function currencySymbol(): string {
  return active.symbol
}

export function currencyCode(): string {
  return active.code
}

function readStoredCode(): string {
  try {
    return localStorage.getItem(KEY) ?? DEFAULT_CODE
  } catch {
    return DEFAULT_CODE
  }
}

function apply(code: string): Currency {
  active = findCurrency(code)
  try {
    localStorage.setItem(KEY, active.code)
  } catch {
    /* приватный режим */
  }
  return active
}

interface CurrencyState {
  code: string
  setCurrency: (code: string) => void
}

/* Применяем сохранённое значение до первого рендера */
apply(readStoredCode())

export const useCurrencyStore = create<CurrencyState>((set) => ({
  code: active.code,
  setCurrency: (code) => {
    const currency = apply(code)
    set({ code: currency.code })
  },
}))

/** Подписка для компонентов: меняется — перерисовывается приложение */
export function useCurrency(): Currency {
  const code = useCurrencyStore((state) => state.code)
  return findCurrency(code)
}

export function setCurrency(code: string): void {
  useCurrencyStore.getState().setCurrency(code)
}
