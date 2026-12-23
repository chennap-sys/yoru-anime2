// Requirements: 11.1, 11.2, 11.3, 11.5, 11.6
import { NextRequest, NextResponse } from 'next/server'
import { createServerClient } from '@/lib/supabase/server'
import { requireAdmin } from '@/lib/studio/auth-guard'
import { writeAuditLog } from '@/lib/studio/audit'
import { AnimeCreateSchema, parseBody } from '@/lib/studio/validation'

export async function GET() {
  const guard = await requireAdmin()
  if (!guard.authorized) return guard.response

  const supabase = createServerClient()
  const { data, error } = await supabase
    .from('anime')
    .select('*')
    .order('created_at', { ascending: false })

  if (error) return NextResponse.json({ error: error.message }, { status: 500 })
  return NextResponse.json({ items: data })
}

export async function POST(request: NextRequest) {
  const guard = await requireAdmin()
  if (!guard.authorized) return guard.response

  const body = await request.json()
  const parsed = parseBody(AnimeCreateSchema, body)
  if (!parsed.success) return NextResponse.json({ errors: parsed.errors }, { status: 422 })

  const supabase = createServerClient()
  const { data, error } = await supabase
    .from('anime')
    .insert({ ...parsed.data, created_by: guard.userId })
    .select('id')
    .single()

  if (error) return NextResponse.json({ error: error.message }, { status: 500 })

  await writeAuditLog({
    adminId: guard.userId,
    tableName: 'anime',
    action: 'create',
    rowId: String(data.id),
    payload: parsed.data as Record<string, unknown>,
  })

  return NextResponse.json({ id: data.id }, { status: 201 })
}
