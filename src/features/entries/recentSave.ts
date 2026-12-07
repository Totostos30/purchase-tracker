/**
 * Память о только что сохранённой записи: история один раз подсвечивает строку.
 * Живёт в модуле, чтобы не тащить состояние через шит и страницу.
 */

let recentId: string | null = null

export function markSaved(id: string): void {
  recentId = id
}

/** Забрать id (одноразово): подсветка нужна только при первом показе */
export function takeSaved(): string | null {
  const value = recentId
  recentId = null
  return value
}
