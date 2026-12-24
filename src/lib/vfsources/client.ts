// ============================================================
// YORU — VF/VOSTFR Provider HTTP client (server-side only)
//
// Shared typed client for the self-hosted Providers (Zero Mapper
// primary, AnimeSamaApi fallback). Fully separate from the Tenrai
// `ApiClient`: no shared rate-limiter, cache, or in-flight state —
// each Provider base URL gets its own isolated client instance.
//
// Behaviour:
//   - 10-second per-request timeout via AbortController (Req 19.9)
//   - structured errors `{ status, message }` — never raw stack traces
//   - in-memory TTL cache (~15 min) keyed by the full request URL
//   - in-flight deduplication: concurrent identical GETs share one Promise
//   - server-side only; no network call happens at import time
//
// Requirements: 19.1, 19.9
// ============================================================

import type { ProviderError, ProviderResult } from './types'

/** Per-request timeout applied to every Provider call (Req 19.9). */
const REQUEST_TIMEOUT_MS = 10_000

/** TTL of the in-memory GET cache. */
const CACHE_TTL_MS = 15 * 60 * 1000

interface CacheEntry {
  expiresAt: number
  value: unknown
}

export interface ProviderClient {
  /** Cached, deduplicated GET returning a structured result union. */
  get<T>(path: string, params?: Record<string, string>): Promise<ProviderResult<T>>
  /** Uncached POST returning a structured result union. */
  post<T>(path: string, body?: unknown): Promise<ProviderResult<T>>
  /** Drops cached GET entries and in-flight promises (tests / forced refresh). */
  reset(): void
}

/** One isolated client instance per Provider base URL. */
const clientsByBaseUrl = new Map<string, ProviderClient>()

/**
 * Returns (creating on first use) the isolated Provider client for a
 * base URL. Client state (cache + in-flight map) is never shared with
 * the Tenrai `ApiClient` nor across distinct Provider base URLs.
 */
export function getProviderClient(baseUrl: string): ProviderClient {
  const key = baseUrl.replace(/\/+$/, '')
  let client = clientsByBaseUrl.get(key)
  if (!client) {
    client = createProviderClient(key)
    clientsByBaseUrl.set(key, client)
  }
  return client
}

/** Creates a client bound to one base URL with its own cache state. */
function createProviderClient(baseUrl: string): ProviderClient {
  const cache = new Map<string, CacheEntry>()
  const inFlight = new Map<string, Promise<ProviderResult<unknown>>>()

  function buildUrl(path: string, params?: Record<string, string>): string {
    const url = new URL(`${baseUrl}${path.startsWith('/') ? path : `/${path}`}`)
    if (params) {
      for (const [k, v] of Object.entries(params)) url.searchParams.set(k, v)
    }
    return url.toString()
  }

  /** Fire-and-shape single GET against the Provider with timeout. */
  async function fetchOnce<T>(url: string): Promise<ProviderResult<T>> {
    const controller = new AbortController()
    const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS)
    try {
      const res = await fetch(url, {
        method: 'GET',
        headers: { accept: 'application/json' },
        signal: controller.signal,
        cache: 'no-store',
      })
      if (!res.ok) {
        return {
          data: null,
          error: providerError(
            res.status,
            `VF Provider error: ${res.status} ${res.statusText}`
          ),
        }
      }
      try {
        const json = (await res.json()) as T
        return { data: json, error: null }
      } catch {
        return {
          data: null,
          error: providerError(0, 'VF Provider returned a non-JSON body'),
        }
      }
    } catch {
      // Network failure or 10-second timeout — structured error, no stack.
      return {
        data: null,
        error: providerError(
          0,
          'VF Provider request failed or timed out (10s limit)'
        ),
      }
    } finally {
      clearTimeout(timer)
    }
  }

  return {
    get<T>(path: string, params?: Record<string, string>): Promise<ProviderResult<T>> {
      const url = buildUrl(path, params)

      const cached = cache.get(url)
      if (cached && cached.expiresAt > Date.now()) {
        return Promise.resolve({ data: cached.value as T, error: null })
      }
      if (cached) cache.delete(url)

      // In-flight deduplication: concurrent identical GETs share one Promise.
      const existing = inFlight.get(url)
      if (existing) return existing as Promise<ProviderResult<T>>

      const promise = (async (): Promise<ProviderResult<T>> => {
        const result = await fetchOnce<T>(url)
        if (!result.error) {
          cache.set(url, { expiresAt: Date.now() + CACHE_TTL_MS, value: result.data })
        }
        return result
      })()

      inFlight.set(url, promise as Promise<ProviderResult<unknown>>)
      // Remove from the in-flight map on settle so later calls re-fetch
      // (from cache when successful, from the network when failed).
      void promise.finally(() => {
        inFlight.delete(url)
      })
      return promise
    },

    async post<T>(path: string, body?: unknown): Promise<ProviderResult<T>> {
      const url = buildUrl(path)
      const controller = new AbortController()
      const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS)
      try {
        const res = await fetch(url, {
          method: 'POST',
          headers: {
            accept: 'application/json',
            ...(body !== undefined ? { 'content-type': 'application/json' } : {}),
          },
          ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
          signal: controller.signal,
          cache: 'no-store',
        })
        if (!res.ok) {
          return {
            data: null,
            error: providerError(
              res.status,
              `VF Provider error: ${res.status} ${res.statusText}`
            ),
          }
        }
        try {
          const json = (await res.json()) as T
          return { data: json, error: null }
        } catch {
          return {
            data: null,
            error: providerError(0, 'VF Provider returned a non-JSON body'),
          }
        }
      } catch {
        return {
          data: null,
          error: providerError(
            0,
            'VF Provider request failed or timed out (10s limit)'
          ),
        }
      } finally {
        clearTimeout(timer)
      }
    },

    reset(): void {
      cache.clear()
      inFlight.clear()
    },
  }
}

/** Builds the structured error contract shared by every adapter call. */
function providerError(status: number, message: string): ProviderError {
  return { status, message }
}
