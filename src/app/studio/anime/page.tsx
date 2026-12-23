// ============================================================
// YORU — Studio: anime management list (admin only)
// Requirements: 11.1, 11.2, 11.4
// ============================================================

import { redirect } from 'next/navigation'
import Link from 'next/link'
import { createServerClient } from '@/lib/supabase/server'

interface AnimeRow {
  id: number
  title_fr: string
  status: 'ongoing' | 'finished' | 'upcoming'
  release_year: number
}

const STATUS_LABEL: Record<string, string> = {
  ongoing: 'EN COURS',
  finished: 'TERMINÉ',
  upcoming: 'À VENIR',
}

async function requireAdminUser(): Promise<void> {
  const supabase = createServerClient()

  const { data: { user } } = await supabase.auth.getUser()
  if (!user) redirect('/login?redirect=/studio/anime')

  const { data: profile } = await supabase
    .from('profiles')
    .select('role')
    .eq('id', user.id)
    .single()

  if (!profile || (profile as { role?: string }).role !== 'admin') {
    redirect('/')
  }
}

export default async function StudioAnimePage() {
  await requireAdminUser()

  const supabase = createServerClient()
  const { data, error } = await supabase
    .from('anime')
    .select('id, title_fr, status, release_year')
    .order('id', { ascending: true })

  const rows: AnimeRow[] = error ? [] : ((data ?? []) as AnimeRow[])

  return (
    <main className="min-h-screen bg-yoru-bg py-10">
      <div className="mx-auto max-w-5xl px-4 space-y-8">
        <header className="flex flex-wrap items-center justify-between gap-4">
          <div className="space-y-2">
            <p className="text-sm uppercase tracking-widest text-yoru-violet-light">YORU Studio</p>
            <h1 className="text-3xl font-bold text-white">Gestion des animes</h1>
          </div>
          <Link
            href="/studio/anime/new"
            className="rounded-lg bg-yoru-pink px-4 py-2 font-semibold text-white transition hover:bg-yoru-pink-light"
          >
            + Ajouter
          </Link>
        </header>

        {error ? (
          <p role="alert" className="rounded-lg border border-red-500/30 bg-red-500/10 px-4 py-3 text-sm text-red-400">
            Impossible de charger la liste des animes : {error.message}
          </p>
        ) : (
          <section className="overflow-x-auto rounded-2xl border border-white/10 bg-yoru-surface">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-white/10 text-white/50">
                <tr>
                  <th scope="col" className="px-4 py-3 font-medium">Titre</th>
                  <th scope="col" className="px-4 py-3 font-medium">Statut</th>
                  <th scope="col" className="px-4 py-3 font-medium">Année</th>
                  <th scope="col" className="px-4 py-3 font-medium">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/5">
                {rows.map(row => (
                  <tr key={row.id} className="text-white">
                    <td className="px-4 py-3 font-medium">{row.title_fr}</td>
                    <td className="px-4 py-3 text-white/70">{STATUS_LABEL[row.status] ?? row.status}</td>
                    <td className="px-4 py-3 text-white/70">{row.release_year}</td>
                    <td className="px-4 py-3">
                      <div className="flex gap-3">
                        <Link
                          href={`/studio/anime/${row.id}/edit`}
                          className="text-yoru-pink hover:underline text-sm"
                        >
                          Modifier
                        </Link>
                        <Link
                          href={`/studio/anime/${row.id}/seasons`}
                          className="text-yoru-violet-light hover:underline text-sm"
                        >
                          Saisons
                        </Link>
                      </div>
                    </td>
                  </tr>
                ))}
                {rows.length === 0 && (
                  <tr>
                    <td colSpan={4} className="px-4 py-8 text-center text-white/50">
                      Aucun anime enregistré pour le moment.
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
