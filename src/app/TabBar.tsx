import { motion, useReducedMotion } from 'motion/react'
import { navItems } from '@/features/registry'
import { useFeatureStore } from '@/features/settings/featureStore'
import { Icon } from '@/ui/Icon'
import { navigate } from '@/lib/router'

interface TabBarProps {
  currentPath: string
  /** открыт ли шит добавления — по этому плюс поворачивается в крестик */
  addOpen: boolean
  onAdd: () => void
}

const SPRING = { type: 'spring', stiffness: 420, damping: 34, mass: 0.8 } as const

/**
 * Нижняя навигация: четыре раздела и «плюс» в центре — всё в одном ряду.
 * Ряд не прячется при скролле: добавление покупки должно быть под пальцем всегда.
 */
export function TabBar({ currentPath, addOpen, onAdd }: TabBarProps) {
  const reduced = useReducedMotion()
  const disabled = useFeatureStore((s) => s.disabled)
  const visible = navItems.filter((f) => !disabled.includes(f.id))
  const left = visible.filter((f) => f.nav?.slot === 'left')
  const right = visible.filter((f) => f.nav?.slot === 'right')

  const item = (f: (typeof navItems)[number]) => {
    const active = currentPath === f.route
    return (
      <button
        key={f.id}
        type="button"
        onClick={() => navigate(f.route!)}
        aria-current={active ? 'page' : undefined}
        className="relative flex h-full flex-col items-center justify-center gap-1 px-2"
      >
        <span className="relative grid place-items-center">
          {active && (
            <motion.span
              layoutId="tab-halo"
              className="absolute -inset-x-2.5 -inset-y-1.5 rounded-full bg-accent/12 transition-transform duration-100 active:scale-[.97]"
              transition={reduced ? { duration: 0 } : SPRING}
            />
          )}
          <Icon
            name={f.nav!.icon}
            size={22}
            className={active ? 'relative text-accent' : 'relative text-ink-faint'}
          />
        </span>
        <span
          className={`text-[11.5px] leading-none tracking-[0.01em] ${
            active ? 'text-ink' : 'text-ink-muted'
          }`}
        >
          {f.nav!.label}
        </span>
      </button>
    )
  }

  return (
    <nav
      aria-label="Основная навигация"
      className="fixed inset-x-0 bottom-0 border-t border-line bg-surface/92 backdrop-blur-lg"
      style={{
        zIndex: 'var(--z-tabbar)',
        paddingBottom: 'var(--safe-bottom)',
        height: 'calc(var(--tabbar-h) + var(--safe-bottom))',
      }}
    >
      <div className="grid h-full grid-cols-5">
        {left.map(item)}

        <div className="relative flex items-center justify-center">
          <motion.button
            type="button"
            onClick={onAdd}
            aria-label={addOpen ? 'Закрыть форму' : 'Добавить покупку'}
            aria-expanded={addOpen}
            className="grid size-[52px] place-items-center rounded-full bg-accent text-accent-ink shadow-[var(--shadow-fab)] active:scale-95"
            style={{ marginTop: -18 }}
            whileTap={reduced ? undefined : { scale: 0.93 }}
          >
            <motion.span
              className="grid place-items-center"
              animate={{ rotate: addOpen ? 45 : 0 }}
              transition={reduced ? { duration: 0 } : SPRING}
            >
              <Icon name="plus" size={26} strokeWidth={1.9} />
            </motion.span>
          </motion.button>
        </div>

        {right.map(item)}
      </div>
    </nav>
  )
}
