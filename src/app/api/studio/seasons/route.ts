// Requirements: 12.1, 12.2, 12.5
import { NextRequest, NextResponse } from 'next/server'
import { createServerClient } from '@/lib/supabase/server'
import { requireAdmin } from '@/lib/studio/auth-guard'
import { writeAuditLog } from '@/lib/studio/audit'
import { SeasonCreateSchema, parseBody } from '@/lib/studio/validation'

export async function GET(request: NextRequest) {
  const guard = await requireAdmin()
  if (!guard.authorized) return guard.response

  const animeId = Number(request.nextUrl.searchParams.get('anime_id'))
  if (!Number.isFinite(animeId)) {
    return NextResponse.json({ error: 'anime_id required' }, { status: 400 })
  }

  const supabase = createServerClient()
  const { data, error } = await supabase
    .from('seasons')
    .select('id, season_number, title, "order"')
    .eq('anime_id', animeId)
    .order('"order"', { ascending: true })

  if (error) return NextResponse.json({ error: error.message }, { status: 500 })
  return NextResponse.json({ items: data ?? [] })
}

export async function POST(request: NextRequest) {
  const guard = await requireAdmin()
  if (!guard.authorized) return guard.response

  const body = await request.json()
  const parsed = parseBody(SeasonCreateSchema, body)
  if (!parsed.success) return NextResponse.json({ errors: parsed.errors }, { status: 422 })

  const supabase = createServerClient()
  const { data, error } = await supabase
    .from('seasons')
    .insert(parsed.data)
    .select('id')
    .single()

  if (error) return NextResponse.json({ error: error.message }, { status: 500 })

  await writeAuditLog({ adminId: guard.userId, tableName: 'seasons', action: 'create', rowId: String(data.id), payload: parsed.data as Record<string, unknown> })
  return NextResponse.json({ id: data.id }, { status: 201 })
}
