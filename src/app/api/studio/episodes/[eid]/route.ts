import { NextRequest, NextResponse } from 'next/server'
import { createServerClient } from '@/lib/supabase/server'
import { requireAdmin } from '@/lib/studio/auth-guard'
import { writeAuditLog } from '@/lib/studio/audit'
import { EpisodeUpdateSchema, parseBody } from '@/lib/studio/validation'

export async function PATCH(request: NextRequest, { params }: { params: { eid: string } }) {
  const guard = await requireAdmin()
  if (!guard.authorized) return guard.response
  const body = await request.json()
  const parsed = parseBody(EpisodeUpdateSchema, body)
  if (!parsed.success) return NextResponse.json({ errors: parsed.errors }, { status: 422 })
  if (parsed.data.episode_number !== undefined && parsed.data.season_id !== undefined) {
    const supabase = createServerClient()
    const { data: existing } = await supabase.from('episodes').select('id').eq('season_id', parsed.data.season_id).eq('episode_number', parsed.data.episode_number).neq('id', Number(params.eid)).maybeSingle()
    if (existing) return NextResponse.json({ error: 'Episode number already exists in this season', field: 'episode_number' }, { status: 409 })
  }
  const supabase = createServerClient()
  const { error } = await supabase.from('episodes').update(parsed.data).eq('id', Number(params.eid))
  if (error) return NextResponse.json({ error: error.message }, { status: 500 })
  await writeAuditLog({ adminId: guard.userId, tableName: 'episodes', action: 'update', rowId: params.eid, payload: parsed.data as Record<string, unknown> })
  return NextResponse.json({ success: true })
}

export async function DELETE(_req: NextRequest, { params }: { params: { eid: string } }) {
  const guard = await requireAdmin()
  if (!guard.authorized) return guard.response
  const supabase = createServerClient()
  const { error } = await supabase.from('episodes').delete().eq('id', Number(params.eid))
  if (error) return NextResponse.json({ error: error.message }, { status: 500 })
  await writeAuditLog({ adminId: guard.userId, tableName: 'episodes', action: 'delete', rowId: params.eid })
  return NextResponse.json({ success: true })
}
