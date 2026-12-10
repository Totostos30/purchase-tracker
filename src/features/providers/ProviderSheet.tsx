import { useEffect, useRef, useState } from 'react'
import { Sheet } from '@/ui/Sheet'
import { Icon } from '@/ui/Icon'
import { toast } from '@/ui/toastStore'
import { checkProviderKey, fetchModels, ProviderError } from '@/features/providers/check'
import {
  draftFrom,
  ENDPOINT_TYPES,
  RECOMMENDED,
  saveProvider,
  validateDraft,
  type Provider,
  type ProviderDraft,
} from '@/lib/providers'

interface ProviderSheetProps {
  open: boolean
  onClose: () => void
  provider: Provider | null
  onSaved: (provider: Provider) => void
  onRemoved?: () => void
}

const INPUT =
  'mt-1 min-h-11 w-full rounded-sm border border-line-input bg-base px-3 text-body outline-none focus:border-accent'

/**
 * Форма провайдера распознавания чеков (он один).
 * Ключ ходит с заголовком Authorization: Bearer.
 * Список моделей подтягиваем по ключу и показываем выпадающим списком.
 */
export function ProviderSheet({ open, onClose, provider, onSaved, onRemoved }: ProviderSheetProps) {
  const [draft, setDraft] = useState<ProviderDraft>(() => draftFrom(provider))
  const [models, setModels] = useState<string[]>([])
  const [loadingModels, setLoadingModels] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [checking, setChecking] = useState(false)
  const [checkNote, setCheckNote] = useState<string | null>(null)
  /** Ключ по умолчанию скрыт: поле ведёт себя как пароль */
  const [keyVisible, setKeyVisible] = useState(false)
  /** Технические лимиты токенов: свёрнуты, пока не нужны */
  const [advanced, setAdvanced] = useState(false)
  const loadedFor = useRef<string>('')

  // Каждое открытие — свежая форма от текущего провайдера
  useEffect(() => {
    if (!open) return
    setDraft(draftFrom(provider))
    setModels([])
    setError(null)
    setCheckNote(null)
    setKeyVisible(false)
    setAdvanced(false)
    loadedFor.current = ''
  }, [open, provider])

  function patch(part: Partial<ProviderDraft>) {
    setDraft((current) => ({ ...current, ...part }))
    setError(null)
    setCheckNote(null)
  }

  function patchModel(part: Partial<ProviderDraft['model']>) {
    setDraft((current) => ({ ...current, model: { ...current.model, ...part } }))
  }

  /** Тихо подтягиваем список моделей: ключ и адрес заполнены — просим /models */
  async function loadModels(force = false) {
    const apiKey = draft.apiKey.trim()
    const baseUrl = draft.baseUrl.trim().replace(/\/+$/, '')
    if (!apiKey || !baseUrl.startsWith('http')) return
    if (draft.type === 'anthropic') return
    if (!force && loadedFor.current === `${baseUrl}|${apiKey}`) return

    setLoadingModels(true)
    try {
      const list = await fetchModels({
        id: draft.id.trim() || 'provider',
        type: draft.type,
        baseUrl,
        apiKey,
        model: { ...draft.model },
        createdAt: 0,
      })
      loadedFor.current = `${baseUrl}|${apiKey}`
      setModels(list)
      if (list.length && !list.includes(draft.model.id)) {
        const best =
          list.find((id) => /nemotron/i.test(id) && /omni/i.test(id)) ??
          list.find((id) => /nemotron/i.test(id)) ??
          list.find((id) => /vision|omni/i.test(id)) ??
          list[0]
        patchModel({ id: best ?? '' })
        setCheckNote(`Моделей по ключу: ${list.length} · выбрана ${best}`)
      } else if (list.length) {
        setCheckNote(`Моделей по ключу: ${list.length}`)
      }
    } catch (failure) {
      setError(failure instanceof ProviderError ? failure.message : 'Не удалось получить список моделей')
    } finally {
      setLoadingModels(false)
    }
  }

  async function check() {
    const problem = validateDraft(draft)
    if (problem) {
      setError(problem)
      return
    }

    setChecking(true)
    setCheckNote(null)
    try {
      const result = await checkProviderKey({
        id: draft.id.trim(),
        type: draft.type,
        baseUrl: draft.baseUrl.trim().replace(/\/+$/, ''),
        apiKey: draft.apiKey.trim(),
        model: { ...draft.model },
        createdAt: 0,
      })
      if (result.models.length) setModels(result.models)
      if (result.modelId && !draft.model.id.trim()) patchModel({ id: result.modelId })
      setCheckNote(
        result.models.length
          ? `Ключ работает · моделей: ${result.models.length}${result.modelId ? ` · выбрана ${result.modelId}` : ''}`
          : 'Ключ работает',
      )
    } catch (failure) {
      setError(failure instanceof ProviderError ? failure.message : 'Не удалось проверить ключ')
    } finally {
      setChecking(false)
    }
  }

  function save() {
    const problem = validateDraft(draft)
    if (problem) {
      setError(problem)
      return
    }
    const saved = saveProvider(draft)
    toast.show(`Провайдер «${saved.id}» подключён`)
    onSaved(saved)
    onClose()
  }

  const isOpenAI = draft.type === 'openai'
  const showSelect = isOpenAI && models.length > 0

  return (
    <Sheet open={open} onClose={onClose} title="Провайдер" size="full">
      <div className="pb-4">
        <p className="rounded-sm bg-surface-2 px-3 py-2.5 text-caption leading-[1.45] text-ink-muted">
          Ключ отправляется в заголовке <span className="text-ink">Authorization: Bearer</span>. Модель
          обязательно должна поддерживать изображения — иначе чек не распознать.
        </p>

        <label className="mt-4 block">
          <span className="text-caption text-ink-muted">ID</span>
          <input
            value={draft.id}
            onChange={(event) => patch({ id: event.target.value })}
            placeholder="например, anymodel"
            spellCheck={false}
            autoComplete="off"
            className={INPUT}
          />
        </label>

        <div className="mt-3">
          <span className="text-caption text-ink-muted">Тип endpoint</span>
          <div className="mt-1 grid grid-cols-2 gap-1 rounded-sm bg-surface-2 p-1">
            {ENDPOINT_TYPES.map((type) => (
              <button
                key={type.value}
                type="button"
                onClick={() => patch({ type: type.value })}
                className={`min-h-11 rounded-[calc(var(--r-sm)-2px)] px-2 text-small ${
                  draft.type === type.value ? 'bg-surface font-medium text-ink' : 'text-ink-muted'
                }`}
              >
                {type.label}
              </button>
            ))}
          </div>
          <p className="mt-1 text-micro leading-[1.4] text-ink-faint">
            {ENDPOINT_TYPES.find((type) => type.value === draft.type)?.hint}
          </p>
        </div>

        <label className="mt-3 block">
          <span className="text-caption text-ink-muted">Базовый URL (endpoint)</span>
          <input
            value={draft.baseUrl}
            onChange={(event) => patch({ baseUrl: event.target.value })}
            onBlur={() => void loadModels()}
            placeholder="https://api.example.com/v1"
            spellCheck={false}
            autoComplete="off"
            inputMode="url"
            className={INPUT}
          />
        </label>

        <label className="mt-3 block">
          <span className="text-caption text-ink-muted">Ключ API</span>
          <div className="relative">
            <input
              value={draft.apiKey}
              onChange={(event) => patch({ apiKey: event.target.value })}
              onBlur={() => void loadModels()}
              type={keyVisible ? 'text' : 'password'}
              placeholder="sk-..."
              spellCheck={false}
              autoComplete="new-password"
              autoCapitalize="none"
              className={`${INPUT} pr-12`}
            />
            <button
              type="button"
              onClick={() => setKeyVisible((prev) => !prev)}
              aria-label={keyVisible ? 'Скрыть ключ' : 'Показать ключ'}
              aria-pressed={keyVisible}
              className="absolute inset-y-0 right-0 grid w-12 place-items-center rounded-r-[var(--r-sm)] text-ink-muted active:bg-surface-2"
            >
              <Icon name={keyVisible ? 'eye-off' : 'eye'} size={20} />
            </button>
          </div>
          <p className="mt-1 text-micro leading-[1.4] text-ink-faint">
            Ключ хранится только на этом устройстве и не попадает в бэкап. В настройках он
            показывается маской.
          </p>
        </label>

        <p className="mt-5 text-caption font-medium text-ink">Модель</p>

        <label className="mt-2 block">
          <span className="text-caption text-ink-muted">
            ID модели{loadingModels ? ' · загружаем список…' : ''}
          </span>
          {showSelect ? (
            <select
              value={draft.model.id}
              onChange={(event) => {
                patchModel({ id: event.target.value })
                setCheckNote(null)
              }}
              className={INPUT}
            >
              <option value="">подобрать автоматически</option>
              {models.map((id) => (
                <option key={id} value={id}>
                  {id}
                </option>
              ))}
            </select>
          ) : (
            <input
              value={draft.model.id}
              onChange={(event) => patchModel({ id: event.target.value })}
              placeholder="нажмите «Проверить ключ» — подставим из списка"
              spellCheck={false}
              autoComplete="off"
              className={INPUT}
            />
          )}
        </label>
        {!showSelect && isOpenAI && (
          <p className="mt-1 text-micro leading-[1.4] text-ink-faint">
            Список моделей появится здесь после проверки ключа.
          </p>
        )}

        {/* Технические лимиты нужны редко: по умолчанию свёрнуты в «Дополнительно» */}
        <button
          type="button"
          onClick={() => setAdvanced((value) => !value)}
          aria-expanded={advanced}
          className="mt-3 flex min-h-11 w-full items-center justify-between gap-2 rounded-sm bg-surface-2 px-3 text-caption text-ink-muted"
        >
          <span>
            Дополнительно · лимиты токенов{' '}
            <span className="text-ink-faint">
              {RECOMMENDED.contextTokens.toLocaleString('ru-RU')} контекста
            </span>
          </span>
          <Icon name={advanced ? 'chevron-up' : 'chevron-right'} size={16} className="shrink-0" />
        </button>

        {advanced && (
          <div className="mt-2">
            <div className="grid grid-cols-3 gap-2">
              <label className="block">
                <span className="text-micro text-ink-muted">Контекст</span>
                <input
                  value={draft.model.contextTokens}
                  onChange={(event) => patchModel({ contextTokens: Number(event.target.value.replace(/\D/g, '')) })}
                  inputMode="numeric"
                  placeholder={String(RECOMMENDED.contextTokens)}
                  className={INPUT}
                />
              </label>
              <label className="block">
                <span className="text-micro text-ink-muted">Вход, токенов</span>
                <input
                  value={draft.model.maxInputTokens}
                  onChange={(event) => patchModel({ maxInputTokens: Number(event.target.value.replace(/\D/g, '')) })}
                  inputMode="numeric"
                  placeholder={String(RECOMMENDED.maxInputTokens)}
                  className={INPUT}
                />
              </label>
              <label className="block">
                <span className="text-micro text-ink-muted">Выход, токенов</span>
                <input
                  value={draft.model.maxOutputTokens}
                  onChange={(event) => patchModel({ maxOutputTokens: Number(event.target.value.replace(/\D/g, '')) })}
                  inputMode="numeric"
                  placeholder={String(RECOMMENDED.maxOutputTokens)}
                  className={INPUT}
                />
              </label>
            </div>
            <p className="mt-1 text-micro leading-[1.4] text-ink-faint">
              Рекомендуем {RECOMMENDED.contextTokens.toLocaleString('ru-RU')} контекста,{' '}
              {RECOMMENDED.maxInputTokens.toLocaleString('ru-RU')} входных и{' '}
              {RECOMMENDED.maxOutputTokens.toLocaleString('ru-RU')} выходных токенов. Значения можно заменить.
            </p>
          </div>
        )}

        {error && (
          <p className="mt-3 rounded-sm bg-surface-2 px-3 py-2 text-caption leading-[1.45] text-danger pt-fade-in">
            {error}
          </p>
        )}
        {checkNote && !error && (
          <p className="mt-3 rounded-sm bg-surface-2 px-3 py-2 text-caption leading-[1.45] text-ink-muted">
            {checkNote}
          </p>
        )}

        <div className="mt-4 flex gap-2">
          <button
            type="button"
            disabled={checking}
            onClick={check}
            className="min-h-11 flex-1 rounded-full bg-surface-2 px-4 text-body text-ink disabled:opacity-50"
          >
            {checking ? 'Проверяем…' : 'Проверить ключ'}
          </button>
          <button
            type="button"
            onClick={save}
            className="min-h-11 flex-1 rounded-full bg-accent px-4 text-body font-medium text-accent-ink"
          >
            Сохранить
          </button>
        </div>

        {provider && onRemoved && (
          <button
            type="button"
            onClick={() => {
              onRemoved()
              onClose()
              toast.show('Провайдер удалён')
            }}
            className="mt-2 min-h-11 w-full rounded-full px-4 text-small text-danger"
          >
            Удалить провайдера
          </button>
        )}
      </div>
    </Sheet>
  )
}
