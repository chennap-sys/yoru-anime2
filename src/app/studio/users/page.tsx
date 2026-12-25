// ============================================================
// YORU — Studio: user management (admin only)
// Requirements: 14.1, 14.5
// ============================================================

import { redirect } from 'next/navigation'
import { createServerClient } from '@/lib/supabase/server'
import { createServiceRoleClient } from '@/lib/supabase/admin'
import UserManagementPanel from './UserManagementPanel'

export interface UserRow {
  id: string
  username: string | null
  account_status: string
  role: string | null
  is_active: boolean | null
  created_at: string
}

const STATUS_ORDER: Record<string, number> = {
  pending: 1,
  approved: 2,
  rejected: 3,
}

async function requireAdminUser(): Promise<void> {
  const supabase = createServerClient()

  const { data: { user } } = await supabase.auth.getUser()
  if (!user) redirect('/login?redirect=/studio/users')

  const { data: profile } = await supabase
    .from('profiles')
    .select('role')
    .eq('id', user.id)
    .single()

  if (!profile || (profile as { role?: string }).role !== 'admin') {
    redirect('/')
  }
}

export default async function StudioUsersPage() {
  await requireAdminUser()

  const supabase = createServiceRoleClient()
  const { data, error } = await supabase
    .from('profiles')
    .select('id, username, account_status, role, is_active, created_at')

  const rows: UserRow[] = error
    ? []
    : ((data ?? []) as UserRow[]).sort((a, b) => {
        const statusDiff =
          (STATUS_ORDER[a.account_status] ?? 4) - (STATUS_ORDER[b.account_status] ?? 4)
        if (statusDiff !== 0) return statusDiff
        return new Date(b.created_at).getTime() - new Date(a.created_at).getTime()
      })

  return (
    <main className="min-h-screen bg-yoru-bg py-10">
      <div className="mx-auto max-w-6xl px-4 space-y-8">
        <header className="space-y-2">
          <p className="text-sm uppercase tracking-widest text-yoru-violet-light">YORU Studio</p>
          <h1 className="text-3xl font-bold text-white">Utilisateurs</h1>
        </header>

        {error ? (
          <p role="alert" className="rounded-lg border border-red-500/30 bg-red-500/10 px-4 py-3 text-sm text-red-400">
            Impossible de charger la liste des utilisateurs.
          </p>
        ) : (
          <UserManagementPanel initialUsers={rows} />
        )}
      </div>
    </main>
  )
}
