import { useEffect, useState } from 'react'
import { addEntry, createPot } from '@/db/repo'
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
import { Sheet } from '@/ui/Sheet'
import { toast } from '@/ui/toastStore'

/* ------------------------------ Создание -------------------------------- */

/** Эмодзи копилок: только «цели», без товаров и еды */
const POT_EMOJI = ['🎯', '✈️', '💻', '🎓', '🚲', '🎧', '🏠', '🎁', '📱', '🎨', '🐱', '🌴'] as const
const POT_COLORS = ['#3a6fa4', '#2f7d5a', '#6b5a94', '#a4713a', '#4a7a7d', '#8a5a7a'] as const

export function PotCreateSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const [title, setTitle] = useState('')
  const [emojiIndex, setEmojiIndex] = useState(0)
  const [target, setTarget] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)

  useEffect(() => {
    if (!open) return
    setTitle('')
    setEmojiIndex(0)
    setTarget('')
    setError(null)
    setSaving(false)
  }, [open])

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

    const color = POT_COLORS[emojiIndex % POT_COLORS.length] ?? POT_COLORS[0]

    setSaving(true)
    try {
      await createPot({ title: name, emoji: POT_EMOJI[emojiIndex] ?? POT_EMOJI[0], color, targetCents })
      toast.show(`Копилка «${name}» создана`)
      onClose()
    } catch {
      setError('Не удалось создать копилку. Попробуйте ещё раз.')
    } finally {
      setSaving(false)
    }
  }

  return (
    <Sheet open={open} onClose={onClose} title="Новая копилка">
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
          <span className={LABEL_CLASS}>Эмодзи</span>
          <div className="mt-1.5 grid grid-cols-6 gap-1">
            {POT_EMOJI.map((emoji, index) => (
              <button
                key={emoji}
                type="button"
                onClick={() => setEmojiIndex(index)}
                aria-label={`Эмодзи ${emoji}`}
                aria-pressed={emojiIndex === index}
                className={`grid aspect-square place-items-center rounded-[10px] text-[19px] transition-colors ${
                  emojiIndex === index ? 'bg-accent/15 ring-1 ring-accent' : 'bg-surface-2'
                }`}
              >
                {emoji}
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
            <span className="pointer-events-none absolute right-3.5 bottom-3.5 text-[13px] text-ink-muted">
              ₽
            </span>
          </div>
          <span className="mt-1 block text-[13px] text-ink-faint">
            Появится полоса прогресса. Можно оставить пустым.
          </span>
        </label>

        {error ? <ErrorText>{error}</ErrorText> : null}

        <div className="mt-6 flex flex-col gap-2">
          <PrimaryButton onClick={save} disabled={saving}>
            Создать копилку
          </PrimaryButton>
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
            {pot.emoji} {pot.title} · сейчас в копилке {formatMoney(balance)}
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
