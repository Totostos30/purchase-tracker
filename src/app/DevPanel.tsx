import { useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { db } from '@/db/db'
import { clearAllData, seedDemoData } from '@/db/demo'
import { Icon } from '@/ui/Icon'
import { toast } from '@/ui/toastStore'

/**
 * Инструменты разработки: демо-данные и полная очистка.
 * Видны только в дев-режиме (import.meta.env.DEV), в сборке их нет.
 */
export function DevPanel() {
  const [busy, setBusy] = useState(false)
  const count = useLiveQuery(() => db.entries.count(), [], 0)

  async function seed() {
    setBusy(true)
    try {
      await seedDemoData()
      toast.show('Демо-данные загружены: 2 месяца покупок')
    } finally {
      setBusy(false)
    }
  }

  async function wipe() {
    setBusy(true)
    try {
      await clearAllData()
      toast.show('Все данные удалены')
    } finally {
      setBusy(false)
    }
  }

  return (
    <section className="mt-5">
      <h2 className="px-1 pb-2 text-[13px] font-medium tracking-[0.02em] text-ink-muted">
        Для разработки
      </h2>
      <ul className="overflow-hidden rounded-[var(--r-md)] bg-surface">
        <li className="border-b border-line/70">
          <button
            type="button"
            onClick={seed}
            disabled={busy}
            className="flex w-full items-center gap-3 px-3.5 py-3.5 text-left active:bg-surface-2 disabled:opacity-50"
          >
            <span className="grid size-9 place-items-center rounded-[10px] bg-surface-2 text-[16px]" aria-hidden>
              🌱
            </span>
            <span className="flex-1">
              <span className="block text-[16px]">Загрузить демо-данные</span>
              <span className="block text-[13px] text-ink-faint">
                Два месяца покупок, копилка, долги и группа «Готовка еды»
              </span>
            </span>
            <Icon name="chevron-right" size={16} className="text-ink-faint" />
          </button>
        </li>
        <li>
          <button
            type="button"
            onClick={wipe}
            disabled={busy || count === 0}
            className="flex w-full items-center gap-3 px-3.5 py-3.5 text-left active:bg-surface-2 disabled:opacity-50"
          >
            <span className="grid size-9 place-items-center rounded-[10px] bg-surface-2 text-[16px]" aria-hidden>
              🧹
            </span>
            <span className="flex-1">
              <span className="block text-[16px] text-danger">Очистить всё</span>
              <span className="block text-[13px] text-ink-faint">
                Сейчас записей: {count}
              </span>
            </span>
          </button>
        </li>
      </ul>
    </section>
  )
}
