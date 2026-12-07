/** Считает статистику в фоновом потоке: не блокирует интерфейс на больших базах. */
import { buildStats, type Stats, type StatsInput } from '@/features/stats/aggregate'

interface Request {
  id: number
  input: StatsInput
}

self.onmessage = (event: MessageEvent<Request>) => {
  const { id, input } = event.data
  try {
    const stats: Stats = buildStats(input)
    self.postMessage({ id, stats })
  } catch (error) {
    self.postMessage({ id, error: String(error) })
  }
}
