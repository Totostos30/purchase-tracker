import { useEffect, useMemo, useRef, useState } from 'react'
import { buildStats, type Stats, type StatsInput } from '@/features/stats/aggregate'

/** С какого размера базы уводим расчёт в фоновый поток */
const WORKER_THRESHOLD = 1500

/**
 * Статистика периода. На небольших базах считается сразу в компоненте,
 * на больших — в Web Worker: страница остаётся отзывчивой.
 */
export function useStats(input: StatsInput | null, loading: boolean): Stats | null {
  const sync = useMemo(() => {
    if (!input) return null
    if (input.entries.length <= WORKER_THRESHOLD) return buildStats(input)
    return null
  }, [input])

  const workerRef = useRef<Worker | null>(null)
  const [asyncStats, setAsyncStats] = useState<{ key: string; stats: Stats } | null>(null)

  const key = input
    ? `${input.period}|${input.customRange?.start ?? ''}|${input.customRange?.end ?? ''}|${input.today}|${input.entries.length}|${input.receiptItems.length}|${input.categories.length}`
    : ''

  useEffect(() => {
    if (!input || sync) return
    if (typeof Worker === 'undefined') {
      setAsyncStats({ key, stats: buildStats(input) })
      return
    }

    if (!workerRef.current) {
      workerRef.current = new Worker(new URL('./aggregate.worker.ts', import.meta.url), { type: 'module' })
    }

    const worker = workerRef.current
    const id = Date.now()
    const onMessage = (event: MessageEvent<{ id: number; stats?: Stats; error?: string }>) => {
      if (event.data.id !== id || !event.data.stats) return
      setAsyncStats({ key, stats: event.data.stats })
    }

    worker.addEventListener('message', onMessage)
    worker.postMessage({ id, input })

    return () => {
      worker.removeEventListener('message', onMessage)
    }
  }, [input, sync, key])

  useEffect(() => {
    return () => {
      workerRef.current?.terminate()
      workerRef.current = null
    }
  }, [])

  if (sync) return sync
  if (!input) return null
  if (loading) return null
  return asyncStats?.key === key ? asyncStats.stats : null
}
