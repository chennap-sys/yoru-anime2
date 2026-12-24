// ============================================================
// YORU — Studio: provider_mappings list / delete
// GET  /api/studio/anime/[id]/mappings
// DELETE /api/studio/anime/[id]/mappings
// Requirements: 19.10, 19.11, 19.13
// ============================================================

import { NextRequest, NextResponse } from 'next/server'
import { createServerClient } from '@/lib/supabase/server'
import { requireAdmin } from '@/lib/studio/auth-guard'
import { writeAuditLog } from '@/lib/studio/audit'

interface RouteContext {
  params: { id: string }
}

// ── GET — list all provider_mappings rows for the anime ───────────────────────

export async function GET(
  _request: NextRequest,
  { params }: RouteContext
): Promise<NextResponse> {
  const guard = await requireAdmin()
  if (!guard.authorized) return guard.response

  const animeId = Number(params.id)
  if (!Number.isInteger(animeId) || animeId <= 0) {
    return NextResponse.json({ error: 'Invalid anime id' }, { status: 400 })
  }

  const supabase = createServerClient()
  const { data, error } = await supabase
    .from('provider_mappings')
    .select('*')
    .eq('anime_id', animeId)

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 })
  }

  return NextResponse.json(data ?? [])
}

// ── DELETE — remove a single provider_mappings row ───────────────────────────

export async function DELETE(
  request: NextRequest,
  { params }: RouteContext
): Promise<NextResponse> {
  const guard = await requireAdmin()
  if (!guard.authorized) return guard.response

  const animeId = Number(params.id)
  if (!Number.isInteger(animeId) || animeId <= 0) {
    return NextResponse.json({ error: 'Invalid anime id' }, { status: 400 })
  }

  let body: unknown
  try {
    body = await request.json()
  } catch {
    return NextResponse.json({ error: 'Invalid JSON body' }, { status: 400 })
  }

  const { mappingId } = body as { mappingId?: unknown }
  if (typeof mappingId !== 'number' || !Number.isInteger(mappingId) || mappingId <= 0) {
    return NextResponse.json({ error: 'mappingId must be a positive integer' }, { status: 400 })
  }

  const supabase = createServerClient()

  // Verify the row exists and belongs to this anime before deleting.
  const { data: existing, error: fetchError } = await supabase
    .from('provider_mappings')
    .select('id')
    .eq('id', mappingId)
    .eq('anime_id', animeId)
    .maybeSingle()

  if (fetchError) {
    return NextResponse.json({ error: fetchError.message }, { status: 500 })
  }
  if (!existing) {
    return NextResponse.json({ error: 'Mapping not found' }, { status: 404 })
  }

  const { error: deleteError } = await supabase
    .from('provider_mappings')
    .delete()
    .eq('id', mappingId)

  if (deleteError) {
    return NextResponse.json({ error: deleteError.message }, { status: 500 })
  }

  await writeAuditLog({
    adminId: guard.userId,
    tableName: 'provider_mappings',
    action: 'delete',
    rowId: String(mappingId),
    payload: { animeId, mappingId },
  })

  return NextResponse.json({ success: true })
}
