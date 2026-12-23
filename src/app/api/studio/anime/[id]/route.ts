// Requirements: 11.3, 11.4, 11.5, 11.6
import { NextRequest, NextResponse } from 'next/server'
import { createServerClient } from '@/lib/supabase/server'
import { requireAdmin } from '@/lib/studio/auth-guard'
import { writeAuditLog } from '@/lib/studio/audit'
import { AnimeUpdateSchema, parseBody } from '@/lib/studio/validation'

export async function PATCH(
  request: NextRequest,
  { params }: { params: { id: string } }
) {
  const guard = await requireAdmin()
  if (!guard.authorized) return guard.response

  const body = await request.json()
  const parsed = parseBody(AnimeUpdateSchema, body)
  if (!parsed.success) return NextResponse.json({ errors: parsed.errors }, { status: 422 })

  const supabase = createServerClient()
  const { error } = await supabase
    .from('anime')
    .update({ ...parsed.data, updated_at: new Date().toISOString() })
    .eq('id', Number(params.id))

  if (error) return NextResponse.json({ error: error.message }, { status: 500 })

  await writeAuditLog({
    adminId: guard.userId,
    tableName: 'anime',
    action: 'update',
    rowId: params.id,
    payload: parsed.data as Record<string, unknown>,
  })

  return NextResponse.json({ success: true })
}

export async function DELETE(
  _request: NextRequest,
  { params }: { params: { id: string } }
) {
  const guard = await requireAdmin()
  if (!guard.authorized) return guard.response

  const supabase = createServerClient()
  const { error } = await supabase
    .from('anime')
    .delete()
    .eq('id', Number(params.id))

  if (error) return NextResponse.json({ error: error.message }, { status: 500 })

  await writeAuditLog({
    adminId: guard.userId,
    tableName: 'anime',
    action: 'delete',
    rowId: params.id,
  })

  return NextResponse.json({ success: true })
}
