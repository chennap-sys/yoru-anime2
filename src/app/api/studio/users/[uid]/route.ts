import { NextRequest, NextResponse } from 'next/server'
import { createServerClient } from '@/lib/supabase/server'
import { requireAdmin } from '@/lib/studio/auth-guard'
import { writeAuditLog } from '@/lib/studio/audit'
import { UserUpdateSchema, parseBody } from '@/lib/studio/validation'

export async function GET(_req: NextRequest, { params }: { params: { uid: string } }) {
  const guard = await requireAdmin()
  if (!guard.authorized) return guard.response
  const supabase = createServerClient()
  const { data, error } = await supabase.from('profiles').select('id, username, role, is_active, created_at, avatar_url').eq('id', params.uid).single()
  if (error) return NextResponse.json({ error: error.message }, { status: 404 })
  return NextResponse.json({ profile: data })
}

export async function PATCH(request: NextRequest, { params }: { params: { uid: string } }) {
  const guard = await requireAdmin()
  if (!guard.authorized) return guard.response
  const body = await request.json()
  const parsed = parseBody(UserUpdateSchema, body)
  if (!parsed.success) return NextResponse.json({ errors: parsed.errors }, { status: 422 })
  const supabase = createServerClient()
  const { error } = await supabase.from('profiles').update({ ...parsed.data, updated_at: new Date().toISOString() }).eq('id', params.uid)
  if (error) return NextResponse.json({ error: error.message }, { status: 500 })
  await writeAuditLog({ adminId: guard.userId, tableName: 'profiles', action: 'update', rowId: params.uid, payload: parsed.data as Record<string, unknown> })
  return NextResponse.json({ success: true })
}
