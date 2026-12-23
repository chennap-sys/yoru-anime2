// ============================================================
// YORU — Watch-progress autosave decision (pure logic)
// Requirements: 6.1, 6.3
// Extracted from useProgress so the 15-second interval rule is
// unit-testable in isolation (Property 12).
// ============================================================

export const SAVE_INTERVAL_SEC = 15

/**
 * Returns true when the playback position has advanced at least
 * SAVE_INTERVAL_SEC seconds past the last saved timestamp.
 */
export function shouldSave(current: number, lastSaved: number): boolean {
  return current - lastSaved >= SAVE_INTERVAL_SEC
}

/**
 * Number of autosave POSTs fired when an episode of the given duration
 * (in seconds) is played continuously from the start.
 */
export function callsForDuration(durationSec: number): number {
  return Math.floor(durationSec / SAVE_INTERVAL_SEC)
}
