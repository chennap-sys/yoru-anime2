// ============================================================
// YORU — Watchlist status mapping helper
// Pure function replicating the upsert/update status semantics used
// by /api/library: last applied status wins, and completed_at is set
// only when the resulting status is 'completed'.
// Requirements: 9.2, 9.3
// ============================================================

export const WATCHLIST_STATUSES = [
  'watching',
  'completed',
  'plan_to_watch',
  'on_hold',
  'dropped',
] as const

export type WatchlistStatus = (typeof WATCHLIST_STATUSES)[number]

// Type alias (not an interface) so rows remain assignable to the generic
// Record<string, unknown> constraint used by the in-memory test table.
export type WatchlistRow = {
  user_id: string
  anime_id: number
  status: WatchlistStatus
  completed_at: string | null
  updated_at: string
}

/**
 * Applies a new status to a watchlist row (pure — returns a new object).
 * `completed_at` is populated exactly when the applied status is
 * 'completed', and cleared otherwise.
 */
export function applyStatus(
  row: WatchlistRow,
  status: WatchlistStatus,
  now: string = new Date().toISOString()
): WatchlistRow {
  return {
    ...row,
    status,
    completed_at: status === 'completed' ? now : null,
    updated_at: now,
  }
}
