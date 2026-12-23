// Feature: yoru-anime-platform, Property 9
// Feature: yoru-anime-platform, Property 10
// Tasks 5.3, 5.4, 5.5 — API client unit + property tests
// Property 9: Rate-limiter delays the 61st request — Validates: Requirements 1.5
// Property 10: Concurrent identical requests deduplicate to one outbound call — Validates: Requirements 1.4

import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import * as fc from 'fast-check'
import { tenraiFetch } from '@/lib/tenrai/client'
import {
  canSendRequest,
  recordRequest,
  resetRateLimiter,
  WINDOW_MS,
  MAX_REQUESTS_PER_MINUTE,
} from '@/lib/tenrai/rate-limiter'

function okResponse(payload: unknown) {
  return {
    ok: true,
    status: 200,
    statusText: 'OK',
    json: async () => payload,
  }
}

function errorResponse(status: number, statusText: string) {
  return {
    ok: false,
    status,
    statusText,
    json: async () => ({}),
  }
}

beforeEach(() => {
  resetRateLimiter()
  vi.unstubAllGlobals()
})

afterEach(() => {
  vi.unstubAllGlobals()
  resetRateLimiter()
})

describe('tenraiFetch unit behaviour', () => {
  it('returns parsed JSON data with a null error on success', async () => {
    const payload = { data: [{ mal_id: 1, title: 'Yoru' }] }
    const fetchMock = vi.fn().mockResolvedValue(okResponse(payload))
    vi.stubGlobal('fetch', fetchMock)

    const result = await tenraiFetch<{ data: unknown[] }>('/anime', {
      page: '1',
    })

    expect(result.error).toBeNull()
    expect(result.data).toEqual(payload)
    expect(fetchMock).toHaveBeenCalledTimes(1)
  })

  it.each([429, 503])(
    'returns a structured error (status %i) without a stack trace',
    async (status) => {
      const statusText = status === 429 ? 'Too Many Requests' : 'Service Unavailable'
      vi.stubGlobal(
        'fetch',
        vi.fn().mockResolvedValue(errorResponse(status, statusText))
      )

      const result = await tenraiFetch('/anime')

      expect(result.data).toBeNull()
      expect(result.error).not.toBeNull()
      expect(result.error?.status).toBe(status)
      expect(result.error?.message).toContain(String(status))
      expect(JSON.stringify(result.error)).not.toContain('stack')
    }
  )

  it('returns a structured status-0 error when the network fails', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockRejectedValue(new Error('ECONNREFUSED'))
    )

    const result = await tenraiFetch('/anime')

    expect(result.data).toBeNull()
    expect(result.error?.status).toBe(0)
    expect(result.error?.message).toContain('Network error')
    expect(JSON.stringify(result.error)).not.toContain('stack')
  })
})

describe('Property 10: concurrent identical requests deduplicate to one outbound call', () => {
  it('deduplicates N concurrent requests for the same URL+params', async () => {
    await fc.assert(
      fc.asyncProperty(fc.integer({ min: 2, max: 8 }), async (n) => {
        resetRateLimiter()
        const payload = { data: [{ mal_id: n }] }
        const fetchMock = vi.fn().mockResolvedValue(okResponse(payload))
        vi.stubGlobal('fetch', fetchMock)

        const results = await Promise.all(
          Array.from({ length: n }, () =>
            tenraiFetch('/anime', { page: '1', limit: '24' })
          )
        )

        // Exactly one outbound network call
        expect(fetchMock).toHaveBeenCalledTimes(1)
        // Every caller receives the same successful payload
        for (const result of results) {
          expect(result.error).toBeNull()
          expect(result.data).toEqual(payload)
        }

        vi.unstubAllGlobals()
      }),
      { numRuns: 100 }
    )
  })
})

describe('Property 9: rate-limiter delays the 61st request', () => {
  it('allows at most 60 requests per sliding window, then recovers', () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 1, max: MAX_REQUESTS_PER_MINUTE }),
        fc.integer({ min: 0, max: 1 }),
        (requestsSentInWindow, extraOffset) => {
          const now = 1_000_000
          resetRateLimiter()

          // Simulate `requestsSentInWindow` (≤ 60) requests already dispatched
          // inside the current window.
          for (let i = 0; i < requestsSentInWindow; i++) {
            recordRequest(now - 1)
          }

          if (requestsSentInWindow < MAX_REQUESTS_PER_MINUTE) {
            // While fewer than 60 requests are in flight in the window, the
            // next request (the ≤ 60th) may be dispatched immediately.
            expect(canSendRequest(now)).toBe(true)
          } else {
            // The 61st request inside the same window is delayed — never
            // silently dropped: waitForToken retries until a token frees up.
            expect(canSendRequest(now)).toBe(false)
          }

          // Fill the window up to the 60-request cap.
          for (let i = requestsSentInWindow; i < MAX_REQUESTS_PER_MINUTE; i++) {
            recordRequest(now - 1)
          }

          // With a full window, no further request may be dispatched.
          expect(canSendRequest(now)).toBe(false)

          // Once the window has fully slid past every recorded timestamp,
          // requests are allowed again (the delayed request eventually fires).
          const later = now + WINDOW_MS + extraOffset
          expect(canSendRequest(later)).toBe(true)
        }
      ),
      { numRuns: 100 }
    )
  })
})
