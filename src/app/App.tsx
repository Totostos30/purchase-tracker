import { lazy, Suspense, useEffect, type ReactNode } from 'react'
import { ensureData } from '@/db/ensureData'
import { postDueRegulars } from '@/features/regulars/regulars'
import { syncRegularNotifications } from '@/features/regulars/notifications'
import { toast } from '@/ui/toastStore'
import { currencySymbol } from '@/lib/currency'
import { trackScrollForSheets } from '@/lib/scrollMemory'
import { motion, useReducedMotion } from 'motion/react'
import { ErrorBoundary } from '@/app/ErrorBoundary'
import { StubPage } from '@/app/StubPage'
import { TabBar } from '@/app/TabBar'
const HistoryPage = lazy(() => import('@/features/history/HistoryPage').then((m) => ({ default: m.HistoryPage })))
const CategoriesPage = lazy(() => import('@/features/categories/CategoriesPage').then((m) => ({ default: m.CategoriesPage })))
const GroupsPage = lazy(() => import('@/features/groups/GroupsPage').then((m) => ({ default: m.GroupsPage })))
const GroupPage = lazy(() => import('@/features/groups/GroupPage').then((m) => ({ default: m.GroupPage })))
const MoneyPage = lazy(() => import('@/features/money/MoneyPage').then((m) => ({ default: m.MoneyPage })))
const StatsPage = lazy(() => import('@/features/stats/StatsPage').then((m) => ({ default: m.StatsPage })))
const SettingsPage = lazy(() => import('@/features/settings/SettingsPage').then((m) => ({ default: m.SettingsPage })))
import { SelectionBar } from '@/features/groups/SelectionBar'
import { useSelectionStore } from '@/features/groups/selectionStore'
import { FEATURES, featureById, navItems } from '@/features/registry'
import { routeParams, routePath, useRoute } from '@/lib/router'
import { Icon } from '@/ui/Icon'
import { EntryEditor } from '@/features/entries/EntryEditor'
import { ReceiptReviewSheet } from '@/features/receipts/ReceiptReviewSheet'
import { ReceiptScanSheet } from '@/features/receipts/ReceiptScanSheet'
import { editor, useEditorStore } from '@/features/entries/editorStore'
import { Toaster } from '@/ui/Toaster'

/** Заглушка на время загрузки чанка раздела */
function PageSkeleton() {
  return (
    <div className="gutter space-y-2 pt-1" aria-hidden>
      {[64, 96, 64, 64].map((h, i) => (
        <div
          key={i}
          className="animate-pulse rounded-sm bg-surface-2"
          style={{ height: h, animationDelay: `${i * 80}ms` }}
        />
      ))}
    </div>
  )
}


export default function App() {
  const route = useRoute()
  const path = routePath(route)
  const editorOpen = useEditorStore((s) => s.open)
  const selectionActive = useSelectionStore((s) => s.active)
  const reduced = useReducedMotion()
  const supportsViewTransitions =
    typeof document !== 'undefined' && 'startViewTransition' in document

  useEffect(() => {
    window.scrollTo({ top: 0 })
  }, [path])

  // Запоминаем позицию ленты до открытия шита
  useEffect(() => trackScrollForSheets(), [])

  // Старые эмодзи → иконки Lucide, новые категории и регулярные платежи
  useEffect(() => {
    let cancelled = false
    void (async () => {
      await ensureData()
      const posted = await postDueRegulars()
      void syncRegularNotifications(false)
      if (cancelled || posted.length === 0) return
      const total = posted.reduce((sum, item) => sum + item.amountCents, 0)
      toast.show(
        posted.length === 1
          ? `Регулярный платёж: ${posted[0]?.title ?? ''}`
          : `Добавлено регулярных: ${posted.length} на ${(total / 100).toLocaleString('ru-RU')} ${currencySymbol()}`,
      )
    })()
    return () => {
      cancelled = true
    }
  }, [])

  const page = resolvePage(path, route)
  const title = page?.title ?? 'Страница не найдена'
  const isTopLevel = navItems.some((f) => f.route === path)

  return (
    <div className="mx-auto flex min-h-dvh w-full max-w-[520px] flex-col">
      {/* Клавиатурный обход: сразу перейти к содержимому, не табая по навигации.
          Спрятан над экраном, но остаётся фокусируемым (в отличие от display:none). */}
      <a
        href="#main"
        className="fixed left-4 top-0 z-[var(--z-toast)] flex min-h-11 -translate-y-24 items-center rounded-full bg-surface px-4 text-small font-medium text-ink shadow-[var(--shadow-fab)] focus:translate-y-4"
      >
        К содержимому
      </a>
      <header
        className="px-5 pb-3"
        style={{ paddingTop: 'calc(var(--safe-top) + 16px)' }}
      >
        {isTopLevel ? (
          <>
            <p className="text-caption font-medium tracking-[0.03em] text-ink-muted">
              {new Date().toLocaleDateString('ru-RU', { day: 'numeric', month: 'long' })}
            </p>
            <h1 className="mt-0.5 text-body font-medium text-ink-muted">{title}</h1>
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
            <h1 className="text-title font-semibold tracking-[-0.01em]">{title}</h1>
          </div>
        )}
      </header>

      <main
        className="flex-1 pb-[calc(var(--tabbar-h)+var(--safe-bottom)+24px)]"
        id="main"
      >
        {/* Ошибка рендера раздела не должна оставлять пустой экран:
            показываем объяснение вместо белой страницы */}
        <ErrorBoundary key={path} where={`маршрут ${path}`}>
          <Suspense fallback={<PageSkeleton />}>
            <motion.div
              key={path}
              initial={reduced || supportsViewTransitions ? false : { opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
            >
              {page?.element ?? (
                <StubPage title="Такой страницы нет" intro="Возможно, функция отключена в реестре." />
              )}
            </motion.div>
          </Suspense>
        </ErrorBoundary>
      </main>

      <TabBar
        currentPath={path}
        addOpen={editorOpen || selectionActive}
        onAdd={() => (editorOpen ? editor.requestClose() : editor.openCreate())}
      />
      <SelectionBar />
      <Toaster />

      <EntryEditor />
      <ReceiptScanSheet />
      <ReceiptReviewSheet />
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
      return { title: featureById('money').title, element: <MoneyPage /> }

    case '/stats':
      return { title: featureById('stats').title, element: <StatsPage /> }

    case '/settings':
      return { title: featureById('settings').title, element: <SettingsPage /> }

    default: {
      const meta = FEATURES.find((f) => f.route === path)
      if (!meta) return null
      return { title: meta.title, element: <StubPage title={meta.title} intro="Раздел в разработке." /> }
    }
  }
}