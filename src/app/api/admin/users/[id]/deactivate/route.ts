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

  if (targetId === adminId) {
    return NextResponse.json({ error: 'Cannot deactivate your own account' }, { status: 400 })
  }

  const supabase = createServiceRoleClient()

  const { error: updateError } = await supabase
    .from('profiles')
    .update({ is_active: false })
    .eq('id', targetId)

  if (updateError) {
    return NextResponse.json({ error: updateError.message }, { status: 500 })
  }

  const { error: auditError } = await supabase.from('audit_logs').insert({
    admin_id: adminId,
    table_name: 'profiles',
    action: 'update',
    row_id: targetId,
    payload: { field: 'is_active', new: false },
  })

  if (auditError) {
    console.error('[audit_logs] deactivate failed:', auditError.message)
  }

  return NextResponse.json({ success: true })
}
