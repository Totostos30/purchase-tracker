import { showDevTools } from '@/lib/settings'

/**
 * Тестовые хуки для скриншотов и аудита: в интерфейсе кнопок «демо-данные»
 * и «очистить всё» больше нет, но e2e-скриптам нужно чем-то наполнять базу.
 *
 * Доступно только в режиме разработки или при `?dev=1`, в обычной сборке
 * блок не выполняется и демо-данные не попадают в бандл.
 */
export function installDevHooks(): void {
  if (!showDevTools()) return

  void import('@/db/demo').then((demo) => {
    const target = window as unknown as {
      __seedDemo?: () => Promise<void>
      __clearAll?: () => Promise<void>
    }
    target.__seedDemo = async () => {
      await demo.seedDemoData()
    }
    target.__clearAll = async () => {
      await demo.clearAllData()
    }

    // Диагностика для e2e: состояние формы, черновика и восстановления
    const extra = target as unknown as {
      __stores?: () => Promise<Record<string, unknown>>
      __seedReceiptDraft?: () => Promise<void>
      __mockBackups?: (entries: Array<{ name: string; label: string; size?: number }> | null) => void
      __addFamilyMember?: (name: string) => Promise<string>
    }
    // Подмена списка бэкапов для e2e: реальную папку в браузере не выбрать
    extra.__mockBackups = (entries) => {
      ;(window as unknown as { __mockBackups?: unknown }).__mockBackups = entries ?? undefined
    }
    extra.__addFamilyMember = async (name) => {
      const { db } = await import('@/db/db')
      const now = Date.now()
      const id = `dev-${now.toString(36)}-${Math.random().toString(36).slice(2, 6)}`
      await db.familyMembers.put({
        id,
        name,
        archived: 0,
        sort: now,
        createdAt: now,
        updatedAt: now,
      })
      return id
    }
    extra.__stores = async () => {
      const [{ useEditorStore }, { useRecoveryStore }, { useReceiptStore }] = await Promise.all([
        import('@/features/entries/editorStore'),
        import('@/features/entries/recoveryStore'),
        import('@/features/receipts/receiptStore'),
      ])
      const editorState = useEditorStore.getState()
      const recoveryState = useRecoveryStore.getState()
      const receipt = useReceiptStore.getState()
      return {
        editor: {
          open: editorState.open,
          entry: Boolean(editorState.entry),
          pending: Boolean(editorState.pendingDraft),
        },
        recovery: { kind: recoveryState.kind },
        receipt: {
          scanOpen: receipt.scanOpen,
          reviewOpen: receipt.reviewOpen,
          hasDraft: Boolean(receipt.draft),
          items: receipt.draft?.parsed.items.length ?? 0,
        },
      }
    }
    // Открыть проверку чека с фейковым распознаванием: e2e восстановления
    extra.__seedReceiptDraft = async () => {
      const { receiptFlow } = await import('@/features/receipts/receiptStore')
      receiptFlow.setDraft({
        photo: new Blob(['x'], { type: 'image/jpeg' }),
        source: 'ocr',
        parsed: {
          totalCents: 12_345,
          date: new Date().toLocaleDateString('sv'),
          items: [
            { name: 'Молоко', qty: 1, unitCents: 5_000, sumCents: 5_000, confidence: 0.9 },
            { name: 'Хлеб', qty: 1, unitCents: 7_345, sumCents: 7_345, confidence: 0.9 },
          ],
          warnings: [],
          rawText: 'сырой текст',
        },
      })
    }
  })
}
