// ============================================================
// YORU — Studio: user list (admin only, read-only view)
// Requirements: 14.1, 14.5
// ============================================================

import { redirect } from 'next/navigation'
import { createServerClient } from '@/lib/supabase/server'

interface ProfileRow {
  username: string | null
  role: string | null
  is_active: boolean | null
  created_at: string
}

function formatDate(iso: string): string {
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) return iso
  return date.toLocaleDateString('fr-FR', { day: '2-digit', month: '2-digit', year: 'numeric' })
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

  const supabase = createServerClient()
  const { data, error } = await supabase
    .from('profiles')
    .select('username, role, is_active, created_at')
    .order('created_at', { ascending: false })
    .limit(100)

  const rows: ProfileRow[] = error ? [] : ((data ?? []) as ProfileRow[])

  return (
    <main className="min-h-screen bg-yoru-bg py-10">
      <div className="mx-auto max-w-5xl px-4 space-y-8">
        <header className="space-y-2">
          <p className="text-sm uppercase tracking-widest text-yoru-violet-light">YORU Studio</p>
          <h1 className="text-3xl font-bold text-white">Utilisateurs</h1>
        </header>

        {error ? (
          <p role="alert" className="rounded-lg border border-red-500/30 bg-red-500/10 px-4 py-3 text-sm text-red-400">
            Impossible de charger la liste des utilisateurs : {error.message}
          </p>
        ) : (
          <section className="overflow-x-auto rounded-2xl border border-white/10 bg-yoru-surface">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-white/10 text-white/50">
                <tr>
                  <th scope="col" className="px-4 py-3 font-medium">Pseudo</th>
                  <th scope="col" className="px-4 py-3 font-medium">Rôle</th>
                  <th scope="col" className="px-4 py-3 font-medium">Actif</th>
                  <th scope="col" className="px-4 py-3 font-medium">Inscrit le</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/5">
                {rows.map((row, index) => (
                  <tr key={index} className="text-white">
                    <td className="px-4 py-3 font-medium">{row.username ?? '—'}</td>
                    <td className="px-4 py-3">
                      <span className={row.role === 'admin' ? 'text-yoru-violet-light' : 'text-white/70'}>
                        {row.role === 'admin' ? 'ADMIN' : row.role === 'user' ? 'UTILISATEUR' : row.role ?? '—'}
                      </span>
                    </td>
                    <td className="px-4 py-3">
                      <span className={row.is_active ? 'text-green-400' : 'text-red-400'}>
                        {row.is_active ? 'Oui' : 'Non'}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-white/70">{formatDate(row.created_at)}</td>
                  </tr>
                ))}
                {rows.length === 0 && (
                  <tr>
                    <td colSpan={4} className="px-4 py-8 text-center text-white/50">
                      Aucun utilisateur enregistré.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </section>
        )}
      </div>
    </main>
  )
}
