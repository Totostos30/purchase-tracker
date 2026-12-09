import { useEffect, useState } from 'react'
import { db } from '@/db/db'
import { addEntry, createPot, updatePot } from '@/db/repo'
import type { Pot } from '@/db/types'
import {
  AmountField,
  Chip,
  ErrorText,
  LABEL_CLASS,
  PrimaryButton,
  SecondaryButton,
} from '@/features/money/parts'
import { todayISO } from '@/lib/date'
import { formatAmount, formatMoney, parseMoneyInput } from '@/lib/money'
import { Icon, type IconName } from '@/ui/Icon'
import { Sheet } from '@/ui/Sheet'
import { toast } from '@/ui/toastStore'
import { currencySymbol } from '@/lib/currency'

/* --------------------------- Создание и правка -------------------------- */

/** Эмодзи копилок: только «цели», без товаров и еды */
const POT_ICONS = [
  'target',
  'plane',
  'laptop',
  'graduation-cap',
  'bike',
  'headphones',
  'house',
  'gift',
  'smartphone',
  'palette',
  'cat',
  'palmtree',
] as const
const POT_COLORS = ['#3a6fa4', '#2f7d5a', '#6b5a94', '#a4713a', '#4a7a7d', '#8a5a7a'] as const

/**
 * Один шит на создание и правку копилки: `pot` есть — редактируем все параметры
 * (название, эмодзи, цвет, цель), можно отправить в архив или удалить пустую.
 */
export function PotSheet({
  open,
  onClose,
  pot,
}: {
  open: boolean
  onClose: () => void
  pot: Pot | null
}) {
  const isEdit = pot !== null
  const [title, setTitle] = useState('')
  const [icon, setIcon] = useState<IconName>(POT_ICONS[0]!)
  const [color, setColor] = useState<string>(POT_COLORS[0])
  const [target, setTarget] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)

  useEffect(() => {
    if (!open) return
    setTitle(pot?.title ?? '')
    setIcon((pot?.icon as IconName) ?? POT_ICONS[0]!)
    setColor(pot?.color ?? POT_COLORS[0])
    setTarget(pot?.targetCents ? String(pot.targetCents / 100).replace('.', ',') : '')
    setError(null)
    setSaving(false)
  }, [open, pot])

  async function save() {
    if (saving) return

    const name = title.trim()
    if (!name) {
      setError('Введите название — по нему копилка будет в списке')
      return
    }

    let targetCents = 0
    if (target.trim()) {
      const parsed = parseMoneyInput(target)
      if (parsed === null || parsed <= 0) {
        setError('Цель должна быть больше нуля или пустой')
        return
      }
      targetCents = parsed
    }

    setSaving(true)
    try {
      if (pot) {
        await updatePot(pot.id, { title: name, icon, color, targetCents })
        toast.show(`Копилка «${name}» обновлена`)
      } else {
        await createPot({ title: name, icon, color, targetCents })
        toast.show(`Копилка «${name}» создана`)
      }
      onClose()
    } catch {
      setError('Не удалось сохранить копилку. Попробуйте ещё раз.')
    } finally {
      setSaving(false)
    }
  }

  async function archive() {
    if (!pot) return
    const toArchive = pot.archived === 0
    await updatePot(pot.id, { archived: toArchive ? 1 : 0 })
    toast.show(
      toArchive ? `«${pot.title}» в архиве — движения сохранились` : `«${pot.title}» вернулась в список`,
      toArchive
        ? {
            label: 'Вернуть',
            onClick: () => {
              void updatePot(pot.id, { archived: 0 })
            },
          }
        : undefined,
    )
    onClose()
  }

  async function remove() {
    if (!pot) return
    const moves = await db.entries.where('potId').equals(pot.id).count()
    if (moves > 0) {
      setError(`В копилке ${moves} движений — удалить нельзя, отправьте в архив`)
      return
    }
    await db.pots.delete(pot.id)
    toast.show(`Копилка «${pot.title}» удалена`)
    onClose()
  }

  return (
    <Sheet open={open} onClose={onClose} title={isEdit ? 'Копилка' : 'Новая копилка'}>
      <div className="pb-2">
        <label className="block">
          <span className={LABEL_CLASS}>Название</span>
          <input
            value={title}
            onChange={(event) => {
              setTitle(event.target.value.slice(0, 24))
              setError(null)
            }}
            maxLength={24}
            placeholder="Например, На билет"
            enterKeyHint="done"
            className="mt-1.5 min-h-[52px] w-full rounded-[var(--r-sm)] border border-line bg-surface px-3.5 py-3 text-[16px] outline-none placeholder:text-ink-faint focus:border-accent"
          />
        </label>

        <div className="mt-4">
          <span className={LABEL_CLASS}>Иконка</span>
          <div className="mt-1.5 grid grid-cols-6 gap-1">
            {POT_ICONS.map((choice) => (
              <button
                key={choice}
                type="button"
                onClick={() => setIcon(choice)}
                aria-label={`Иконка ${choice}`}
                aria-pressed={icon === choice}
                className={`grid aspect-square place-items-center rounded-[10px] transition-colors ${
                  icon === choice ? 'bg-accent/15 text-accent ring-1 ring-accent' : 'bg-surface-2 text-ink'
                }`}
              >
                <Icon name={choice} size={20} />
              </button>
            ))}
          </div>
        </div>

        <div className="mt-4">
          <span className={LABEL_CLASS}>Цвет</span>
          <div className="mt-1.5 flex gap-2">
            {POT_COLORS.map((value) => (
              <button
                key={value}
                type="button"
                onClick={() => setColor(value)}
                aria-label={`Цвет ${value}`}
                aria-pressed={color === value}
                className={`grid size-11 place-items-center rounded-full ${
                  color === value ? 'ring-2 ring-ink/40 ring-offset-2 ring-offset-base' : ''
                }`}
                style={{ background: value }}
              >
                {color === value && <Icon name="check" size={16} className="text-white" strokeWidth={2.4} />}
              </button>
            ))}
          </div>
        </div>

        <label className="mt-4 block">
          <span className={LABEL_CLASS}>Цель</span>
          <div className="relative">
            <input
              value={target}
              onChange={(event) => {
                setTarget(event.target.value)
                setError(null)
              }}
              inputMode="decimal"
              enterKeyHint="done"
              placeholder="Необязательно"
              className="mt-1.5 min-h-[52px] w-full rounded-[var(--r-sm)] border border-line bg-surface px-3.5 py-3 pr-10 text-[16px] outline-none placeholder:text-ink-faint focus:border-accent"
            />
            <span className="pointer-events-none absolute right-3.5 bottom-3.5 text-[13px] text-ink-muted">{currencySymbol()}</span>
          </div>
          <span className="mt-1 block text-[13px] text-ink-faint">
            Появится полоса прогресса. Можно оставить пустым.
          </span>
        </label>

        {error ? <ErrorText>{error}</ErrorText> : null}

        <div className="mt-6 flex flex-col gap-2">
          <PrimaryButton onClick={save} disabled={saving}>
            {isEdit ? 'Сохранить' : 'Создать копилку'}
          </PrimaryButton>

          {isEdit && (
            <div className="flex gap-2">
              <SecondaryButton className="flex-1" onClick={archive}>
                {pot?.archived === 1 ? 'Вернуть' : 'В архив'}
              </SecondaryButton>
              <SecondaryButton className="flex-1" onClick={remove}>
                Удалить
              </SecondaryButton>
            </div>
          )}

          <SecondaryButton onClick={onClose}>Отмена</SecondaryButton>
        </div>
      </div>
    </Sheet>
  )
}

