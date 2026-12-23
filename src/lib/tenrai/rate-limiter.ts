// ============================================================
// YORU — Tenrai rate limiter (extracted from client.ts)
// Sliding-window counter capped at 60 requests / minute.
// Pure module with an injectable clock so tests can simulate
// timestamps without touching the global Date object.
// Requirements: 1.2, 1.5
// ============================================================

export const MAX_REQUESTS_PER_MINUTE = 60
export const WINDOW_MS = 60_000

/**
 * Timestamps of requests sent inside the current sliding window.
 * Module-level singleton state, shared with client.ts.
 */
let requestTimestamps: number[] = []

/**
 * Returns true when a new request may be sent right now, i.e. fewer than
 * MAX_REQUESTS_PER_MINUTE requests were recorded inside the last WINDOW_MS.
 * Timestamps older than the window are evicted on every call.
 */
export function canSendRequest(now: number = Date.now()): boolean {
  requestTimestamps = requestTimestamps.filter((t) => now - t < WINDOW_MS)
  return requestTimestamps.length < MAX_REQUESTS_PER_MINUTE
}

/**
 * Records that one request was sent at the given instant.
 */
export function recordRequest(now: number = Date.now()): void {
  requestTimestamps.push(now)
}

/**
 * Number of requests currently counted inside the sliding window
 * (evicting expired timestamps first). Exposed for observability/tests.
 */
export function recordedRequestCount(now: number = Date.now()): number {
  requestTimestamps = requestTimestamps.filter((t) => now - t < WINDOW_MS)
  return requestTimestamps.length
}

/**
 * Resets the limiter state. Intended for tests and long-lived
 * server restarts.
 */
export function resetRateLimiter(): void {
  requestTimestamps = []
}
