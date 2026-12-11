import type { ReactNode } from 'react'
import { motion, useReducedMotion } from 'motion/react'

interface AnimatedAmountProps {
  /** любое изменение значения запускает короткое «проявление» суммы */
  value: number | string
  className?: string
  children: ReactNode
}

/**
 * Сумма мягко проявляется при изменении (200 мс, только opacity/transform).
 * Не перерисовывает текст цифра за цифрой — просто короткий акцент.
 */
export function AnimatedAmount({ value, className, children }: AnimatedAmountProps) {
  const reduced = useReducedMotion()
  if (reduced) return <span className={className}>{children}</span>

  return (
    <motion.span
      key={String(value)}
      className={className}
      style={{ display: 'inline-block' }}
      initial={{ opacity: 0.45, y: 2 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
    >
      {children}
    </motion.span>
  )
}
