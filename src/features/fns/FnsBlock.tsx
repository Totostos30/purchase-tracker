import { useState } from 'react'
import { fnsLogin, FnsError, fnsErrorMessage } from '@/features/fns/client'
import { clearFnsSession, hasFnsSession, readFnsSettings, writeFnsSettings } from '@/features/fns/config'
import { toast } from '@/ui/toastStore'
import { clearFnsLog, readFnsLog } from '@/features/fns/log'

const INPUT =
  'mt-1.5 min-h-11 w-full rounded-[var(--r-sm)] border border-line bg-base px-3 text-[15px] outline-none focus:border-accent'

/**
 * Чеки ФНС: пользователь сам вводит ИНН, client_secret и пароль ЛК.
 * Пароль не сохраняется — только сессия и refresh-токен.
 */
export function FnsBlock() {
  const settings = readFnsSettings()
  const [inn, setInn] = useState(settings.inn)
  const [clientSecret, setClientSecret] = useState(settings.clientSecret)
  const [password, setPassword] = useState('')
  const [logged, setLogged] = useState(hasFnsSession())
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [journal, setJournal] = useState(() => readFnsLog().slice(-6))
  const [journalOpen, setJournalOpen] = useState(false)

  function refreshJournal() {
    setJournal(readFnsLog().slice(-6))
    setJournalOpen(true)
  }

  async function login() {
    if (busy) return
    setBusy(true)
    setError(null)
    try {
      writeFnsSettings({ inn: inn.trim(), clientSecret: clientSecret.trim() })
      await fnsLogin(inn, password)
      setPassword('')
      setLogged(true)
      refreshJournal()
      toast.show('Подключились к ФНС')
    } catch (failure) {
      setError(failure instanceof FnsError ? fnsErrorMessage(failure) : 'Не удалось войти')
      refreshJournal()
    } finally {
      setBusy(false)
    }
  }

  return (
    <section className="mt-5">
      <h2 className="pb-2 text-[13px] text-ink-muted">Чеки ФНС</h2>
      <div className="rounded-[var(--r-md)] bg-surface px-3.5 py-3">
        <p className="text-[13px] leading-[1.45] text-ink-muted">
          По QR-коду приложение запрашивает полный чек из ФНС: позиции, цены, продавец. Нужен вход в личный
          кабинет налогоплательщика — пароль не сохраняется, только сессия.
        </p>

        <p className="mt-2 rounded-[var(--r-sm)] bg-surface-2 px-3 py-2 text-[13px] leading-[1.45] text-ink-muted">
          ИНН — 12 цифр для физлица (10 для организации). Пароль — от{' '}
          <span className="text-ink">личного кабинета на lkfl2.nalog.ru</span>, а не от Госуслуг: это разные
          пароли. Если ФНС ответила отказом несколько раз подряд, подождите 10–15 минут.
        </p>

        <label className="mt-3 block">
          <span className="text-[13px] text-ink-muted">ИНН</span>
          <input
            value={inn}
            onChange={(event) => {
              setInn(event.target.value.replace(/\D/g, '').slice(0, 12))
              setError(null)
            }}
            inputMode="numeric"
            placeholder="770123456789"
            className={INPUT}
          />
        </label>

        <label className="mt-3 block">
          <span className="text-[13px] text-ink-muted">client_secret приложения ФНС</span>
          <input
            value={clientSecret}
            onChange={(event) => {
              setClientSecret(event.target.value.trim())
              setError(null)
            }}
            spellCheck={false}
            autoComplete="off"
            placeholder="подставлен по умолчанию, можно заменить"
            className={INPUT}
          />
        </label>

        <label className="mt-3 block">
          <span className="text-[13px] text-ink-muted">Пароль личного кабинета</span>
          <input
            value={password}
            onChange={(event) => {
              setPassword(event.target.value)
              setError(null)
            }}
            type="password"
            spellCheck={false}
            autoComplete="current-password"
            placeholder="не сохраняется"
            className={INPUT}
          />
        </label>

        <p className="mt-1.5 text-[13px] leading-[1.4] text-ink-faint">
          Пароль используется только для входа и продления сессии — в приложении он не хранится.
        </p>

        {error && (
          <p className="mt-3 rounded-[var(--r-sm)] bg-surface-2 px-3 py-2 text-[13px] leading-[1.45] text-danger pt-fade-in">
            {error}
          </p>
        )}

        <div className="mt-3 flex flex-wrap gap-2">
          <button
            type="button"
            disabled={busy || logged === true}
            onClick={() => void login()}
            className="min-h-11 rounded-full bg-surface-2 px-4 text-[14px] text-ink disabled:opacity-50"
          >
            {busy ? 'Входим…' : logged ? 'Сессия активна' : 'Войти'}
          </button>

          {logged && (
            <button
              type="button"
              onClick={() => {
                clearFnsSession()
                setLogged(false)
                toast.show('Сессия ФНС закрыта')
              }}
              className="min-h-11 rounded-full px-3 text-[14px] text-ink-muted"
            >
              Выйти
            </button>
          )}
        </div>

        <div className="mt-3 flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => (journalOpen ? setJournalOpen(false) : refreshJournal())}
            className="min-h-11 rounded-full px-3 text-[13px] text-accent"
          >
            {journalOpen ? 'Скрыть журнал' : `Журнал ФНС${journal.length ? ` (${journal.length})` : ''}`}
          </button>
          {journalOpen && journal.length > 0 && (
            <button
              type="button"
              onClick={() => {
                clearFnsLog()
                setJournal([])
              }}
              className="min-h-11 rounded-full px-3 text-[13px] text-ink-muted"
            >
              Очистить
            </button>
          )}
        </div>

        {journalOpen && (
          <div className="mt-2 max-h-40 overflow-y-auto rounded-[var(--r-sm)] bg-base px-2.5 py-2">
            {journal.length === 0 ? (
              <p className="text-[13px] text-ink-faint">Пока пусто — попробуйте войти или отсканировать QR.</p>
            ) : (
              <ul className="space-y-1">
                {journal.map((entry, index) => (
                  <li key={`${entry.at}-${index}`} className="text-[13px] leading-[1.35] text-ink-muted">
                    <span className="tnum text-ink-faint">
                      {new Date(entry.at).toLocaleTimeString('ru-RU')}
                    </span>{' '}
                    {entry.message}
                  </li>
                ))}
              </ul>
            )}
          </div>
        )}

        <p className="mt-3 rounded-[var(--r-sm)] bg-surface-2 px-3 py-2.5 text-[13px] leading-[1.45] text-warning">
          Это неофициальное API «Проверки чеков». Запросы идут только из приложения (в браузере их блокирует
          CORS). Суммы берутся из чека ФНС, позиции попадут в историю отдельными покупками.
        </p>
      </div>
    </section>
  )
}
