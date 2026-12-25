import { NextRequest, NextResponse } from 'next/server'
import { requireAdmin } from '@/lib/studio/auth-guard'
import { createServiceRoleClient } from '@/lib/supabase/admin'

export async function POST(
  req: NextRequest,
  { params }: { params: { id: string } },
) {
  const guard = await requireAdmin()
  if (!guard.authorized) return guard.response

  const targetId = params.id
  const adminId = guard.userId

  if (targetId === adminId) {
    return NextResponse.json({ error: 'Cannot reject your own account' }, { status: 400 })
  }

  const supabase = createServiceRoleClient()

  const { error: updateError } = await supabase
    .from('profiles')
    .update({ account_status: 'rejected' })
    .eq('id', targetId)

  if (updateError) {
    return NextResponse.json({ error: updateError.message }, { status: 500 })
  }

  const { error: auditError } = await supabase.from('audit_logs').insert({
    admin_id: adminId,
    table_name: 'profiles',
    action: 'update',
    row_id: targetId,
    payload: { field: 'account_status', new: 'rejected' },
  })

  if (auditError) {
    console.error('[audit_logs] reject failed:', auditError.message)
  }

  return NextResponse.json({ success: true })
}
