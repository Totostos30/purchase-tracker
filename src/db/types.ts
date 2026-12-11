/**
 * Модель данных. Деньги — в копейках (целые), даты — 'YYYY-MM-DD' (локальные).
 */

/** Что за движение денег. Один тип записи на все случаи жизни. */
export type EntryKind =
  | 'expense' // покупка
  | 'income' // доход
  | 'save_in' // в копилку
  | 'save_out' // из копилки
  | 'loan_out' // дал в долг
  | 'loan_out_back' // мне вернули долг
  | 'loan_in' // взял в долг
  | 'loan_in_repaid' // я вернул долг

export type EntrySource = 'manual' | 'receipt' | 'qr' | 'recurring' | 'import'

export interface Entry {
  id: string
  kind: EntryKind
  amountCents: number
  /** 'YYYY-MM-DD' — локальная дата операции */
  date: string
  createdAt: number
  updatedAt: number
  categoryId?: string
  groupId?: string
  potId?: string
  loanId?: string
  /** Название записи: позиция чека или то, что ввёл пользователь */
  title?: string
  /** На сколько частей поделили покупку (1 — целиком, 2–4 — общая покупка) */
  split?: number
  /** Полная сумма покупки до деления с семьёй: amountCents — только моя доля */
  familyTotalCents?: number
  note?: string
  tags?: string[]
  source: EntrySource
  receiptId?: string
}

export type CategoryKind = 'expense' | 'income'

export interface Category {
  id: string
  name: string
  /** имя иконки Lucide (см. `src/ui/Icon.tsx`) */
  icon: string
  /** hex, используется для чипа и графика */
  color: string
  kind: CategoryKind
  sort: number
  /** 0 — активна, 1 — в архиве (в списках не показывается, в статистике остаётся) */
  archived: 0 | 1
  /** встроенные категории нельзя удалить, только переименовать/архивировать */
  system?: boolean
}

export interface Group {
  id: string
  title: string
  /** имя иконки Lucide */
  icon?: string
  color?: string
  note?: string
  createdAt: number
  updatedAt: number
}

export interface Pot {
  id: string
  title: string
  /** имя иконки Lucide */
  icon: string
  color: string
  /** цель в копейках, 0 — без цели */
  targetCents: number
  sort: number
  archived: 0 | 1
  createdAt: number
  updatedAt: number
}

export type LoanDirection = 'given' | 'taken'

export interface Loan {
  id: string
  person: string
  direction: LoanDirection
  principalCents: number
  /** 'YYYY-MM-DD' */
  date: string
  dueDate?: string
  note?: string
  status: 'open' | 'closed'
  createdAt: number
  updatedAt: number
  /** Семейный долг: к кому относится (агрегированный, не ручной) */
  memberId?: string
  source?: 'manual' | 'family'
}

/** Член семьи: с кем делим покупки */
export interface FamilyMember {
  id: string
  name: string
  archived: 0 | 1
  sort: number
  createdAt: number
  updatedAt: number
}

/** Доля члена семьи в конкретной покупке (entry) */
export interface FamilyShare {
  id: string
  entryId: string
  memberId: string
  /** К какому семейному долгу относится (можно закрыть только целиком) */
  loanId: string
  amountCents: number
  createdAt: number
}

export interface Receipt {
  id: string
  entryId: string
  source: 'ocr' | 'qr' | 'manual'
  totalCents?: number
  rawText?: string
  /** Фискальные данные из QR: fn (номер ФН), fd (номер ФД), fp (ФПД) */
  fiscal?: { fn: string; fd: string; fp: string; kind?: string }
  confidence?: number
  photoId?: string
  createdAt: number
}

export interface ReceiptItem {
  id: string
  entryId: string
  name: string
  qty: number
  unitCents: number
  sumCents: number
  categoryId?: string
  /** как определили категорию */
  matchedBy?: 'dict' | 'manual' | 'default'
}

/** Выученный словарь «нормализованное название продукта → категория» */
export interface ProductAlias {
  /** ключ — нормализованное название (нижний регистр, без цифр и веса) */
  name: string
  categoryId: string
  hits: number
  updatedAt: number
}

export interface Photo {
  id: string
  blob: Blob
  width: number
  height: number
  createdAt: number
}

export interface SettingRow {
  key: string
  value: unknown
}

/** Регулярный расход: подписка, проездной, квартплата */
export interface Regular {
  id: string
  title: string
  amountCents: number
  categoryId?: string
  /** как часто списывается */
  period: 'week' | 'month'
  /** день месяца 1–28 для месячных */
  dayOfMonth?: number
  /** день недели 0–6 для недельных (0 — воскресенье) */
  weekday?: number
  /** 'YYYY-MM-DD' последнего списания: чтобы не было дублей */
  lastChargedISO?: string
  active: 0 | 1
  createdAt: number
  updatedAt: number
}

/** Кэш ответа модели по хэшу фото: повторный скан не тратит запрос */
export interface AiCacheRow {
  /** sha-256 содержимого фото */
  hash: string
  /** готовый JSON распознавания */
  payload: string
  createdAt: number
}

/**
 * Миниатюра фото чека из папки. Живёт в IndexedDB, поэтому переживает
 * перезапуск приложения: превью не пересобираются из оригиналов каждый раз.
 */
export interface Thumbnail {
  /** имя файла фото — по нему же ищем миниатюру */
  key: string
  name: string
  blob: Blob
  width: number
  height: number
  createdAt: number
}


