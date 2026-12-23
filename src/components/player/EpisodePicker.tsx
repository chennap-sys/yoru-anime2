'use client'
// ============================================================
// YORU — EpisodePicker
// Menu saison + grille d'épisodes pour naviguer vers la page watch.
// Données : table Supabase seasons + episodes (via API interne).
// ============================================================

import { useState, useEffect } from 'react'
import { useRouter } from 'next/navigation'
import { Spinner } from '@/components/ui/Spinner'

// ── Types ────────────────────────────────────────────────────

interface Season {
  id: number
  season_number: number
  title: string
}

interface Episode {
  id: number
  episode_number: number
  title: string
  thumbnail_url: string | null
  duration_sec: number | null
}

interface EpisodePickerProps {
  /** ID de l'anime dans la table Supabase `anime` */
  animeDbId: number
  /** MAL/Tenrai ID — utilisé pour construire l'URL de navigation */
  animeId: number
}

// ── Helpers ──────────────────────────────────────────────────

function formatDuration(sec: number | null): string {
  if (!sec) return ''
  const m = Math.floor(sec / 60)
  const s = sec % 60
  return `${m}:${String(s).padStart(2, '0')}`
}

// ── Composant ────────────────────────────────────────────────

export default function EpisodePicker({ animeDbId, animeId }: EpisodePickerProps) {
  const router = useRouter()

  const [seasons, setSeasons] = useState<Season[]>([])
  const [activeSeason, setActiveSeason] = useState<Season | null>(null)
  const [episodes, setEpisodes] = useState<Episode[]>([])
  const [loadingSeasons, setLoadingSeasons] = useState(true)
  const [loadingEpisodes, setLoadingEpisodes] = useState(false)
  const [error, setError] = useState<string | null>(null)

  // Charger les saisons depuis Supabase
  useEffect(() => {
    setLoadingSeasons(true)
    fetch(`/api/db/anime/${animeDbId}/seasons`)
      .then(r => r.json())
      .then((data: { seasons?: Season[]; error?: string }) => {
        if (data.error) throw new Error(data.error)
        const list = data.seasons ?? []
        setSeasons(list)
        if (list.length > 0) setActiveSeason(list[0])
      })
      .catch(e => setError(e.message))
      .finally(() => setLoadingSeasons(false))
  }, [animeDbId])

  // Charger les épisodes quand la saison active change
  useEffect(() => {
    if (!activeSeason) return
    setLoadingEpisodes(true)
    setEpisodes([])
    fetch(`/api/db/anime/${animeDbId}/seasons/${activeSeason.id}/episodes`)
      .then(r => r.json())
      .then((data: { episodes?: Episode[]; error?: string }) => {
        if (data.error) throw new Error(data.error)
        setEpisodes(data.episodes ?? [])
      })
      .catch(e => setError(e.message))
      .finally(() => setLoadingEpisodes(false))
  }, [animeDbId, activeSeason])

  if (loadingSeasons) {
    return (
      <div className="flex justify-center py-8">
        <Spinner />
      </div>
    )
  }

  if (error) {
    return (
      <p className="text-red-400 text-sm py-4">
        Impossible de charger les épisodes : {error}
      </p>
    )
  }

  if (seasons.length === 0) {
    return (
      <p className="text-white/40 text-sm py-4">
        Aucune saison disponible pour le moment.
      </p>
    )
  }

  return (
    <div className="space-y-4">
      {/* Sélecteur de saison */}
      <div className="flex flex-wrap gap-2">
        {seasons.map(season => (
          <button
            key={season.id}
            onClick={() => setActiveSeason(season)}
            aria-current={activeSeason?.id === season.id ? 'true' : undefined}
            className={`px-4 py-1.5 rounded-full text-sm font-medium transition-all ${
              activeSeason?.id === season.id
                ? 'bg-yoru-pink text-white ring-2 ring-yoru-pink ring-offset-2 ring-offset-yoru-bg'
                : 'bg-white/10 text-white/60 hover:bg-white/20 hover:text-white border border-white/10'
            }`}
          >
            {season.title ?? `Saison ${season.season_number}`}
          </button>
        ))}
      </div>

      {/* Grille d'épisodes */}
      {loadingEpisodes ? (
        <div className="flex justify-center py-6">
          <Spinner />
        </div>
      ) : episodes.length === 0 ? (
        <p className="text-white/40 text-sm py-4">
          Aucun épisode dans cette saison.
        </p>
      ) : (
        <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-3">
          {episodes.map(ep => (
            <button
              key={ep.id}
              onClick={() =>
                router.push(`/anime/${animeId}/season/${activeSeason!.id}/episode/${ep.id}`)
              }
              className="group relative flex flex-col rounded-xl overflow-hidden bg-yoru-surface border border-white/10 hover:border-yoru-pink transition-all text-left"
            >
              {/* Thumbnail */}
              <div className="relative w-full aspect-video bg-black/40">
                {ep.thumbnail_url ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={ep.thumbnail_url}
                    alt={ep.title}
                    className="w-full h-full object-cover opacity-80 group-hover:opacity-100 transition"
                  />
                ) : (
                  <div className="w-full h-full flex items-center justify-center text-white/20 text-2xl">
                    ▶
                  </div>
                )}
                {/* Overlay play */}
                <div className="absolute inset-0 flex items-center justify-center opacity-0 group-hover:opacity-100 transition bg-black/40">
                  <span className="text-white text-3xl">▶</span>
                </div>
              </div>

              {/* Infos */}
              <div className="p-2 space-y-0.5">
                <p className="text-white/40 text-xs">
                  Ép. {ep.episode_number}
                  {ep.duration_sec && (
                    <span className="ml-2">{formatDuration(ep.duration_sec)}</span>
                  )}
                </p>
                <p className="text-white text-xs font-medium line-clamp-2 leading-tight">
                  {ep.title}
                </p>
              </div>
            </button>
          ))}
        </div>
      )}
    </div>
  )
}
