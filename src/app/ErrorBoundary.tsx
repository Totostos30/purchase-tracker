import { Component, type ErrorInfo, type ReactNode } from 'react'
import { logError } from '@/lib/errorLog'
import { navigate } from '@/lib/router'
import { Icon } from '@/ui/Icon'

interface ErrorBoundaryProps {
  children: ReactNode
  /** Что именно упало — попадает в журнал («маршрут /stats») */
  where?: string
}

interface ErrorBoundaryState {
  error: Error | null
}

/**
 * Страховка от белого экрана: любая ошибка рендера или упавший ленивый чанк
 * показывают экран с объяснением и двумя выходами — перезагрузка и настройки.
 * Текст ошибки уходит в журнал (src/lib/errorLog.ts), журнал виден в настройках.
 *
 * Класс, потому что хуки не умеют componentDidCatch.
 */
export class ErrorBoundary extends Component<ErrorBoundaryProps, ErrorBoundaryState> {
  state: ErrorBoundaryState = { error: null }

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return { error }
  }

  componentDidCatch(error: Error, info: ErrorInfo): void {
    logError({
      where: this.props.where ?? 'render',
      message: error.message || String(error),
      stack: `${error.stack ?? ''}\n\n${info.componentStack ?? ''}`.trim(),
    })
  }

  private openSettings = (): void => {
    // Сбрасываем ошибку, чтобы пришедший экран настроек отрисовался
    this.setState({ error: null })
    navigate('/settings')
  }

  private reload = (): void => {
    window.location.reload()
  }

  render(): ReactNode {
    const { error } = this.state
    if (!error) return this.props.children

    return (
      <div className="gutter pt-8" role="alert">
        <div className="rounded-[var(--r-lg)] bg-surface px-5 py-7 text-center">
          <span
            className="mx-auto grid size-14 place-items-center rounded-full bg-surface-2 text-[24px]"
            aria-hidden
          >
            <Icon name="receipt" size={24} />
          </span>
          <h2 className="mt-4 text-[17px] font-semibold">Что-то пошло не так</h2>
          <p className="mx-auto mt-1.5 max-w-[32ch] text-[14px] leading-[1.5] text-ink-muted">
            Экран не смог отрисоваться. Данные в порядке — они лежат на телефоне.
            Попробуйте перезагрузить или открыть настройки.
          </p>

          <p className="mt-4 max-h-[4.5em] overflow-hidden break-words rounded-[var(--r-sm)] bg-base px-3 py-2 text-left text-[12.5px] leading-[1.4] text-ink-faint">
            {error.message || 'Неизвестная ошибка'}
          </p>

          <div className="mt-5 flex flex-col gap-2">
            <button
              type="button"
              onClick={this.reload}
              className="flex min-h-12 w-full items-center justify-center gap-2 rounded-[var(--r-md)] bg-accent px-4 text-[16px] font-medium text-accent-ink"
            >
              Перезагрузить
            </button>
            <button
              type="button"
              onClick={this.openSettings}
              className="flex min-h-11 w-full items-center justify-center rounded-[var(--r-sm)] border border-line-strong px-3 text-[14px] font-medium text-ink active:bg-surface-2"
            >
              Открыть настройки
            </button>
          </div>
        </div>
      </div>
    )
  }
}
