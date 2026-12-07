import { motion, useReducedMotion } from 'motion/react'
import type { ReactNode } from 'react'

interface StubPageProps {
  eyebrow?: string
  title: string
  intro?: string
  items?: string[]
  children?: ReactNode
}

/**
 * Временные экраны фаз 0–1. Каждый заменяется настоящей фичей отдельным коммитом,
 * поэтому заглушка живёт в общем app/, а не в features/.
 */
export function StubPage({ eyebrow, title, intro, items, children }: StubPageProps) {
  const reduced = useReducedMotion()

  return (
    <div className="px-5 pt-2">
      {eyebrow && <p className="text-[13px] font-medium text-ink-faint">{eyebrow}</p>}
      <h1 className="mt-1 text-[24px] font-semibold leading-[1.15] tracking-[-0.02em]">{title}</h1>
      {intro && <p className="mt-2 max-w-[38ch] text-[14px] leading-[1.5] text-ink-muted">{intro}</p>}

      {items && (
        <ul className="mt-6 space-y-2.5">
          {items.map((text, i) => (
            <motion.li
              key={text}
              className="flex items-start gap-3 rounded-[var(--r-md)] bg-surface px-4 py-3 text-[14px] leading-snug text-ink"
              initial={reduced ? false : { opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: reduced ? 0 : 0.04 * i, duration: 0.3, ease: [0.16, 1, 0.3, 1] }}
            >
              <span className="mt-[7px] size-1.5 shrink-0 rounded-full bg-accent transition-transform duration-100 active:scale-[.97]" aria-hidden />
              <span>{text}</span>
            </motion.li>
          ))}
        </ul>
      )}

      {children}
    </div>
  )
}
