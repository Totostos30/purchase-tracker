import { AnimatePresence, motion, useReducedMotion } from 'motion/react'
import { useToastStore } from '@/ui/toastStore'

/**
 * Тост над таббаром. Появление снизу пружиной, уход — быстрый фейд.
 * С кнопкой «Отменить» живёт дольше (5.2 с), без неё — 2.6 с.
 */
export function Toaster() {
  const item = useToastStore((s) => s.item)
  const hide = useToastStore((s) => s.hide)
  const reduced = useReducedMotion()

  return (
    <div
      className="pointer-events-none fixed inset-x-0 flex justify-center px-5"
      style={{
        zIndex: 'var(--z-toast)',
        bottom: 'calc(var(--tabbar-h) + var(--safe-bottom) + 76px)',
      }}
      aria-live="polite"
      role="status"
    >
      <AnimatePresence>
        {item && (
          <motion.div
            key={item.id}
            className="pointer-events-none flex w-full max-w-[420px] items-center gap-3 rounded-full bg-ink px-4 py-2.5 text-[14px] text-base shadow-[0_10px_30px_-10px_rgb(0_0_0/0.5)]"
            initial={reduced ? { opacity: 0 } : { opacity: 0, y: 14, scale: 0.96 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 6, transition: { duration: 0.16, ease: [0.4, 0, 1, 1] } }}
            transition={{ type: 'spring', stiffness: 380, damping: 34 }}
          >
            <span className="min-w-0 flex-1 truncate">{item.message}</span>
            {item.action && (
              <button
                type="button"
                onClick={() => {
                  item.action?.onClick()
                  hide()
                }}
                className="pointer-events-auto shrink-0 rounded-full px-2.5 py-1 text-[13px] font-semibold text-accent active:opacity-70"
              >
                {item.action.label}
              </button>
            )}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  )
}
