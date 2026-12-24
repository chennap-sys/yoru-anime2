// ============================================================
// YORU — Source Proxy  /api/stream/[vid]
// Optional fallback route exercised ONLY for mp4/hls video_sources
// rows with needs_proxy = true.  Iframe sources never request it.
// Requirements: 19.7, 19.8
// ============================================================

import { NextRequest, NextResponse } from 'next/server'
import { createServerClient } from '@/lib/supabase/server'
import {
  buildProxyResponse,
  buildUpstreamHeaders,
  fetchUpstream,
} from '@/lib/vfsources/proxy'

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
  // Referer/UA enforcement but does not persist the exact values. We therefore
  // forward the default set: upstream-origin Referer + Chrome User-Agent.
  let upstreamHeaders: HeadersInit
  try {
    upstreamHeaders = buildUpstreamHeaders(source.url)
  } catch {
    return NextResponse.json({ error: 'Invalid source URL' }, { status: 502 })
  }

  // ── 5. Fetch upstream with a 15-second timeout ─────────────────────────────
  const upstream = await fetchUpstream(source.url, upstreamHeaders)
  if (!upstream.ok) {
    // Network error or AbortError (timeout)
    return NextResponse.json(
      { error: upstream.timedOut ? 'Upstream timeout' : 'Upstream unreachable' },
      { status: 502 }
    )
  }

  // ── 6. Relay the upstream response unchanged ───────────────────────────────
  // Status, content-type, content-length, and body bytes pass through
  // byte-for-byte (Req 19.8). Non-2xx upstream statuses are relayed as-is:
  // the YORU Player's useFallback hook advances to the next active source
  // whenever this route answers with a non-2xx status.
  return buildProxyResponse(upstream.response)
}
