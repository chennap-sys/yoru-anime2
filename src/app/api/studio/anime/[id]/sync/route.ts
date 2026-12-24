// ============================================================
// YORU — Studio: per-anime VF/VOSTFR source sync
// POST /api/studio/anime/[id]/sync
// Requirements: 19.10, 19.11, 19.13
// ============================================================

import { NextRequest, NextResponse } from 'next/server'
import { requireAdmin } from '@/lib/studio/auth-guard'
import { isVfSourcesEnabled } from '@/lib/vfsources/config'
import { syncAnimeVfSources } from '@/lib/vfsources/sync'

interface RouteContext {
  params: { id: string }
}

export async function POST(
  _request: NextRequest,
  { params }: RouteContext
): Promise<NextResponse> {
  // ── Auth gate (Req 19.13) ─────────────────────────────────────────────────
  const guard = await requireAdmin()
  if (!guard.authorized) return guard.response

  // ── Feature-flag gate (Req 19.2) ─────────────────────────────────────────
  if (!isVfSourcesEnabled()) {
    return NextResponse.json({ error: 'vf_sources_disabled' }, { status: 503 })
  }

  // ── Validate route param ──────────────────────────────────────────────────
  const animeId = Number(params.id)
  if (!Number.isInteger(animeId) || animeId <= 0) {
    return NextResponse.json({ error: 'Invalid anime id' }, { status: 400 })
  }

  // ── Run sync pipeline (Req 19.10, 19.11) ─────────────────────────────────
  // SyncOptions does not yet expose adminId (the pipeline uses 'system' as the
  // audit sentinel for Studio-triggered runs — see sync.ts step 7 comment).
  const result = await syncAnimeVfSources(animeId)

  // ── Map discriminated union to HTTP responses ─────────────────────────────
  switch (result.outcome) {
    case 'feature_disabled':
      return NextResponse.json({ error: 'vf_sources_disabled' }, { status: 503 })

    case 'error':
      switch (result.reason) {
        case 'no_tenrai_id':
          return NextResponse.json({ error: 'no_tenrai_id' }, { status: 404 })
        case 'anime_not_found':
          return NextResponse.json({ error: 'anime_not_found' }, { status: 404 })
        case 'db_load_failed':
          return NextResponse.json(
            { error: 'db_load_failed', message: result.error.message },
            { status: 500 }
          )
      }
      break

    case 'ok':
    case 'no_sources':
    case 'partial_error':
      return NextResponse.json(
        {
          outcome: result.outcome,
          animeId: result.animeId,
          seasonsProcessed: result.seasonsProcessed,
          sourcesIngested: result.sourcesIngested,
          errors: result.errors,
        },
        { status: 200 }
      )
  }

  // Exhaustive fallback (should be unreachable)
  return NextResponse.json({ error: 'unexpected_state' }, { status: 500 })
}
