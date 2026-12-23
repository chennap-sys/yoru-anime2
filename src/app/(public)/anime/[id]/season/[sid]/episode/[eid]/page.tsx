// ============================================================
// YORU — Watch page
// Layout : player (gauche) + sidebar saisons/épisodes (droite)
// Requirements: 4.1, 4.3, 4.5, 5.1–5.11, 6.2, 16.3
// ============================================================

import { notFound } from 'next/navigation'
import Link from 'next/link'
import { createServerClient } from '@/lib/supabase/server'
import { orderSources } from '@/lib/player/source-order'
import { generateAllEmbedUrls } from '@/lib/player/embed-url'
import { getAnimeById } from '@/lib/tenrai/catalogue'
import YoruPlayer from '@/lib/player/YoruPlayer'
import WatchPlayer from '@/components/player/WatchPlayer'
import EpisodeSidebar from '@/components/player/EpisodeSidebar'
import type { VideoSource } from '@/lib/tenrai/types'

// ── Types ─────────────────────────────────────────────────────

interface VideoSourceRow {
  id: number | string
  episode_id: number
  provider: string
  source_type: 'mp4' | 'hls' | 'iframe'
  url: string
  language: string
  priority: VideoSource['priority']
  active: boolean
  iframe_authorised?: boolean
}

interface EpisodeJoinRow {
  episode_number: number
  title: string
  description: string | null
  seasons: {
    id: number
    anime_id: number
    anime: {
      id: number
      tenrai_id: number | null
      title_fr: string
    }
  }
}

// ── Page ──────────────────────────────────────────────────────

export default async function WatchPage({
  params,
}: {
  params: { id: string; sid: string; eid: string }
}) {
  const animeId   = Number(params.id)
  const seasonId  = Number(params.sid)
  const episodeId = Number(params.eid)

  if (!Number.isFinite(animeId) || !Number.isFinite(seasonId) || !Number.isFinite(episodeId)) {
    notFound()
  }

  const supabase = createServerClient()
  const { data: { user } } = await supabase.auth.getUser()
  const isAuthenticated = Boolean(user)

  // Toutes les requêtes en parallèle
  const [sourcesResult, episodeResult, , timestampResult] = await Promise.all([
    // Sources vidéo
    supabase
      .from('video_sources')
      .select('id, episode_id, provider, source_type, url, language, priority, active, iframe_authorised')
      .eq('episode_id', episodeId)
      .eq('active', true),

    // Métadonnées épisode + anime
    supabase
      .from('episodes')
      .select('episode_number, title, description, seasons!inner(id, anime_id, anime!inner(id, tenrai_id, title_fr))')
      .eq('id', episodeId)
      .single(),

    // Toutes les saisons de cet anime (pour la sidebar)
    supabase
      .from('seasons')
      .select('id, season_number, title')
      .eq('anime_id',
        // on utilisera l'anime_id après, on passe animeId pour l'instant
        // sera remplacé par le vrai anime_id après le fetch épisode
        -1 // placeholder — remplacé ci-dessous
      )
      .order('"order"', { ascending: true }),

    // Timestamp de reprise
    user
      ? supabase
          .from('watch_history')
          .select('timestamp_sec')
          .eq('user_id', user.id)
          .eq('episode_id', episodeId)
          .maybeSingle()
      : Promise.resolve({ data: null }),
  ])

  if (sourcesResult.error) notFound()

  const episodeRow = episodeResult.data as EpisodeJoinRow | null
  if (!episodeRow) notFound()

  const episodeNumber: number  = episodeRow.episode_number
  const episodeTitle: string   = episodeRow.title
  const episodeDesc: string | null = episodeRow.description ?? null
  const tenraiId: number | null    = episodeRow.seasons?.anime?.tenrai_id ?? null
  const animeDbId: number          = episodeRow.seasons?.anime?.id ?? 0
  const animeTitleFr: string       = episodeRow.seasons?.anime?.title_fr ?? ''

  // Recharger les saisons avec le bon anime_id
  const { data: seasonsData } = await supabase
    .from('seasons')
    .select('id, season_number, title')
    .eq('anime_id', animeDbId)
    .order('"order"', { ascending: true })

  // Sources vidéo
  const usableRows = ((sourcesResult.data ?? []) as VideoSourceRow[]).filter(
    row => row.source_type !== 'iframe' || row.iframe_authorised === true
  )

  let sources: VideoSource[]

  if (usableRows.length > 0) {
    sources = orderSources(
      usableRows.map(row => ({
        id: String(row.id),
        type: row.source_type,
        url: row.url,
        language: row.language,
        priority: row.priority,
        active: true,
        provider: row.provider,
      }))
    )
  } else {
    const malId = tenraiId ?? animeId
    const { data: anime } = await getAnimeById(malId)

    const embedSources = generateAllEmbedUrls({
      id: malId,
      title: anime?.title ?? undefined,
      episode: episodeNumber,
    })

    if (!embedSources.length) {
      console.error('[YORU] generateAllEmbedUrls returned no sources', { malId, episodeNumber })
      notFound()
    }

    sources = embedSources.map((s, i) => ({
      id: `generated-${i}`,
      type: 'iframe' as const,
      url: s.url,
      language: 'unknown',
      priority: (i === 0 ? 'primary' : i === 1 ? 'secondary' : 'fallback') as VideoSource['priority'],
      active: true,
      provider: s.provider,
    }))
  }

  // Timestamp de reprise
  const ts = (timestampResult.data as { timestamp_sec?: number } | null)?.timestamp_sec
  const savedTimestamp = typeof ts === 'number' && ts > 0 ? ts : undefined

  const seasons = (seasonsData ?? []) as { id: number; season_number: number; title: string }[]

  return (
    <main className="min-h-screen bg-yoru-bg">
      <div className="mx-auto max-w-screen-xl px-4 py-6 space-y-4">

        {/* Breadcrumb */}
        <nav className="text-sm text-white/40 flex items-center gap-2">
          <Link href={`/anime/${animeId}`} className="text-yoru-pink hover:underline">
            {animeTitleFr || `Anime #${animeId}`}
          </Link>
          <span>/</span>
          <span className="text-white/60">Épisode {episodeNumber}</span>
        </nav>

        {/* Layout principal : player + sidebar */}
        <div className="flex flex-col lg:flex-row gap-6">

          {/* ── Colonne player ───────────────────────────────── */}
          <div className="flex-1 min-w-0 space-y-4">
            <WatchPlayer
              sources={sources}
              episodeId={episodeId}
              animeId={animeId}
              seasonId={seasonId}
              savedTimestamp={savedTimestamp}
              isAuthenticated={isAuthenticated}
            />

            {/* Titre + description */}
            <div className="space-y-1">
              <h1 className="text-xl font-bold text-white">
                Épisode {episodeNumber} — {episodeTitle}
              </h1>
              {episodeDesc && (
                <p className="text-white/50 text-sm leading-relaxed line-clamp-3">
                  {episodeDesc}
                </p>
              )}
            </div>
          </div>

          {/* ── Sidebar épisodes ─────────────────────────────── */}
          <aside className="lg:w-80 xl:w-96 shrink-0">
            <EpisodeSidebar
              animeId={animeId}
              animeDbId={animeDbId}
              seasons={seasons}
              currentSeasonId={seasonId}
              currentEpisodeId={episodeId}
            />
          </aside>

        </div>
      </div>
    </main>
  )
}
