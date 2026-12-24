// Feature: yoru-anime-platform, Property 15: Source_Proxy passthrough preserves stream content
// Task 18.13 — property test for the /api/stream/[vid] Source_Proxy passthrough
// **Validates: Requirements 19.7, 19.8**

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import * as fc from 'fast-check'
import type { NextRequest } from 'next/server'
import {
  buildUpstreamHeaders,
  HOP_BY_HOP_HEADERS,
  stripHopByHopHeaders,
} from '@/lib/vfsources/proxy'

// --- Mocked DB seam -----------------------------------------------------------

/**
 * Per-test `video_sources` row state surfaced through a mocked
 * `@/lib/supabase/server` module: the route's `.from('video_sources')
 * .select().eq().single()` chain resolves against this holder.
 */
const dbState = vi.hoisted(() => ({
  row: null as Record<string, unknown> | null,
  error: null as unknown,
}))

vi.mock('@/lib/supabase/server', () => ({
  createServerClient: () => ({
    from: () => ({
      select: () => ({
        eq: () => ({
          single: async () => ({ data: dbState.row, error: dbState.error }),
        }),
      }),
    }),
  }),
}))

import { GET } from '@/app/api/stream/[vid]/route'

interface ProxyableSourceRow extends Record<string, unknown> {
  id: number
  url: string
  source_type: string
  active: boolean
  needs_proxy: boolean
}

/** Default proxied mp4 row (Req 19.7 happy path). */
function proxyableSource(
  overrides: Partial<ProxyableSourceRow> = {}
): ProxyableSourceRow {
  return {
    id: 1,
    url: 'https://cdn.example/stream/1.mp4',
    source_type: 'mp4',
    active: true,
    needs_proxy: true,
    ...overrides,
  }
}

const PROXY_URL = 'https://cdn.example/stream/1.mp4'

/** Invoke the route handler with the given route parameter. */
function callRoute(vid: string): Promise<Response> {
  return GET(undefined as unknown as NextRequest, { params: { vid } })
}

async function readBody(response: Response): Promise<Uint8Array> {
  return new Uint8Array(await response.arrayBuffer())
}

/** Upstream response stand-in served by the mocked global fetch. */
function upstreamResponse(
  status: number,
  headers: Record<string, string>,
  body: Uint8Array
): Response {
  return new Response(body as unknown as BodyInit, { status, headers })
}

// --- Generators ----------------------------------------------------------------

const STATUS_VARIANTS = [
  200, 201, 206, 301, 302, 303, 307, 403, 418, 451, 500, 503,
] as const

const statusArb = fc.constantFrom(...STATUS_VARIANTS)

const contentTypeArb = fc.oneof(
  fc.constantFrom(
    'video/mp4',
    'application/vnd.apple.mpegurl',
    'application/octet-stream',
    'text/plain'
  ),
  fc.integer({ min: 0, max: 999 }).map(n => `test/${n}; charset=utf-8`)
)

const contentLengthArb = fc.integer({ min: 0, max: 9999 }).map(n => String(n))

const extraHeaderNameArb = fc.constantFrom(
  'x-session-id',
  'etag',
  'accept-ranges',
  'cache-control',
  'x-trace'
)

const extraHeadersArb = fc.uniqueArray(
  extraHeaderNameArb.map(name => ({
    name,
    value: `value-${name}`,
  })),
  { selector: (pair: { name: string }) => pair.name, maxLength: 5 }
)

const bodyArb = fc.uint8Array({ minLength: 0, maxLength: 4096 })

interface UpstreamScenario {
  status: number
  contentType: string | null
  contentLength: string | null
  extraHeaders: Array<{ name: string; value: string }>
  body: Uint8Array
}

const scenarioArb: fc.Arbitrary<UpstreamScenario> = fc.record({
  status: statusArb,
  contentType: fc.option(contentTypeArb, { nil: null }),
  contentLength: fc.option(contentLengthArb, { nil: null }),
  extraHeaders: extraHeadersArb,
  body: bodyArb,
})

