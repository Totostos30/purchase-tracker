import { useState } from 'react'
import { Sheet } from '@/ui/Sheet'
import { toast } from '@/ui/toastStore'
import { checkProviderKey, ProviderError } from '@/features/providers/check'
import {
  emptyDraft,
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
  /** Если передан — редактируем существующего провайдера */
  provider?: Provider | null
  onSaved?: (provider: Provider) => void
}

const INPUT =
  'mt-1 min-h-11 w-full rounded-[var(--r-sm)] border border-line bg-base px-3 text-[15px] outline-none focus:border-accent'

/**
 * Форма добавления провайдера распознавания чеков.
 * Ключ ходит с заголовком Authorization: Bearer — как договорились.
 */
export function ProviderSheet({ open, onClose, provider = null, onSaved }: ProviderSheetProps) {
  const [draft, setDraft] = useState<ProviderDraft>(() =>
    provider
      ? {
          id: provider.id,
          type: provider.type,
          baseUrl: provider.baseUrl,
          apiKey: provider.apiKey,
          model: { ...provider.model },
        }
      : emptyDraft(),
  )
  const [error, setError] = useState<string | null>(null)
  const [checking, setChecking] = useState(false)
  const [checkNote, setCheckNote] = useState<string | null>(null)

  function patch(part: Partial<ProviderDraft>) {
    setDraft((current) => ({ ...current, ...part }))
    setError(null)
    setCheckNote(null)
  }

  function patchModel(part: Partial<ProviderDraft['model']>) {
    setDraft((current) => ({ ...current, model: { ...current.model, ...part } }))
    setError(null)
    setCheckNote(null)
  }

  async function check() {
    const problem = validateDraft(draft, provider?.id)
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
        createdAt: Date.now(),
      })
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
    const problem = validateDraft(draft, provider?.id)
    if (problem) {
      setError(problem)
      return
    }
    const saved = saveProvider(draft)
    toast.show(`Провайдер «${saved.id}» подключён`)
    onSaved?.(saved)
    onClose()
  }

  return (
    <Sheet open={open} onClose={onClose} title={provider ? 'Провайдер' : 'Другой провайдер'} size="full">
      <div className="pb-4">
        <p className="rounded-[var(--r-sm)] bg-surface-2 px-3 py-2.5 text-[13px] leading-[1.45] text-ink-muted">
          Ключ отправляется в заголовке <span className="text-ink">Authorization: Bearer</span>. Модель должна
          поддерживать изображения — иначе чек не распознать.
        </p>

        <label className="mt-4 block">
          <span className="text-[13px] text-ink-muted">ID</span>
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
          <span className="text-[13px] text-ink-muted">Тип endpoint</span>
          <div className="mt-1 grid grid-cols-2 gap-1 rounded-[var(--r-sm)] bg-surface-2 p-1">
            {ENDPOINT_TYPES.map((type) => (
              <button
                key={type.value}
                type="button"
                onClick={() => patch({ type: type.value })}
                className={`min-h-11 rounded-[calc(var(--r-sm)-2px)] px-2 text-[14px] ${
                  draft.type === type.value ? 'bg-surface font-medium text-ink' : 'text-ink-muted'
                }`}
              >
                {type.label}
              </button>
            ))}
          </div>
          <p className="mt-1 text-[12.5px] leading-[1.4] text-ink-faint">
            {ENDPOINT_TYPES.find((type) => type.value === draft.type)?.hint}
          </p>
        </div>

        <label className="mt-3 block">
          <span className="text-[13px] text-ink-muted">Базовый URL (endpoint)</span>
          <input
            value={draft.baseUrl}
            onChange={(event) => patch({ baseUrl: event.target.value })}
            placeholder="https://api.example.com/v1"
            spellCheck={false}
            autoComplete="off"
            inputMode="url"
            className={INPUT}
          />
        </label>

        <label className="mt-3 block">
          <span className="text-[13px] text-ink-muted">Ключ API</span>
          <input
            value={draft.apiKey}
            onChange={(event) => patch({ apiKey: event.target.value })}
            placeholder="sk-..."
            spellCheck={false}
            autoComplete="off"
            className={INPUT}
          />
        </label>

        <p className="mt-5 text-[13px] font-medium text-ink">Модель</p>

        <label className="mt-2 block">
          <span className="text-[13px] text-ink-muted">ID модели (можно оставить пустым)</span>
          <input
            value={draft.model.id}
            onChange={(event) => patchModel({ id: event.target.value })}
            placeholder="подберём при проверке ключа"
            spellCheck={false}
            autoComplete="off"
            className={INPUT}
          />
        </label>

        <div className="mt-3 grid grid-cols-3 gap-2">
          <label className="block">
            <span className="text-[12.5px] text-ink-muted">Контекст</span>
            <input
              value={draft.model.contextTokens}
              onChange={(event) => patchModel({ contextTokens: Number(event.target.value.replace(/\D/g, '')) })}
              inputMode="numeric"
              placeholder={String(RECOMMENDED.contextTokens)}
              className={INPUT}
            />
          </label>
          <label className="block">
            <span className="text-[12.5px] text-ink-muted">Вход, токенов</span>
            <input
              value={draft.model.maxInputTokens}
              onChange={(event) => patchModel({ maxInputTokens: Number(event.target.value.replace(/\D/g, '')) })}
              inputMode="numeric"
              placeholder={String(RECOMMENDED.maxInputTokens)}
              className={INPUT}
            />
          </label>
          <label className="block">
            <span className="text-[12.5px] text-ink-muted">Выход, токенов</span>
            <input
              value={draft.model.maxOutputTokens}
              onChange={(event) => patchModel({ maxOutputTokens: Number(event.target.value.replace(/\D/g, '')) })}
              inputMode="numeric"
              placeholder={String(RECOMMENDED.maxOutputTokens)}
              className={INPUT}
            />
          </label>
        </div>
        <p className="mt-1 text-[12.5px] leading-[1.4] text-ink-faint">
          Рекомендуем {RECOMMENDED.contextTokens.toLocaleString('ru-RU')} контекста,{' '}
          {RECOMMENDED.maxInputTokens.toLocaleString('ru-RU')} входных и{' '}
          {RECOMMENDED.maxOutputTokens.toLocaleString('ru-RU')} выходных токенов. Значения можно заменить.
        </p>

        <p className="mt-3 rounded-[var(--r-sm)] bg-surface-2 px-3 py-2.5 text-[13px] leading-[1.45] text-warning">
          Важно: модель обязательно должна поддерживать изображения (vision). Без этого чек не
          распознать, даже если ключ верный.
        </p>

        {error && (
          <p className="mt-3 rounded-[var(--r-sm)] bg-surface-2 px-3 py-2 text-[13px] leading-[1.45] text-danger">
            {error}
          </p>
        )}
        {checkNote && !error && (
          <p className="mt-3 rounded-[var(--r-sm)] bg-surface-2 px-3 py-2 text-[13px] leading-[1.45] text-ink-muted">
            {checkNote}
          </p>
        )}

        <div className="mt-4 flex gap-2">
          <button
            type="button"
            disabled={checking}
            onClick={check}
            className="min-h-11 flex-1 rounded-full bg-surface-2 px-4 text-[15px] text-ink disabled:opacity-50"
          >
            {checking ? 'Проверяем…' : 'Проверить ключ'}
          </button>
          <button
            type="button"
            onClick={save}
            className="min-h-11 flex-1 rounded-full bg-accent px-4 text-[15px] font-medium text-accent-ink"
          >
            Сохранить
          </button>
        </div>
      </div>
    </Sheet>
  )
}
