import { NextRequest, NextResponse } from 'next/server'
import { createServerClient } from '@/lib/supabase/server'
import { requireAdmin } from '@/lib/studio/auth-guard'
import { writeAuditLog } from '@/lib/studio/audit'
import { VideoSourceCreateSchema, parseBody } from '@/lib/studio/validation'

export async function POST(request: NextRequest) {
  const guard = await requireAdmin()
  if (!guard.authorized) return guard.response
  const body = await request.json()
  const parsed = parseBody(VideoSourceCreateSchema, body)
  if (!parsed.success) return NextResponse.json({ errors: parsed.errors }, { status: 422 })
  const supabase = createServerClient()
  const { count } = await supabase.from('video_sources').select('id', { count: 'exact', head: true }).eq('episode_id', parsed.data.episode_id)
  if ((count ?? 0) >= 4) return NextResponse.json({ error: 'Maximum 4 video sources per episode' }, { status: 422 })
  const { data, error } = await supabase.from('video_sources').insert(parsed.data).select('id').single()
  if (error) return NextResponse.json({ error: error.message }, { status: 500 })
  await writeAuditLog({ adminId: guard.userId, tableName: 'video_sources', action: 'create', rowId: String(data.id), payload: parsed.data as Record<string, unknown> })
  return NextResponse.json({ id: data.id }, { status: 201 })
}
