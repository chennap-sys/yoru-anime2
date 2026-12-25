import { NextRequest, NextResponse } from 'next/server'
import { requireAdmin } from '@/lib/studio/auth-guard'
import { createServiceRoleClient } from '@/lib/supabase/admin'

export async function POST(
  _req: NextRequest,
  { params }: { params: { id: string } },
) {
  const guard = await requireAdmin()
  if (!guard.authorized) return guard.response

  const targetId = params.id
  const adminId = guard.userId

  const supabase = createServiceRoleClient()

  const { error: updateError } = await supabase
    .from('profiles')
    .update({ account_status: 'approved' })
    .eq('id', targetId)

  if (updateError) {
    return NextResponse.json({ error: updateError.message }, { status: 500 })
  }

  const { error: auditError } = await supabase.from('audit_logs').insert({
    admin_id: adminId,
    table_name: 'profiles',
    action: 'update',
    row_id: targetId,
    payload: { field: 'account_status', new: 'approved' },
  })

  if (auditError) {
    console.error('[audit_logs] approve failed:', auditError.message)
  }

  return NextResponse.json({ success: true })
}
