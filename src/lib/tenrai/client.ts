// ============================================================
// YORU — Tenrai API Client
// Token-bucket rate limiter (60 req/min) + in-flight deduplication
// Requirements: 1.2, 1.3, 1.4, 1.5
// ============================================================

import type { ApiResult, ApiError } from './types'
import {
  canSendRequest,
  recordRequest,
  resetRateLimiter,
} from './rate-limiter'

export { resetRateLimiter }

const BASE_URL = process.env.TENRAI_BASE_URL ?? 'https://api.tenrai.org/v1'

// --- Rate limiting: wait until a token is available (no silent drops) ---
function waitForToken(): Promise<void> {
  return new Promise(resolve => {
    const check = () => {
      if (canSendRequest()) {
        resolve()
      } else {
        // Retry after 100 ms
        setTimeout(check, 100)
      }
    }
    check()
  })
}

// --- In-flight deduplication map ---
const inFlight = new Map<string, Promise<unknown>>()

// --- Core fetch helper ---
export async function tenraiFetch<T>(
  path: string,
  params?: Record<string, string>
): Promise<ApiResult<T>> {
  const url = new URL(`${BASE_URL}${path}`)
  if (params) {
    Object.entries(params).forEach(([k, v]) => url.searchParams.set(k, v))
  }
  const key = url.toString()

  // Deduplication: return existing in-flight promise if present
  if (inFlight.has(key)) {
    return inFlight.get(key) as Promise<ApiResult<T>>
  }

  const promise = (async (): Promise<ApiResult<T>> => {
    try {
      // Rate limit: wait until a token is available
      await waitForToken()
      recordRequest()

      const res = await fetch(url.toString(), {
        next: { revalidate: 300 }, // Next.js ISR cache — 5 min
      })

      if (!res.ok) {
        const error: ApiError = {
          status: res.status,
          message: `Tenrai API error: ${res.status} ${res.statusText}`,
        }
        return { data: null, error }
      }

      const json = (await res.json()) as T
      return { data: json, error: null }
    } catch {
      const error: ApiError = {
        status: 0,
        message: 'Network error: unable to reach Tenrai API',
      }
      return { data: null, error }
    } finally {
      inFlight.delete(key)
    }
  })()

  inFlight.set(key, promise)
  return promise
}
