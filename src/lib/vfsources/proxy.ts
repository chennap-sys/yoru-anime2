// ============================================================
// YORU — Source_Proxy helpers (/api/stream/[vid] backing logic)
//
// Pure, testable pieces of the optional mp4/hls fallback proxy:
// upstream request header construction, upstream fetching with the
// 15-second timeout, hop-by-hop header stripping, and the final
// passthrough Response construction. The route handler in
// `src/app/api/stream/[vid]/route.ts` composes these helpers;
// behaviour is unchanged for the deployed route.
//
// Requirements: 19.7, 19.8
// ============================================================

import { NextResponse } from 'next/server'

/**
 * Hop-by-hop headers that must be stripped before relaying to the
 * client. Sending these over HTTP/1.1-style chunked or
 * connection-level headers would break HTTP/2 framing and confuse
 * intermediaries.
 */
export const HOP_BY_HOP_HEADERS: ReadonlySet<string> = new Set([
  'transfer-encoding',
  'connection',
  'keep-alive',
  'upgrade',
])

/** Chrome 124 on Windows — accepted by Sibnet, Vidmoly, and SendVid. */
export const PROXY_USER_AGENT =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36'

/**
 * Default upstream request headers for a proxied source URL:
 * the origin of the upstream URL as Referer (most CDN/embed hosts
 * only validate the Origin/Host, not a full path) plus the Chrome
 * User-Agent string. Throws for an unparsable URL — callers map
 * that to a 502.
 */
export function buildUpstreamHeaders(url: string): HeadersInit {
  return {
    Referer: new URL(url).origin,
    'User-Agent': PROXY_USER_AGENT,
  }
}

/** Copy upstream headers minus every hop-by-hop entry. */
export function stripHopByHopHeaders(upstreamHeaders: Headers): Headers {
  const relayHeaders = new Headers()
  upstreamHeaders.forEach((value, key) => {
    if (!HOP_BY_HOP_HEADERS.has(key.toLowerCase())) {
      relayHeaders.set(key, value)
    }
  })
  return relayHeaders
}

/**
 * Relay an upstream response to the client unchanged: the upstream
 * HTTP status, every non-hop-by-hop header (content-type,
 * content-length, …), and the body stream itself — no intermediate
 * buffering, byte-for-byte passthrough (Req 19.8).
 */
export function buildProxyResponse(upstream: Response): NextResponse {
  return new NextResponse(upstream.body, {
    status: upstream.status,
    headers: stripHopByHopHeaders(upstream.headers),
  })
}

/** Upstream fetch timeout (Req 19.9 applies the same budget upstream). */
export const UPSTREAM_TIMEOUT_MS = 15_000

export type UpstreamFetchResult =
  | { ok: true; response: Response }
  | { ok: false; timedOut: boolean }

/**
 * Fetch the upstream stream URL with the given headers and a
 * 15-second AbortController timeout. Never throws: network errors
 * and timeouts surface as `{ ok: false }` so the route can answer
 * with a single 502 shape.
 */
export async function fetchUpstream(
  url: string,
  headers: HeadersInit
): Promise<UpstreamFetchResult> {
  const controller = new AbortController()
  const timeoutId = setTimeout(() => controller.abort(), UPSTREAM_TIMEOUT_MS)

  try {
    const response = await fetch(url, {
      headers,
      signal: controller.signal,
      // 'follow' is fine here because providers routinely redirect to CDN shards.
      redirect: 'follow',
    })
    return { ok: true, response }
  } catch (err: unknown) {
    const timedOut = err instanceof Error && err.name === 'AbortError'
    return { ok: false, timedOut }
  } finally {
    clearTimeout(timeoutId)
  }
}
