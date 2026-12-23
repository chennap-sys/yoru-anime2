import { NextRequest, NextResponse } from 'next/server'
import { createServerClient } from '@/lib/supabase/server'
import { requireAdmin } from '@/lib/studio/auth-guard'

export async function GET(request: NextRequest) {
  const guard = await requireAdmin()
  if (!guard.authorized) return guard.response
  const page = Number(request.nextUrl.searchParams.get('page') ?? '1')
  const limit = 50
  const from = (page - 1) * limit
  const supabase = createServerClient()
  const { data, error, count } = await supabase.from('profiles').select('id, username, role, is_active, created_at', { count: 'exact' }).order('created_at', { ascending: false }).range(from, from + limit - 1)
  if (error) return NextResponse.json({ error: error.message }, { status: 500 })
  return NextResponse.json({ items: data, total: count ?? 0, page, pageSize: limit, totalPages: Math.ceil((count ?? 0) / limit) })
}
