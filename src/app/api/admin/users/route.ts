import { NextResponse } from 'next/server'
import { requireAdmin } from '@/lib/studio/auth-guard'
import { createServiceRoleClient } from '@/lib/supabase/admin'

const STATUS_ORDER: Record<string, number> = {
  pending: 1,
  approved: 2,
  rejected: 3,
}

export async function GET() {
  const guard = await requireAdmin()
  if (!guard.authorized) return guard.response

  const supabase = createServiceRoleClient()

  const { data, error } = await supabase
    .from('profiles')
    .select('id, username, account_status, role, is_active, created_at')

  if (error) return NextResponse.json({ error: error.message }, { status: 500 })

  // Sort: pending → approved → rejected, then by created_at DESC within each group
  const sorted = (data ?? []).sort((a, b) => {
    const statusDiff =
      (STATUS_ORDER[a.account_status] ?? 4) - (STATUS_ORDER[b.account_status] ?? 4)
    if (statusDiff !== 0) return statusDiff
    return new Date(b.created_at).getTime() - new Date(a.created_at).getTime()
  })

  return NextResponse.json(sorted)
}
