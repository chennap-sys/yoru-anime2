// ============================================================
// YORU — Watch page (Tenrai-only, no Supabase episodes)
// URL: /anime/[id]/episode/[ep]
//   [id] = MAL ID (Tenrai)
//   [ep] = episode number (1, 2, 3...)
//
// Player à gauche, sidebar épisodes à droite.
// Sources : MegaPlay via NEXT_PUBLIC_VIDEO_PROVIDER_PATTERN.
// ============================================================

import { notFound } from 'next/navigation'
import Link from 'next/link'
import { getAnimeById, getSeasonEpisodes } from '@/lib/tenrai/catalogue'
import { generateAllEmbedUrls } from '@/lib/player/embed-url'
import WatchPlayer from '@/components/player/WatchPlayer'
import TenraiEpisodeSidebar from '@/components/player/TenraiEpisodeSidebar'
import type { VideoSource } from '@/lib/tenrai/types'

export default async function WatchPage({
  params,
}: {
  params: { id: string; ep: string }
}) {
  const malId = Number(params.id)
  const epNum = Number(params.ep)

  if (!Number.isFinite(malId) || !Number.isFinite(epNum) || epNum < 1) {
    notFound()
  }

  // Données anime + épisodes depuis Tenrai en parallèle
  const [animeResult, episodesResult] = await Promise.all([
    getAnimeById(malId),
    getSeasonEpisodes(malId, 1),
  ])

  if (animeResult.error || !animeResult.data) notFound()

  const anime = animeResult.data
  const episodePage = episodesResult.data

  // Trouver les métadonnées de l'épisode courant
  const currentEp = episodePage?.items.find(e => e.mal_id === epNum)
    ?? episodePage?.items[epNum - 1]
    ?? null

  // Générer les URLs embed pour tous les fournisseurs configurés
  const embedSources = generateAllEmbedUrls({
    id: malId,
    title: anime.title,
    episode: epNum,
  })

  if (embedSources.length === 0) notFound()

  const sources: VideoSource[] = embedSources.map((s, i) => ({
    id: `generated-${i}`,
    type: 'iframe',
    url: s.url,
    language: 'unknown',
    priority: i === 0 ? 'primary' : i === 1 ? 'secondary' : 'fallback',
    active: true,
    provider: s.provider,
  }))

  const totalEpisodes = anime.episodes ?? episodePage?.total ?? 0
  const safeEpisodes  = episodePage?.items ?? []
  const safeTotalPages = episodePage?.totalPages ?? 1

  return (
    <main className="min-h-screen bg-yoru-bg">
      <div className="mx-auto max-w-screen-xl px-4 py-6 space-y-4">

        {/* Breadcrumb */}
        <nav className="text-sm text-white/40 flex items-center gap-2">
          <Link href={`/anime/${malId}`} className="text-yoru-pink hover:underline">
            {anime.title_english ?? anime.title}
          </Link>
          <span>/</span>
          <span className="text-white/60">Épisode {epNum}</span>
        </nav>

        {/* Layout player + sidebar */}
        <div className="flex flex-col lg:flex-row gap-6">

          {/* ── Player ───────────────────────────────────────── */}
          <div className="flex-1 min-w-0 space-y-4">
            <WatchPlayer
              sources={sources}
              episodeId={epNum}
              animeId={malId}
              isAuthenticated={false}
            />

            <div className="space-y-1">
              <h1 className="text-xl font-bold text-white">
                Épisode {epNum}
                {currentEp?.title && ` — ${currentEp.title}`}
              </h1>
              {currentEp?.synopsis && (
                <p className="text-white/50 text-sm leading-relaxed line-clamp-3">
                  {currentEp.synopsis}
                </p>
              )}
            </div>
          </div>

          {/* ── Sidebar épisodes ─────────────────────────────── */}
          <aside className="lg:w-80 xl:w-96 shrink-0">
            <TenraiEpisodeSidebar
              malId={malId}
              totalEpisodes={totalEpisodes}
              currentEp={epNum}
              initialEpisodes={safeEpisodes}
              totalPages={safeTotalPages}
            />
          </aside>

        </div>
      </div>
    </main>
  )
}
