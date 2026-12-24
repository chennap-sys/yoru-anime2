// ============================================================
// YORU — Source Proxy  /api/stream/[vid]
// Optional fallback route exercised ONLY for mp4/hls video_sources
// rows with needs_proxy = true.  Iframe sources never request it.
// Requirements: 19.7, 19.8
// ============================================================

import { NextRequest, NextResponse } from 'next/server'
import { createServerClient } from '@/lib/supabase/server'

// Hop-by-hop headers that must be stripped before relaying to the client.
// Sending these over HTTP/1.1-style chunked or connection-level headers would
// break HTTP/2 framing and confuse intermediaries.
const HOP_BY_HOP = new Set([
  'transfer-encoding',
  'connection',
  'keep-alive',
  'upgrade',
])

export async function GET(
  _request: NextRequest,
  { params }: { params: { vid: string } }
) {
  // ── 1. Validate the route parameter ────────────────────────────────────────
  const vidRaw = params.vid
  const vid = Number(vidRaw)
  if (!Number.isInteger(vid) || vid <= 0) {
    return NextResponse.json({ error: 'Invalid source id' }, { status: 400 })
  }

  // ── 2. Fetch the video_sources row ─────────────────────────────────────────
  const supabase = createServerClient()
  const { data: source, error } = await supabase
    .from('video_sources')
    .select('id, url, source_type, active, needs_proxy')
    .eq('id', vid)
    .single()

  if (error || !source) {
    return NextResponse.json({ error: 'Source not found' }, { status: 404 })
  }

  // ── 3. Guard checks ────────────────────────────────────────────────────────
  if (!source.active) {
    return NextResponse.json({ error: 'Source is inactive' }, { status: 404 })
  }

  if (!source.needs_proxy) {
    // Direct-play sources must not be proxied — prevents misuse of this route
    // as a general-purpose relay for unrestricted URLs.
    return NextResponse.json(
      { error: 'Source does not require proxying' },
      { status: 400 }
    )
  }

  if (source.source_type === 'iframe') {
    // Iframe sources are played directly by the browser; they must never transit
    // this proxy (the route would be meaningless and could expose embed pages).
    return NextResponse.json(
      { error: 'Iframe sources cannot be proxied' },
      { status: 422 }
    )
  }

  // ── 4. Build upstream request headers ─────────────────────────────────────
  // The database schema (migration 005) stores no separate proxy_headers column;
  // ingestion marks rows with needs_proxy=true when the provider requires
  // Referer/UA enforcement but does not persist the exact values.
  //
  // We therefore forward a sane default set that covers the two main providers:
  //   • Referer: the origin of the upstream URL (e.g. "https://sibnet.ru")
  //     — most CDN/embed hosts only validate the Origin/Host, not a full path.
  //   • User-Agent: a common Chrome/Windows UA string accepted by Sibnet,
  //     Vidmoly, and similar embed providers.
  let upstreamOrigin: string
  try {
    upstreamOrigin = new URL(source.url).origin
  } catch {
    return NextResponse.json({ error: 'Invalid source URL' }, { status: 502 })
  }

  const upstreamHeaders: HeadersInit = {
    Referer: upstreamOrigin,
    // Chrome 124 on Windows — accepted by Sibnet, Vidmoly, and SendVid.
    'User-Agent':
      'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36',
  }

  // ── 5. Fetch upstream with a 15-second timeout ─────────────────────────────
  const controller = new AbortController()
  const timeoutId = setTimeout(() => controller.abort(), 15_000)

  let upstream: Response
  try {
    upstream = await fetch(source.url, {
      headers: upstreamHeaders,
      signal: controller.signal,
      // Prevent Node from following redirects into a different origin silently;
      // 'follow' is fine here because providers routinely redirect to CDN shards.
      redirect: 'follow',
    })
  } catch (err: unknown) {
    clearTimeout(timeoutId)
    // Network error or AbortError (timeout)
    const isTimeout =
      err instanceof Error && err.name === 'AbortError'
    return NextResponse.json(
      { error: isTimeout ? 'Upstream timeout' : 'Upstream unreachable' },
      { status: 502 }
    )
  }
  clearTimeout(timeoutId)

  // ── 6. Relay upstream error statuses unchanged ─────────────────────────────
  // The YORU Player's useFallback hook advances to the next active source
  // whenever this route returns a non-2xx status.
  if (!upstream.ok) {
    return NextResponse.json(
      { error: 'Upstream returned an error' },
      { status: upstream.status >= 400 ? upstream.status : 502 }
    )
  }

  // ── 7. Relay headers, stripping hop-by-hop entries ────────────────────────
  const relayHeaders = new Headers()
  upstream.headers.forEach((value, key) => {
    if (!HOP_BY_HOP.has(key.toLowerCase())) {
      relayHeaders.set(key, value)
    }
  })

  // ── 8. Stream body through without full buffering ─────────────────────────
  // Passing upstream.body directly as the response body streams bytes to the
  // client as they arrive — no intermediate Buffer allocation.
  return new NextResponse(upstream.body, {
    status: upstream.status,
    headers: relayHeaders,
  })
}
