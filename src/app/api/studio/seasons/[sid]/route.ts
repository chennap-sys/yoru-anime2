import { NextRequest, NextResponse } from 'next/server'
import { createServerClient } from '@/lib/supabase/server'
import { requireAdmin } from '@/lib/studio/auth-guard'
import { writeAuditLog } from '@/lib/studio/audit'
import { SeasonUpdateSchema, parseBody } from '@/lib/studio/validation'

export async function PATCH(request: NextRequest, { params }: { params: { sid: string } }) {
  const guard = await requireAdmin()
  if (!guard.authorized) return guard.response
  const body = await request.json()
  const parsed = parseBody(SeasonUpdateSchema, body)
  if (!parsed.success) return NextResponse.json({ errors: parsed.errors }, { status: 422 })
  const supabase = createServerClient()
  const { error } = await supabase.from('seasons').update(parsed.data).eq('id', Number(params.sid))
  if (error) return NextResponse.json({ error: error.message }, { status: 500 })
  await writeAuditLog({ adminId: guard.userId, tableName: 'seasons', action: 'update', rowId: params.sid, payload: parsed.data as Record<string, unknown> })
  return NextResponse.json({ success: true })
}

export async function DELETE(_req: NextRequest, { params }: { params: { sid: string } }) {
  const guard = await requireAdmin()
  if (!guard.authorized) return guard.response
  const supabase = createServerClient()
  const { error } = await supabase.from('seasons').delete().eq('id', Number(params.sid))
  if (error) return NextResponse.json({ error: error.message }, { status: 500 })
  await writeAuditLog({ adminId: guard.userId, tableName: 'seasons', action: 'delete', rowId: params.sid })
  return NextResponse.json({ success: true })
}