/** Upstream header set implied by a scenario (plus always-present extras). */
function upstreamHeaderRecord(scenario: UpstreamScenario): Record<string, string> {
  const headers: Record<string, string> = {}
  if (scenario.contentType !== null) headers['content-type'] = scenario.contentType
  if (scenario.contentLength !== null) headers['content-length'] = scenario.contentLength
  for (const extra of scenario.extraHeaders) headers[extra.name] = extra.value
  return headers
}

// --- Test lifecycle -------------------------------------------------------------

let fetchMock: ReturnType<typeof vi.fn>

beforeEach(() => {
  dbState.row = null
  dbState.error = null
  fetchMock = vi.fn()
  vi.stubGlobal('fetch', fetchMock)
})

afterEach(() => {
  vi.unstubAllGlobals()
  vi.useRealTimers()
})

// --- Property 15 ----------------------------------------------------------------

describe('Property 15: Source_Proxy passthrough preserves stream content', () => {
  it('holds across arbitrary upstream statuses, headers, and bodies', async () => {
    await fc.assert(
      fc.asyncProperty(scenarioArb, async scenario => {
        dbState.row = proxyableSource()

        // Fresh upstream per run: the route performs exactly one fetch.
        fetchMock.mockReset()
        const headerRecord = upstreamHeaderRecord(scenario)
        fetchMock.mockResolvedValueOnce(
          upstreamResponse(scenario.status, headerRecord, scenario.body)
        )

        const relayed = await callRoute('1')

        // The upstream URL was fetched server-side (Req 19.7).
        expect(fetchMock).toHaveBeenCalledTimes(1)
        expect(fetchMock.mock.calls[0][0]).toBe(PROXY_URL)

        // The HTTP status passes through unchanged — including redirect,
        // forbidden, and server-error variants, so the YORU Player can
        // advance to the next source on any non-2xx relay (Req 19.7/19.8).
        expect(relayed.status).toBe(scenario.status)

        // Content-type and content-length pass through exactly as the
        // upstream declared them (Req 19.8).
        expect(relayed.headers.get('content-type')).toBe(scenario.contentType)
        expect(relayed.headers.get('content-length')).toBe(scenario.contentLength)

        // Every non-hop-by-hop upstream header is relayed with its value.
        const upstreamHeaders = new Headers(headerRecord)
        const expected = new Map<string, string>()
        upstreamHeaders.forEach((value, key) => {
          if (!HOP_BY_HOP_HEADERS.has(key.toLowerCase())) {
            expected.set(key, value)
          }
        })
        let relayedCount = 0
        relayed.headers.forEach((value, key) => {
          relayedCount += 1
          expect(expected.get(key)).toBe(value)
        })
        expect(relayedCount).toBe(expected.size)

        // Hop-by-hop headers never appear in the relayed response.
        HOP_BY_HOP_HEADERS.forEach(hop => {
          expect(relayed.headers.get(hop)).toBeNull()
        })

        // The relayed body is byte-for-byte identical to the upstream body.
        const relayedBody = await readBody(relayed)
        expect(relayedBody.byteLength).toBe(scenario.body.byteLength)
        expect(Array.from(relayedBody)).toEqual(Array.from(scenario.body))
      }),
      { numRuns: 100 }
    )
  })
})

// --- Helper-level unit cases ------------------------------------------------------

describe('Source_Proxy helpers — concrete cases', () => {
  it('builds default upstream headers from the upstream origin', () => {
    const headers = buildUpstreamHeaders('https://cdn.example/path/file.mp4') as Record<
      string,
      string
    >
    expect(headers['Referer']).toBe('https://cdn.example')
    expect(headers['User-Agent']).toContain('Chrome/')
  })

  it('rejects unparsable source URLs so the route answers 502', () => {
    expect(() => buildUpstreamHeaders('not-a-url')).toThrow()
  })

  it('strips hop-by-hop headers while preserving all other upstream headers', () => {
    const upstream = new Headers({
      'content-type': 'video/mp4',
      'content-length': '7',
      'transfer-encoding': 'chunked',
      connection: 'keep-alive',
      'keep-alive': 'timeout=5',
      upgrade: 'websocket',
      'x-keep': '1',
    })

    const stripped = stripHopByHopHeaders(upstream)

    HOP_BY_HOP_HEADERS.forEach(hop => {
      expect(stripped.get(hop)).toBeNull()
    })
    expect(stripped.get('content-type')).toBe('video/mp4')
    expect(stripped.get('content-length')).toBe('7')
    expect(stripped.get('x-keep')).toBe('1')
    let count = 0
    stripped.forEach(() => {
      count += 1
    })
    expect(count).toBe(3)
  })
})

