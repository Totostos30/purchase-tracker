import { useMemo, useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { motion, useReducedMotion } from 'motion/react'
import { db } from '@/db/db'
import type { Entry, Pot } from '@/db/types'
import { PotSheet, PotTransferSheet, type PotTransfer } from '@/features/money/PotSheets'
import {
  EASE_ENTER,
  EmptyState,
  MoneySummary,
  PrimaryButton,
  ProgressBar,
  SecondaryButton,
  plural,
} from '@/features/money/parts'
import { potBalance } from '@/lib/ledger'
import { formatAmount, formatMoney } from '@/lib/money'
import { Icon, type IconName } from '@/ui/Icon'
import { currencySymbol } from '@/lib/currency'

export function SavingsTab() {
  const [editOpen, setEditOpen] = useState(false)
  /** null — создаём новую копилку, иначе правим выбранную */
  const [editPot, setEditPot] = useState<Pot | null>(null)
  const [transfer, setTransfer] = useState<PotTransfer | null>(null)
  const [transferOpen, setTransferOpen] = useState(false)

  const pots = useLiveQuery(() => db.pots.orderBy('sort').toArray(), [])
  const linked = useLiveQuery(
    () => db.entries.toCollection().filter((entry) => Boolean(entry.potId)).toArray(),
    [],
  )

  const active = useMemo(
    () => (pots ?? []).filter((pot) => pot.archived === 0).sort((a, b) => a.sort - b.sort),
    [pots],
  )

  const archived = useMemo(
    () => (pots ?? []).filter((pot) => pot.archived === 1).sort((a, b) => a.sort - b.sort),
    [pots],
  )

  /** Баланс не уходит в минус: снять больше, чем есть, форма не даст */
  const balances = useMemo(() => {
    const map = new Map<string, number>()
    const entries: Entry[] = linked ?? []
    for (const pot of active) {
      map.set(pot.id, potBalance(entries, pot.id))
    }
    return map
  }, [active, linked])

  const total = useMemo(
    () => active.reduce((sum, pot) => sum + (balances.get(pot.id) ?? 0), 0),
    [active, balances],
  )

  function openTransfer(pot: Pot, mode: 'in' | 'out') {
    setTransfer({ pot, mode })
    setTransferOpen(true)
  }

  function openCreate() {
    setEditPot(null)
    setEditOpen(true)
  }

  function openEdit(pot: Pot) {
    setEditPot(pot)
    setEditOpen(true)
  }

  const loaded = pots !== undefined && linked !== undefined

  return (
    <div className="pt-4">
      {!loaded ? null : active.length === 0 ? (
        <>
          <MoneySummary
            label="Накоплено"
            value="0 ₽"
            valueClass="text-savings"
            caption="Пока ни одной копилки"
          />
          <EmptyState
            title="Копилок нет"
            text="Отложите первые деньги — на билет домой, новый ноутбук или просто на чёрный день."
            actionLabel="Создать копилку"
            onAction={openCreate}
          />
        </>
      ) : (
        <>
          <MoneySummary
            label="Накоплено"
            value={formatMoney(total)}
            valueClass="text-savings"
            caption={`в ${active.length} ${plural(active.length, 'копилке', 'копилках', 'копилках')}`}
          />

          <div className="mt-4">
            <PrimaryButton onClick={openCreate}>
              <Icon name="plus" size={18} />
              Новая копилка
            </PrimaryButton>
          </div>

          <ul className="mt-4 space-y-3">
            {active.map((pot, index) => (
              <PotCard
                key={pot.id}
                pot={pot}
                balance={balances.get(pot.id) ?? 0}
                index={index}
                onMove={openTransfer}
                onEdit={openEdit}
              />
            ))}
          </ul>
        </>
      )}

      {archived.length > 0 && (
        <div className="mt-5">
          <h2 className="pb-2 text-[13px] text-ink-muted">Архив</h2>
          <ul className="space-y-1.5">
            {archived.map((pot) => (
              <li key={pot.id} className="flex items-center gap-2 rounded-[var(--r-sm)] bg-surface-2 px-3 py-2">
                <Icon name={pot.icon as IconName} size={16} className="shrink-0 text-ink-muted" />
                <span className="min-w-0 flex-1 truncate text-[14px] text-ink-muted">{pot.title}</span>
                <SecondaryButton onClick={() => openEdit(pot)}>Изменить</SecondaryButton>
              </li>
            ))}
          </ul>
        </div>
      )}

      <PotSheet open={editOpen} onClose={() => setEditOpen(false)} pot={editPot} />
      <PotTransferSheet
        open={transferOpen}
        onClose={() => setTransferOpen(false)}
        transfer={transfer}
        balance={transfer ? (balances.get(transfer.pot.id) ?? 0) : 0}
      />
    </div>
  )
}

function PotCard({
  pot,
  balance,
  index,
  onMove,
  onEdit,
}: {
  pot: Pot
  balance: number
  index: number
  onMove: (pot: Pot, mode: 'in' | 'out') => void
  onEdit: (pot: Pot) => void
}) {
  const reduced = useReducedMotion()
  const target = Math.max(0, pot.targetCents)
  const ratio = target > 0 ? Math.max(0, Math.min(1, balance / target)) : 0
  const percent = target > 0 ? Math.max(0, Math.min(100, Math.round((balance / target) * 100))) : 0
  const reached = target > 0 && balance >= target
  const negative = balance < 0

  return (
    <motion.li
      initial={reduced ? false : { opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      transition={
        reduced
          ? { duration: 0 }
          : { duration: 0.36, delay: Math.min(index, 5) * 0.04, ease: EASE_ENTER }
      }
      className="rounded-[var(--r-md)] border border-line bg-surface p-4"
    >
      <div className="flex items-start gap-3">
        <span
          className="grid size-10 shrink-0 place-items-center rounded-[10px] text-[19px]"
          style={{ background: `color-mix(in oklab, ${pot.color} 16%, transparent)` }}
          aria-hidden
        >
          <Icon name={pot.icon as IconName} size={20} />
        </span>
        <div className="min-w-0 flex-1">
          <h3 className="truncate text-[17px] font-semibold leading-6">{pot.title}</h3>
          <p className="truncate text-[13px] leading-[18px] text-ink-muted">
            {target > 0
              ? reached
                ? 'Цель набрана'
                : `Цель ${formatMoney(target)}`
              : 'Без цели'}
          </p>
        </div>
        <div className="flex shrink-0 flex-col items-end gap-1">
          <p className={`tnum whitespace-nowrap text-[20px] leading-[26px] ${negative ? 'text-danger' : 'text-savings'}`}>
            {formatMoney(balance)}
          </p>
          <button
            type="button"
            onClick={() => onEdit(pot)}
            aria-label={`Изменить копилку: ${pot.title}`}
            className="relative grid size-8 place-items-center rounded-full bg-surface-2 text-ink-muted after:absolute after:-inset-[3px] after:rounded-full after:content-['']"
          >
            <Icon name="pencil" size={15} />
          </button>
        </div>
      </div>

      {target > 0 && (
        <>
          <div className="mt-3">
            <ProgressBar
              value={ratio}
              color="var(--c-savings)"
              label={`${pot.title}: ${percent}% цели`}
            />
          </div>
          <p className="mt-1.5 text-[13px] leading-[18px] text-ink-muted">
            <span className="tnum">{percent}%</span> ·{' '}
            <span className="tnum">{formatAmount(balance)}</span> из{' '}
            <span className="tnum">{formatAmount(target)}</span>{currencySymbol()}</p>
        </>
      )}

      <div className="mt-3 flex gap-2">
        <SecondaryButton className="flex-1" onClick={() => onMove(pot, 'in')}>
          Отложить
        </SecondaryButton>
        <SecondaryButton
          className="flex-1"
          onClick={() => onMove(pot, 'out')}
          disabled={balance <= 0}
        >
          Снять
        </SecondaryButton>
      </div>
    </motion.li>
  )
}
