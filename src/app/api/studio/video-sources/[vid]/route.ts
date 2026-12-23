import { NextRequest, NextResponse } from 'next/server'
import { createServerClient } from '@/lib/supabase/server'
import { requireAdmin } from '@/lib/studio/auth-guard'
import { writeAuditLog } from '@/lib/studio/audit'
import { VideoSourceUpdateSchema, parseBody } from '@/lib/studio/validation'

export async function PATCH(request: NextRequest, { params }: { params: { vid: string } }) {
  const guard = await requireAdmin()
  if (!guard.authorized) return guard.response
  const body = await request.json()
  const parsed = parseBody(VideoSourceUpdateSchema, body)
  if (!parsed.success) return NextResponse.json({ errors: parsed.errors }, { status: 422 })
  const supabase = createServerClient()
  const { error } = await supabase.from('video_sources').update({ ...parsed.data, updated_at: new Date().toISOString() }).eq('id', Number(params.vid))
  if (error) return NextResponse.json({ error: error.message }, { status: 500 })
  if (parsed.data.url !== undefined) await writeAuditLog({ adminId: guard.userId, tableName: 'video_sources', action: 'update', rowId: params.vid, payload: parsed.data as Record<string, unknown> })
  return NextResponse.json({ success: true })
}

export async function DELETE(_req: NextRequest, { params }: { params: { vid: string } }) {
  const guard = await requireAdmin()
  if (!guard.authorized) return guard.response
  const supabase = createServerClient()
  const { error } = await supabase.from('video_sources').update({ active: false, updated_at: new Date().toISOString() }).eq('id', Number(params.vid))
  if (error) return NextResponse.json({ error: error.message }, { status: 500 })
  await writeAuditLog({ adminId: guard.userId, tableName: 'video_sources', action: 'delete', rowId: params.vid })
  return NextResponse.json({ success: true })
}