// --- Route-level concrete cases ----------------------------------------------------

describe('Source_Proxy route — concrete cases', () => {
  it('answers 502 when the upstream fetch fails with a network error', async () => {
    dbState.row = proxyableSource()
    fetchMock.mockRejectedValueOnce(new TypeError('fetch failed'))

    const relayed = await callRoute('1')

    expect(relayed.status).toBe(502)
    const payload = (await relayed.json()) as { error: string }
    expect(payload.error).toBe('Upstream unreachable')
  })

  it('answers 502 when the upstream fetch times out (AbortError)', async () => {
    dbState.row = proxyableSource()
    vi.useFakeTimers()
    fetchMock.mockImplementationOnce(
      (_url: unknown, init?: { signal?: AbortSignal }) =>
        new Promise((_resolve, reject) => {
          init?.signal?.addEventListener('abort', () => {
            const abortError = new Error('The operation was aborted')
            abortError.name = 'AbortError'
            reject(abortError)
          })
        })
    )

    const pending = callRoute('1')
    await vi.advanceTimersByTimeAsync(15_000)
    const relayed = await pending

    expect(relayed.status).toBe(502)
    const payload = (await relayed.json()) as { error: string }
    expect(payload.error).toBe('Upstream timeout')
  })

  it('relays upstream 403 and 500 statuses unchanged', async () => {
    for (const status of [403, 500]) {
      dbState.row = proxyableSource()
      const body = new Uint8Array([1, 2, 3, status % 256])
      fetchMock.mockReset()
      fetchMock.mockResolvedValueOnce(
        upstreamResponse(
          status,
          { 'content-type': 'video/mp4', 'content-length': '4' },
          body
        )
      )

      const relayed = await callRoute('1')

      expect(relayed.status).toBe(status)
      expect(relayed.headers.get('content-type')).toBe('video/mp4')
      expect(Array.from(await readBody(relayed))).toEqual(Array.from(body))
    }
  })

  it('guards: invalid id, missing row, inactive row, non-proxy row, iframe row', async () => {
    fetchMock.mockResolvedValueOnce(upstreamResponse(200, {}, new Uint8Array(0)))

    // Invalid route parameter.
    dbState.row = proxyableSource()
    expect((await callRoute('abc')).status).toBe(400)
    expect((await callRoute('0')).status).toBe(400)

    // Missing row / DB error.
    dbState.row = null
    dbState.error = { code: 'PGRST116' }
    expect((await callRoute('1')).status).toBe(404)

    // Inactive row.
    dbState.error = null
    dbState.row = proxyableSource({ active: false })
    expect((await callRoute('1')).status).toBe(404)

    // Direct-play row (needs_proxy=false) must not be proxied.
    dbState.row = proxyableSource({ needs_proxy: false })
    expect((await callRoute('1')).status).toBe(400)

    // Iframe rows never transit the proxy.
    dbState.row = proxyableSource({ source_type: 'iframe', needs_proxy: true })
    expect((await callRoute('1')).status).toBe(422)

    // No upstream fetch ever happened for any guard outcome.
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('answers 502 for a stored row whose URL cannot be parsed', async () => {
    dbState.row = proxyableSource({ url: 'not-a-url' })

    const relayed = await callRoute('1')

    expect(relayed.status).toBe(502)
    expect(fetchMock).not.toHaveBeenCalled()
  })
})