/* ------------------------------ Перемещение ----------------------------- */

export interface PotTransfer {
  pot: Pot
  mode: 'in' | 'out'
}

export function PotTransferSheet({
  open,
  onClose,
  transfer,
  balance,
}: {
  open: boolean
  onClose: () => void
  transfer: PotTransfer | null
  /** баланс на момент открытия шита */
  balance: number
}) {
  const [amount, setAmount] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)

  useEffect(() => {
    if (!open || !transfer) return
    setAmount('')
    setError(null)
    setSaving(false)
  }, [open, transfer])

  const mode = transfer?.mode ?? 'in'
  const pot = transfer?.pot

  async function save() {
    if (saving || !pot) return

    const cents = parseMoneyInput(amount)
    if (cents === null || cents <= 0) {
      setError('Введите сумму больше нуля')
      return
    }
    if (mode === 'out' && cents > balance) {
      setError(`В копилке ${formatMoney(balance)} — снять больше не получится`)
      return
    }

    setSaving(true)
    try {
      await addEntry({
        kind: mode === 'in' ? 'save_in' : 'save_out',
        amountCents: cents,
        date: todayISO(),
        potId: pot.id,
      })
      toast.show(
        mode === 'in' ? `Отложено в «${pot.title}»` : `Снято из «${pot.title}»`,
      )
      onClose()
    } catch {
      setError('Не удалось сохранить. Попробуйте ещё раз.')
    } finally {
      setSaving(false)
    }
  }

  return (
    <Sheet
      open={open}
      onClose={onClose}
      title={mode === 'in' ? 'Отложить в копилку' : 'Снять из копилки'}
    >
      <div className="pb-2">
        {pot ? (
          <p className="text-[13px] leading-[18px] text-ink-muted">
            <Icon name={pot.icon as IconName} size={14} className="mr-1 inline align-[-2px]" />
            {pot.title} · сейчас в копилке {formatMoney(balance)}
          </p>
        ) : null}

        <AmountField
          value={amount}
          onChange={(next) => {
            setAmount(next)
            setError(null)
          }}
          autoFocus
          invalid={Boolean(error)}
        />
        {error ? <ErrorText>{error}</ErrorText> : null}

        {mode === 'out' && balance > 0 ? (
          <div className="mt-3">
            <Chip onClick={() => setAmount(formatAmount(balance))}>Весь остаток</Chip>
          </div>
        ) : null}

        <div className="mt-6 flex flex-col gap-2">
          <PrimaryButton onClick={save} disabled={saving}>
            {mode === 'in' ? 'Отложить' : 'Снять'}
          </PrimaryButton>
          <SecondaryButton onClick={onClose}>Отмена</SecondaryButton>
        </div>
      </div>
    </Sheet>
  )
}
