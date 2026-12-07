import { useState } from 'react'
import { motion, useReducedMotion } from 'motion/react'
import { useLiveQuery } from 'dexie-react-hooks'
import { db } from '@/db/db'
import { RegularsTab } from '@/features/regulars/RegularsTab'
import { DebtsTab } from '@/features/money/DebtsTab'
import { IncomesTab } from '@/features/money/IncomesTab'
import { SavingsTab } from '@/features/money/SavingsTab'
import { EASE_ENTER, SegmentSwitcher, type MoneyTab } from '@/features/money/parts'
import type { Category } from '@/db/types'

/**
 * Экран «Деньги»: три сегмента на одних и тех же записях.
 * Доходы — поступления за 60 дней, накопления — копилки, долги — кто кому.
 */
export function MoneyPage() {
  const [tab, setTab] = useState<MoneyTab>('incomes')
  const reduced = useReducedMotion()
  const categories = useLiveQuery(() => db.categories.toArray(), [], [] as Category[])

  return (
    <div className="gutter">
      <SegmentSwitcher value={tab} onChange={setTab} />

      <motion.div
        key={tab}
        id={`money-panel-${tab}`}
        role="tabpanel"
        aria-labelledby={`money-tab-${tab}`}
        initial={reduced ? false : { opacity: 0, y: 6 }}
        animate={{ opacity: 1, y: 0 }}
        transition={reduced ? { duration: 0 } : { duration: 0.3, ease: EASE_ENTER }}
      >
        {tab === 'incomes' && <IncomesTab />}
        {tab === 'savings' && <SavingsTab />}
        {tab === 'debts' && <DebtsTab />}
        {tab === 'regulars' && <RegularsTab categories={categories} />}
      </motion.div>
    </div>
  )
}
