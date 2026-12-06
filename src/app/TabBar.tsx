import { motion, useReducedMotion } from 'motion/react'
import { navItems } from '@/features/registry'
import { useFeatureStore } from '@/features/settings/featureStore'
import { Icon } from '@/ui/Icon'
import { navigate } from '@/lib/router'

interface TabBarProps {
  currentPath: string
  hidden: boolean
}

const SPRING = { type: 'spring', stiffness: 420, damping: 34, mass: 0.8 } as const

/**
 * Нижняя навигация. Прячется при скролле вниз и плавно возвращается при скролле вверх —
 * чтобы лента покупок занимала весь экран. Центральная ячейка оставлена под FAB.
 */
export function TabBar({ currentPath, hidden }: TabBarProps) {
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
              className="absolute -inset-x-2.5 -inset-y-1.5 rounded-full bg-accent/12"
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
          className={`text-[12.5px] leading-none tracking-[0.01em] ${
            active ? 'text-ink' : 'text-ink-muted'
          }`}
        >
          {f.nav!.label}
        </span>
      </button>
    )
  }

  return (
    <motion.nav
      aria-label="Основная навигация"
      className="fixed inset-x-0 bottom-0 border-t border-line bg-surface/92 backdrop-blur-lg"
      style={{
        zIndex: 'var(--z-tabbar)',
        paddingBottom: 'var(--safe-bottom)',
        height: 'calc(var(--tabbar-h) + var(--safe-bottom))',
      }}
      animate={{ y: hidden ? '105%' : '0%' }}
      transition={reduced ? { duration: 0 } : SPRING}
    >
      <div className="grid h-full grid-cols-5">
        {left.map(item)}
        <div aria-hidden />
        {right.map(item)}
      </div>
    </motion.nav>
  )
}
