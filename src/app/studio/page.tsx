// ============================================================
// YORU — Studio dashboard (admin only)
// Requirements: 10.3
// ============================================================

import { redirect } from 'next/navigation'
import Link from 'next/link'
import { createServerClient } from '@/lib/supabase/server'

async function requireAdminUser(): Promise<void> {
  const supabase = createServerClient()

  const { data: { user } } = await supabase.auth.getUser()
  if (!user) redirect('/login?redirect=/studio')

  const { data: profile } = await supabase
    .from('profiles')
    .select('role')
    .eq('id', user.id)
    .single()

  if (!profile || (profile as { role?: string }).role !== 'admin') {
    redirect('/')
  }
}

async function countRows(table: 'anime' | 'episodes' | 'profiles'): Promise<number> {
  const supabase = createServerClient()
  const { count } = await supabase
    .from(table)
    .select('id', { count: 'exact', head: true })
  return count ?? 0
}

export default async function StudioDashboardPage() {
  await requireAdminUser()

  const [animeCount, episodeCount, userCount] = await Promise.all([
    countRows('anime'),
    countRows('episodes'),
    countRows('profiles'),
  ])

  const cards: { title: string; value: number; href: string }[] = [
    { title: 'Animes', value: animeCount, href: '/studio/anime' },
    { title: 'Épisodes', value: episodeCount, href: '/studio/anime' },
    { title: 'Utilisateurs', value: userCount, href: '/studio/users' },
  ]

  return (
    <main className="min-h-screen bg-yoru-bg py-10">
      <div className="mx-auto max-w-5xl px-4 space-y-8">
        <header className="space-y-2">
          <p className="text-sm uppercase tracking-widest text-yoru-violet-light">YORU Studio</p>
          <h1 className="text-3xl font-bold text-white">Tableau de bord</h1>
        </header>

        <section className="grid grid-cols-1 sm:grid-cols-3 gap-6">
          {cards.map(card => (
            <Link
              key={card.title}
              href={card.href}
              className="block rounded-2xl bg-yoru-surface border border-white/10 p-6 space-y-2 transition hover:border-yoru-pink"
            >
              <p className="text-sm text-white/50">{card.title}</p>
              <p className="text-4xl font-black text-white">{card.value}</p>
              <p className="text-xs text-yoru-pink">Gérer →</p>
            </Link>
          ))}
        </section>
      </div>
    </main>
  )
}
