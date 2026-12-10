import { useEffect, useState } from 'react'
import { useReducedMotion } from 'motion/react'
import { checkForUpdate, humanSize, type ReleaseInfo, type UpdateStatus } from '@/lib/updates'
import { canInstallApk, downloadUpdate, installUpdate, openReleasesPage } from '@/features/updates/install'
import { toast } from '@/ui/toastStore'
import { isNativeApp } from '@/lib/platform'

const CURRENT = __APP_VERSION__

type Phase = 'idle' | 'checking' | 'found' | 'downloading' | 'installing' | 'done'

/**
 * Обновления из GitHub Releases: проверка, скачивание APK и запуск
 * системного установщика. В браузере (PWA) просто открывает страницу релизов.
 */
export function UpdateBlock() {
  const reduced = useReducedMotion()
  const [phase, setPhase] = useState<Phase>('idle')
  const [status, setStatus] = useState<UpdateStatus | null>(null)
  const [release, setRelease] = useState<ReleaseInfo | null>(null)
  const [progress, setProgress] = useState(0)
  const [error, setError] = useState<string | null>(null)

  async function runCheck(force = false) {
    setPhase('checking')
    setError(null)
    const result = await checkForUpdate(CURRENT, force)
    setStatus(result)

    if (result.kind === 'available') {
      setRelease(result.release)
      setPhase('found')
    } else {
      setPhase('idle')
      if (result.kind === 'error') setError(result.message)
    }
  }

  // Тихая проверка при открытии настроек: не мешает, но сразу видно обновление
  useEffect(() => {
    let cancelled = false
    if (!isNativeApp()) return
    void (async () => {
      const result = await checkForUpdate(CURRENT, false)
      if (cancelled) return
      // Ошибку при тихой проверке не показываем: нет сети — молча ждём кнопки
      if (result.kind === 'error') return
      setStatus(result)
      if (result.kind === 'available') {
        setRelease(result.release)
        setPhase('found')
      }
    })()
    return () => {
      cancelled = true
    }
  }, [])

  async function install() {
    if (!release) return
    if (!canInstallApk()) {
      openReleasesPage()
      return
    }

    setPhase('downloading')
    setProgress(0)
    setError(null)
    try {
      const { path, checksumVerified } = await downloadUpdate(release, ({ loaded, total }) => {
        if (total > 0) setProgress(Math.min(99, Math.round((loaded / total) * 100)))
      })
      setProgress(100)
      setPhase('installing')
      await installUpdate(path)
      setPhase('done')
      toast.show(
        checksumVerified
          ? 'Файл проверен по SHA-256, открыли установщик'
          : 'SHA-256 не опубликован — открыли установщик',
      )
    } catch (failure) {
      setPhase('found')
      setError(failure instanceof Error ? failure.message : 'Не удалось скачать обновление')
    }
  }

  const available = phase === 'found' || phase === 'downloading' || phase === 'installing'
  const busy = phase === 'checking' || phase === 'downloading' || phase === 'installing'

  return (
    <section className="mt-5">
      <h2 className="pb-2 text-[13px] text-ink-muted">Обновления</h2>
      <div className="rounded-[var(--r-md)] bg-surface px-3.5 py-3">
        {available && release ? (
          <>
            <p className="text-[16px] text-ink">Доступно обновление {release.version}</p>
            <p className="mt-0.5 text-[13px] leading-[1.45] text-ink-muted">
              Сейчас {CURRENT}
              {release.apkSize ? ` · APK ${humanSize(release.apkSize)}` : ''}
              {release.publishedAt ? ` · ${new Date(release.publishedAt).toLocaleDateString('ru-RU')}` : ''}
            </p>
            <p className="mt-0.5 text-[12.5px] text-ink-faint">
              {release.sha256Url
                ? 'SHA-256 файла опубликован: после скачивания проверим его перед установкой.'
                : 'SHA-256 к релизу не приложен — проверку файла выполнит только Android.'}
            </p>

            {phase === 'downloading' && (
              <div className="mt-2">
                <div className="h-1 overflow-hidden rounded-full bg-surface-2" aria-hidden>
                  <div
                    className="h-1 rounded-full bg-accent"
                    style={{
                      width: `${progress}%`,
                      transition: reduced ? 'none' : 'width 200ms ease-out',
                    }}
                  />
                </div>
                <p className="mt-1 text-[12.5px] text-ink-faint">Скачиваем… {progress}%</p>
              </div>
            )}

            <button
              type="button"
              disabled={phase === 'downloading' || phase === 'installing'}
              onClick={install}
              className="mt-3 min-h-11 w-full rounded-full bg-accent px-4 text-[15px] font-medium text-accent-ink disabled:opacity-50"
            >
              {phase === 'downloading'
                ? 'Скачиваем…'
                : phase === 'installing'
                  ? 'Открываем установщик… приложение закроется'
                  : canInstallApk()
                    ? 'Скачать и установить'
                    : 'Открыть страницу релизов'}
            </button>
          </>
        ) : (
          <>
            <p className="text-[13px] leading-[1.45] text-ink-muted">
              Версия {CURRENT}. Обновления берутся из GitHub Releases — приложение проверяет их при
              открытии настроек.
            </p>
            <button
              type="button"
              disabled={busy}
              onClick={() => void runCheck(true)}
              className="mt-3 min-h-11 w-full rounded-full bg-surface-2 px-4 text-[15px] text-ink disabled:opacity-50"
            >
              {phase === 'checking' ? 'Проверяем…' : 'Проверить обновление'}
            </button>
            {status?.kind === 'none' && (
              <p className="mt-2 text-[13px] text-ink-faint">
                Установлена последняя версия{status.latest ? ` (${status.latest})` : ''}.
              </p>
            )}
          </>
        )}

        {error && (
          <>
            <p className="mt-2 rounded-[var(--r-sm)] bg-surface-2 px-3 py-2 text-[13px] leading-[1.45] text-danger">
              {error}
            </p>
            <button
              type="button"
              onClick={openReleasesPage}
              className="mt-2 min-h-11 w-full rounded-full bg-surface-2 px-4 text-[14px] text-ink"
            >
              Скачать APK вручную
            </button>
          </>
        )}
      </div>
    </section>
  )
}
