import { motion, useReducedMotion } from 'motion/react'
import { Icon } from '@/ui/Icon'

interface AddFabProps {
  hidden: boolean
  open: boolean
  onPress: () => void
}

const SPRING = { type: 'spring', stiffness: 460, damping: 30, mass: 0.9 } as const

/**
 * Центральная кнопка «добавить». Скроллится вместе с таббаром, а при открытом шите
 * плюс поворачивается в крестик — тот же элемент, а не новый.
 */
export function AddFab({ hidden, open, onPress }: AddFabProps) {
  const reduced = useReducedMotion()

  return (
    <motion.button
      type="button"
      onClick={onPress}
      aria-label="Добавить покупку"
      aria-hidden={open || undefined}
      tabIndex={open ? -1 : 0}
      className="fixed left-1/2 grid size-[54px] place-items-center rounded-full bg-accent text-accent-ink shadow-[var(--shadow-fab)] active:scale-95"
      style={{
        zIndex: 'var(--z-fab)',
        bottom: 'calc(var(--tabbar-h) + var(--safe-bottom) + 12px)',
        marginLeft: -27,
      }}
      animate={{ y: hidden ? 96 : 0, rotate: open ? 45 : 0 }}
      transition={reduced ? { duration: 0 } : SPRING}
      whileTap={reduced ? undefined : { scale: 0.93 }}
    >
      <Icon name="plus" size={26} strokeWidth={1.9} />
    </motion.button>
  )
}
