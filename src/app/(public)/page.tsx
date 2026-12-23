// ============================================================
// YORU — Home page (ISR)
// Requirements: 15.2, 15.3, 15.4, 15.10
// ============================================================

import { Suspense } from 'react'
import Link from 'next/link'
import { getTopAnime, getCurrentSeasonAnime } from '@/lib/tenrai/catalogue'
import { CatalogueGrid } from '@/components/catalogue/CatalogueGrid'
import { Spinner } from '@/components/ui/Spinner'
import { ErrorMessage } from '@/components/ui/ErrorMessage'
import type { TenraiAnime } from '@/lib/tenrai/types'

export const revalidate = 300

async function TopAnimeSection() {
  const { data, error } = await getTopAnime(12)
  if (error) return <ErrorMessage message="Impossible de charger le top animes pour le moment." />
  const animes: TenraiAnime[] = data
  return <CatalogueGrid animes={animes} />
}

async function SeasonSection() {
  const { data, error } = await getCurrentSeasonAnime()
  if (error) return <ErrorMessage message="Impossible de charger les animes de la saison." />
  const animes: TenraiAnime[] = data
  return <CatalogueGrid animes={animes} />
}

export default function HomePage() {
  return (
    <main className="min-h-screen bg-yoru-bg">
      {/* Hero */}
      <section className="relative overflow-hidden bg-yoru-bg">
        <div className="pointer-events-none absolute inset-0 bg-gradient-to-br from-yoru-violet/30 via-transparent to-yoru-pink/30" aria-hidden />
        <div className="relative mx-auto max-w-7xl px-4 py-24 text-center space-y-6">
          <h1 className="text-6xl sm:text-8xl font-black tracking-tight text-white">
            夜 <span className="bg-gradient-to-r from-yoru-pink to-yoru-violet-light bg-clip-text text-transparent">YORU</span>
          </h1>
          <p className="mx-auto max-w-xl text-white/60">
            Votre portail de streaming d&apos;animes. Explorez le catalogue, suivez vos visionnages et reprenez où vous vous étiez arrêté.
          </p>
          <div className="flex items-center justify-center gap-4">
            <Link
              href="/catalogue"
              className="rounded-full bg-yoru-pink hover:bg-yoru-pink-light px-6 py-3 font-semibold text-white transition"
            >
              Explorer le catalogue
            </Link>
            <Link
              href="/calendrier"
              className="rounded-full border border-white/20 bg-white/10 hover:bg-white/20 px-6 py-3 font-semibold text-white transition"
            >
              📅 Calendrier
            </Link>
            <Link
              href="/login"
              className="rounded-full border border-white/20 bg-white/10 hover:bg-white/20 px-6 py-3 font-semibold text-white transition"
            >
              Se connecter
            </Link>
          </div>
        </div>
      </section>

      {/* Top Animes */}
      <section className="mx-auto max-w-7xl px-4 py-12 space-y-6">
        <div className="flex items-end justify-between">
          <h2 className="text-2xl font-bold text-white">Top Animes</h2>
          <Link href="/catalogue" className="text-sm text-yoru-pink hover:underline">
            Voir tout
          </Link>
        </div>
        <Suspense fallback={<div className="flex justify-center py-16"><Spinner size="lg" /></div>}>
          <TopAnimeSection />
        </Suspense>
      </section>

      {/* Animes de la saison */}
      <section className="mx-auto max-w-7xl px-4 pb-16 py-12 space-y-6">
        <h2 className="text-2xl font-bold text-white">Animes de la saison</h2>
        <Suspense fallback={<div className="flex justify-center py-16"><Spinner size="lg" /></div>}>
          <SeasonSection />
        </Suspense>
      </section>
    </main>
  )
}
