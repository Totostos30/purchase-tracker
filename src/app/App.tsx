import { useEffect, useState, type ReactNode } from 'react'
import { motion, useReducedMotion } from 'motion/react'
import { AddFab } from '@/app/AddFab'
import { DevPanel } from '@/app/DevPanel'
import { StubPage } from '@/app/StubPage'
import { TabBar } from '@/app/TabBar'
import { CategoriesPage } from '@/features/categories/CategoriesPage'
import { HistoryPage } from '@/features/history/HistoryPage'
import { GroupPage } from '@/features/groups/GroupPage'
import { GroupsPage } from '@/features/groups/GroupsPage'
import { SelectionBar } from '@/features/groups/SelectionBar'
import { useSelectionStore } from '@/features/groups/selectionStore'
import { FEATURES, featureById, navItems } from '@/features/registry'
import { navigate, routeParams, routePath, useRoute } from '@/lib/router'
import { Icon } from '@/ui/Icon'
import { EntryEditor } from '@/features/entries/EntryEditor'
import { editor, useEditorStore } from '@/features/entries/editorStore'
import { Toaster } from '@/ui/Toaster'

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
  const editorOpen = useEditorStore((s) => s.open)
  const selectionActive = useSelectionStore((s) => s.active)
  const reduced = useReducedMotion()

  useEffect(() => {
    window.scrollTo({ top: 0 })
  }, [path])


  const page = resolvePage(path, route)
  const title = page?.title ?? 'Страница не найдена'
  const isTopLevel = navItems.some((f) => f.route === path)

  return (
    <div className="mx-auto flex min-h-dvh w-full max-w-[520px] flex-col">
      <header
        className="px-5 pb-3"
        style={{ paddingTop: 'calc(var(--safe-top) + 16px)' }}
      >
        {isTopLevel ? (
          <>
            <p className="text-[13px] font-medium tracking-[0.03em] text-ink-muted">
              {new Date().toLocaleDateString('ru-RU', { day: 'numeric', month: 'long' })}
            </p>
            <h1 className="mt-0.5 text-[16px] font-medium text-ink-muted">{title}</h1>
          </>
        ) : (
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => window.history.back()}
              aria-label="Назад"
              className="-ml-2 -mt-1 grid size-11 place-items-center rounded-full text-ink active:bg-surface-2"
            >
              <Icon name="chevron-right" size={20} className="rotate-180" />
            </button>
            <h1 className="text-[17px] font-semibold tracking-[-0.01em]">{title}</h1>
          </div>
        )}
      </header>

      <main
        className="flex-1 pb-[calc(var(--tabbar-h)+var(--safe-bottom)+88px)]"
        id="main"
      >
        <motion.div
          key={path}
          initial={reduced ? false : { opacity: 0, y: 6 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
        >
          {page?.element ?? (
            <StubPage title="Такой страницы нет" intro="Возможно, функция отключена в реестре." />
          )}
        </motion.div>
      </main>

      <TabBar currentPath={path} hidden={hidden} />
      <AddFab hidden={hidden || selectionActive} open={editorOpen} onPress={() => (editorOpen ? editor.close() : editor.openCreate())} />
      <SelectionBar />
      <Toaster />

      <EntryEditor />
    </div>
  )
}

function resolvePage(path: string, route: string): { title: string; element: ReactNode } | null {
  switch (path) {
    case '/':
      return { title: featureById('history').title, element: <HistoryPage /> }

    case '/categories':
      return { title: featureById('categories').title, element: <CategoriesPage /> }

    case '/groups':
      return { title: 'Группы покупок', element: <GroupsPage /> }

    case '/group':
      return { title: 'Группа', element: <GroupPage id={routeParams(route).id ?? null} /> }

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
          >
            <ul className="mt-6 overflow-hidden rounded-[var(--r-md)] bg-surface">
              <li>
                <button
                  type="button"
                  onClick={() => navigate('/categories')}
                  className="flex w-full items-center gap-3 px-3.5 py-3.5 text-left active:bg-surface-2"
                >
                  <span className="grid size-9 place-items-center rounded-[10px] bg-surface-2 text-[16px]" aria-hidden>
                    🏷️
                  </span>
                  <span className="flex-1 text-[16px]">Категории</span>
                  <Icon name="chevron-right" size={16} className="text-ink-faint" />
                </button>
              </li>
              <li className="border-t border-line/70">
                <button
                  type="button"
                  onClick={() => navigate('/groups')}
                  className="flex w-full items-center gap-3 px-3.5 py-3.5 text-left active:bg-surface-2"
                >
                  <span className="grid size-9 place-items-center rounded-[10px] bg-surface-2 text-[16px]" aria-hidden>
                    🗂️
                  </span>
                  <span className="flex-1 text-[16px]">Группы покупок</span>
                  <Icon name="chevron-right" size={16} className="text-ink-faint" />
                </button>
              </li>
            </ul>
            {import.meta.env.DEV && <DevPanel />}
          </StubPage>
        ),
      }

    default: {
      const meta = FEATURES.find((f) => f.route === path)
      if (!meta) return null
      return { title: meta.title, element: <StubPage title={meta.title} intro="Раздел в разработке." /> }
    }
  }
}