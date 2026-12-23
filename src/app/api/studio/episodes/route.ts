// Requirements: 12.3, 12.4, 12.5
import { NextRequest, NextResponse } from 'next/server'
import { createServerClient } from '@/lib/supabase/server'
import { requireAdmin } from '@/lib/studio/auth-guard'
import { writeAuditLog } from '@/lib/studio/audit'
import { EpisodeCreateSchema, parseBody } from '@/lib/studio/validation'

export async function GET(request: NextRequest) {
  const guard = await requireAdmin()
  if (!guard.authorized) return guard.response

  const seasonId = Number(request.nextUrl.searchParams.get('season_id'))
  if (!Number.isFinite(seasonId)) {
    return NextResponse.json({ error: 'season_id required' }, { status: 400 })
  }

  const supabase = createServerClient()
  const { data, error } = await supabase
    .from('episodes')
    .select('id, episode_number, title, air_date, duration_sec, thumbnail_url')
    .eq('season_id', seasonId)
    .order('episode_number', { ascending: true })

  if (error) return NextResponse.json({ error: error.message }, { status: 500 })
  return NextResponse.json({ items: data ?? [] })
}

export async function POST(request: NextRequest) {
  const guard = await requireAdmin()
  if (!guard.authorized) return guard.response

  const body = await request.json()
  const parsed = parseBody(EpisodeCreateSchema, body)
  if (!parsed.success) return NextResponse.json({ errors: parsed.errors }, { status: 422 })

  // Validate unique episode_number within season
  const supabase = createServerClient()
  const { data: existing } = await supabase
    .from('episodes')
    .select('id')
    .eq('season_id', parsed.data.season_id)
    .eq('episode_number', parsed.data.episode_number)
    .maybeSingle()

  if (existing) {
    return NextResponse.json({ error: 'Episode number already exists in this season', field: 'episode_number' }, { status: 409 })
  }

  const { data, error } = await supabase.from('episodes').insert(parsed.data).select('id').single()
  if (error) return NextResponse.json({ error: error.message }, { status: 500 })

  await writeAuditLog({ adminId: guard.userId, tableName: 'episodes', action: 'create', rowId: String(data.id), payload: parsed.data as Record<string, unknown> })
  return NextResponse.json({ id: data.id }, { status: 201 })
}
