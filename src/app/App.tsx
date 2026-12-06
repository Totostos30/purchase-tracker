import { useEffect, useState, type ReactNode } from 'react'
import { AnimatePresence, motion, useReducedMotion } from 'motion/react'
import { AddFab } from '@/app/AddFab'
import { StubPage } from '@/app/StubPage'
import { TabBar } from '@/app/TabBar'
import { FEATURES, featureById } from '@/features/registry'
import { navigate, routePath, useRoute } from '@/lib/router'
import { Sheet } from '@/ui/Sheet'

/** Порог скролла, раньше которого интерфейс не прячется */
const HIDE_AFTER_PX = 56
/** Минимальное изменение, чтобы не дёргаться на микро-скроллах */
const MIN_DELTA_PX = 4

function useHideOnScroll() {
  const [hidden, setHidden] = useState(false)

  useEffect(() => {
    let last = window.scrollY
    let frame = 0

    const read = () => {
      frame = 0
      const y = window.scrollY
      const dy = y - last
      if (Math.abs(dy) < MIN_DELTA_PX) return
      last = y
      if (y < HIDE_AFTER_PX) setHidden(false)
      else setHidden(dy > 0)
    }

    const onScroll = () => {
      if (frame) return
      frame = requestAnimationFrame(read)
    }

    window.addEventListener('scroll', onScroll, { passive: true })
    return () => {
      window.removeEventListener('scroll', onScroll)
      if (frame) cancelAnimationFrame(frame)
    }
  }, [])

  return hidden
}

export default function App() {
  const route = useRoute()
  const path = routePath(route)
  const hidden = useHideOnScroll()
  const reduced = useReducedMotion()
  const [addOpen, setAddOpen] = useState(false)

  // Новая страница — всегда с начала
  useEffect(() => {
    window.scrollTo({ top: 0 })
  }, [path])

  // «Назад» в браузере / системная кнопка закрывает шит, а не уводит со страницы
  useEffect(() => {
    if (!addOpen) return
    const onPop = () => setAddOpen(false)
    window.addEventListener('popstate', onPop)
    return () => window.removeEventListener('popstate', onPop)
  }, [addOpen])

  const page = renderPage(path)
  const title = page?.title ?? 'Страница не найдена'

  return (
    <div className="mx-auto flex min-h-dvh w-full max-w-[520px] flex-col">
      <header
        className="px-5 pb-4"
        style={{ paddingTop: 'calc(var(--safe-top) + 18px)' }}
      >
        <p className="text-[11px] font-medium uppercase tracking-[0.14em] text-ink-faint">
          {new Date().toLocaleDateString('ru-RU', { day: 'numeric', month: 'long' })}
        </p>
        <h1 className="mt-0.5 text-[15px] font-medium text-ink-muted">{title}</h1>
      </header>

      <main
        className="flex-1 pb-[calc(var(--tabbar-h)+var(--safe-bottom)+88px)]"
        id="main"
      >
        <AnimatePresence mode="wait" initial={false}>
          <motion.div
            key={path}
            initial={reduced ? false : { opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={reduced ? undefined : { opacity: 0, y: -4 }}
            transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
          >
            {page?.element ?? (
              <StubPage
                title="Такой страницы нет"
                intro="Возможно, функция отключена в реестре."
              />
            )}
          </motion.div>
        </AnimatePresence>
      </main>

      <TabBar currentPath={path} hidden={hidden} />
      <AddFab hidden={hidden} open={addOpen} onPress={() => setAddOpen((v) => !v)} />

      <Sheet
        open={addOpen}
        onClose={() => setAddOpen(false)}
        title="Новая покупка"
      >
        <StubPage
          title="Форма появится на шаге 2"
          intro="Здесь будет сумма с кастомной клавиатурой, категория, дата и место. Плюс быстрые шаблоны вроде «Обед 350»."
        />
      </Sheet>
    </div>
  )
}

function renderPage(path: string): { title: string; element: ReactNode } | null {
  switch (path) {
    case '/':
      return {
        title: featureById('history').title,
        element: (
          <StubPage
            title="История покупок"
            intro="Единый список, разделённый по дням. Каждый день — слабый тинт и сумма справа, строки — время, место, категория и сумма."
            items={[
              'Липкие заголовки дней с суммой за день',
              'Фильтры по категориям и группам, поиск по месту',
              'Виртуализация: 300+ записей без лагов',
            ]}
          />
        ),
      }
    case '/money':
      return {
        title: featureById('money').title,
        element: (
          <StubPage
            title="Деньги"
            intro="Три сегмента в одном экране: доходы, накопления и долги."
            items={[
              'Стипендия и переводы от родителей — в один тап по шаблону',
              'Копилки с целью и перемещением денег туда-обратно',
              'Долги: имя, срок, частичные возвраты и остаток',
            ]}
          />
        ),
      }
    case '/stats':
      return {
        title: featureById('stats').title,
        element: (
          <StubPage
            title="Статистика"
            intro="Сколько приходит и уходит, на что именно, что съедает больше всего."
            items={[
              'Донат по категориям с переходом в список покупок',
              'Столбики по дням и календарь-хитмэп трат',
              'Топ продуктов и магазинов, средний чек',
              'Текстовые инсайты вместо пустых графиков',
            ]}
          />
        ),
      }
    case '/settings':
      return {
        title: featureById('settings').title,
        element: (
          <StubPage
            title="Настройки"
            intro="Темы, экспорт и импорт данных, отключение ненужных разделов."
            items={[
              'Светлая / тёмная / системная тема',
              'Экспорт и импорт JSON — бэкап без сервера',
              'Включение и выключение функций из реестра',
            ]}
          />
        ),
      }
    default: {
      const meta = FEATURES.find((f) => f.route === path)
      if (!meta) return null
      return {
        title: meta.title,
        element: <StubPage title={meta.title} intro="Раздел в разработке." />,
      }
    }
  }
}

// Навигация доступна из любого места: navigate('/stats')
export { navigate }
