import { useRef, type PointerEvent as ReactPointerEvent } from 'react'
import { motion, useReducedMotion } from 'motion/react'
import { navItems } from '@/features/registry'
import { useFeatureStore } from '@/features/settings/featureStore'
import { Icon } from '@/ui/Icon'
import { navigate } from '@/lib/router'
import { tapHaptic } from '@/lib/haptics'
import { recovery, useRecoveryStore } from '@/features/entries/recoveryStore'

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
  /** Есть ли черновик, к которому можно вернуться (10 секунд после закрытия) */
  const recoverable = useRecoveryStore((s) => s.kind)
  const recovering = Boolean(recoverable) && !addOpen
  const visible = navItems.filter((f) => !disabled.includes(f.id))
  const left = visible.filter((f) => f.nav?.slot === 'left')
  const right = visible.filter((f) => f.nav?.slot === 'right')

  const pointerStart = useRef<{ x: number; y: number } | null>(null)
  const suppressClickUntil = useRef(0)

  /**
   * «Вернуть/сбросить черновик» срабатывает по pointerup, а не click.
   *
   * Шит закрывается вместе с клавиатурой: между pointerdown и click layout
   * успевает сдвинуться, и click отменяется — отсюда был второй тап.
   * pointerup приходит всегда (pointer capture), а синтетический click мы
   * гасим, чтобы он не попал в подложку уже открытого шита.
   */
  function touchAction(action: () => void) {
    return {
      onPointerDown: (event: ReactPointerEvent<HTMLButtonElement>) => {
        pointerStart.current = { x: event.clientX, y: event.clientY }
        try {
          event.currentTarget.setPointerCapture(event.pointerId)
        } catch {
          // старый WebView без pointer capture — сработает обычный click
        }
      },
      onPointerUp: (event: ReactPointerEvent<HTMLButtonElement>) => {
        const start = pointerStart.current
        pointerStart.current = null
        if (!start || event.button !== 0) return
        // Палец уехал — это не тап, а жест
        if (Math.hypot(event.clientX - start.x, event.clientY - start.y) > 16) return
        suppressClickUntil.current = Date.now() + 600
        const swallow = (click: Event) => {
          click.stopPropagation()
          click.preventDefault()
        }
        window.addEventListener('click', swallow, true)
        setTimeout(() => window.removeEventListener('click', swallow, true), 0)
        tapHaptic('light')
        action()
      },
      onClick: () => {
        // Клавиатура и мышь: касание уже обработано в pointerup
        if (Date.now() < suppressClickUntil.current) return
        tapHaptic('light')
        action()
      },
      onPointerCancel: () => {
        pointerStart.current = null
      },
    }
  }

  const item = (
    f: (typeof navItems)[number],
    shift: 'left' | 'right' | 'edge-left' | 'edge-right' | null = null,
  ) => {
    const active = currentPath === f.route
    // Пара «стрелка + крестик» шире одной кнопки: соседние разделы отъезжают,
    // чтобы иконки и подписи не налезали на новые кружки
    const shiftClass =
      shift === 'left'
        ? '-translate-x-5'
        : shift === 'right'
          ? 'translate-x-[22px]'
          : shift === 'edge-left'
            ? '-translate-x-1'
            : shift === 'edge-right'
              ? 'translate-x-1.5'
              : ''
    return (
      <button
        key={f.id}
        type="button"
        onClick={() => navigate(f.route!)}
        aria-current={active ? 'page' : undefined}
        className={`relative flex h-full flex-col items-center justify-center gap-1 px-2 ${shiftClass} ${
          reduced ? '' : 'transition-transform duration-200 ease-out'
        }`}
      >
        <span className="relative grid place-items-center">
          <Icon
            name={f.nav!.icon}
            size={22}
            className={`transition-[color,transform] duration-150 ease-out ${
              active ? 'scale-[1.06] text-accent' : 'scale-100 text-ink-faint'
            }`}
          />
        </span>
        <span
          className={`text-tab leading-none tracking-[0.01em] transition-colors duration-150 ${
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
        {left.map((f, index) =>
          item(
            f,
            recovering && index === left.length - 1
              ? 'left'
              : recovering && index === 0 && left.length > 1
                ? 'edge-left'
                : null,
          ),
        )}

        <div className="relative flex items-center justify-center">
          {recovering ? (
            // Черновик закрыт случайно: стрелка возвращает, серый крестик выбрасывает
            <div className="flex items-center gap-1" style={{ marginTop: -18 }}>
              <button
                type="button"
                {...touchAction(() => recovery.restoreNow())}
                aria-label="Вернуться к черновику"
                className="grid size-[52px] shrink-0 place-items-center rounded-full bg-accent text-accent-ink shadow-[var(--shadow-fab)] active:scale-95"
              >
                <Icon name="arrow-left" size={24} strokeWidth={1.9} />
              </button>
              <button
                type="button"
                {...touchAction(() => recovery.dismissNow())}
                aria-label="Сбросить черновик"
                className="grid size-11 shrink-0 place-items-center rounded-full bg-surface-2 text-ink-muted shadow-[var(--shadow-fab)] active:scale-95"
              >
                <Icon name="close" size={18} strokeWidth={2} />
              </button>
            </div>
          ) : (
            <motion.button
              type="button"
              onClick={() => {
                tapHaptic('light')
                onAdd()
              }}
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
          )}
        </div>

        {right.map((f, index) =>
          item(
            f,
            recovering && index === 0
              ? 'right'
              : recovering && index === right.length - 1 && right.length > 1
                ? 'edge-right'
                : null,
          ),
        )}
      </div>
    </nav>
  )
}
