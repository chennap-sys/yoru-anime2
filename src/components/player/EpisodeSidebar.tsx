'use client'
// ============================================================
// YORU — EpisodeSidebar
// Sidebar de la page watch : sélecteur de saison + liste d'épisodes.
// ============================================================

import { useState, useEffect, useRef } from 'react'
import Link from 'next/link'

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

interface EpisodeSidebarProps {
  animeId: number
  animeDbId: number
  seasons: Season[]
  currentSeasonId: number
  currentEpisodeId: number
}

function formatDuration(sec: number | null): string {
  if (!sec) return ''
  const m = Math.floor(sec / 60)
  return `${m} min`
}

export default function EpisodeSidebar({
  animeId,
  animeDbId,
  seasons,
  currentSeasonId,
  currentEpisodeId,
}: EpisodeSidebarProps) {
  const [activeSeasonId, setActiveSeasonId] = useState(currentSeasonId)
  const [episodes, setEpisodes] = useState<Episode[]>([])
  const [loading, setLoading] = useState(false)
  const activeRef = useRef<HTMLAnchorElement>(null)

  useEffect(() => {
    if (!animeDbId || !activeSeasonId) return
    setLoading(true)
    fetch(`/api/db/anime/${animeDbId}/seasons/${activeSeasonId}/episodes`)
      .then(r => r.json())
      .then((data: { episodes?: Episode[] }) => setEpisodes(data.episodes ?? []))
      .finally(() => setLoading(false))
  }, [animeDbId, activeSeasonId])

  // Scroll automatique vers l'épisode actif
  useEffect(() => {
    if (activeRef.current) {
      activeRef.current.scrollIntoView({ block: 'nearest', behavior: 'smooth' })
    }
  }, [episodes])

  if (seasons.length === 0) {
    return (
      <div className="rounded-xl bg-yoru-surface border border-white/10 p-4">
        <p className="text-white/40 text-sm">Aucune saison disponible.</p>
      </div>
    )
  }

  return (
    <div className="rounded-xl bg-yoru-surface border border-white/10 flex flex-col h-full max-h-[80vh] lg:max-h-[calc(100vh-10rem)]">

      {/* En-tête + onglets saisons */}
      <div className="p-3 border-b border-white/10 space-y-2 shrink-0">
        <p className="text-xs uppercase tracking-widest text-white/40">Épisodes</p>
        <div className="flex flex-wrap gap-1.5">
          {seasons.map(s => (
            <button
              key={s.id}
              onClick={() => setActiveSeasonId(s.id)}
              aria-current={s.id === activeSeasonId ? 'true' : undefined}
              className={`px-3 py-1 rounded-full text-xs font-medium transition-all ${
                s.id === activeSeasonId
                  ? 'bg-yoru-pink text-white'
                  : 'bg-white/10 text-white/60 hover:bg-white/20 hover:text-white'
              }`}
            >
              {s.title ?? `S${s.season_number}`}
            </button>
          ))}
        </div>
      </div>

      {/* Liste épisodes scrollable */}
      <div className="overflow-y-auto flex-1 py-1">
        {loading ? (
          <div className="flex justify-center py-6">
            <span className="text-white/30 text-sm">Chargement...</span>
          </div>
        ) : episodes.length === 0 ? (
          <p className="text-white/30 text-sm text-center py-6">Aucun épisode.</p>
        ) : (
          episodes.map(ep => {
            const isActive = ep.id === currentEpisodeId && activeSeasonId === currentSeasonId
            return (
              <Link
                key={ep.id}
                href={`/anime/${animeId}/season/${activeSeasonId}/episode/${ep.id}`}
                ref={isActive ? activeRef : undefined}
                className={`flex items-start gap-3 px-3 py-2.5 transition-all ${
                  isActive
                    ? 'bg-yoru-pink/15 border-l-2 border-yoru-pink'
                    : 'hover:bg-white/5 border-l-2 border-transparent'
                }`}
              >
                {/* Thumbnail ou placeholder */}
                <div className="relative shrink-0 w-20 aspect-video rounded-md overflow-hidden bg-black/40">
                  {ep.thumbnail_url ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={ep.thumbnail_url}
                      alt={ep.title}
                      className="w-full h-full object-cover"
                    />
                  ) : (
                    <div className="w-full h-full flex items-center justify-center text-white/20 text-lg">
                      ▶
                    </div>
                  )}
                  {isActive && (
                    <div className="absolute inset-0 bg-yoru-pink/20 flex items-center justify-center">
                      <span className="text-white text-lg">▶</span>
                    </div>
                  )}
                </div>

                {/* Infos */}
                <div className="flex-1 min-w-0 space-y-0.5">
                  <p className={`text-xs font-semibold ${isActive ? 'text-yoru-pink' : 'text-white/50'}`}>
                    Ép. {ep.episode_number}
                    {ep.duration_sec && (
                      <span className="ml-1.5 font-normal">{formatDuration(ep.duration_sec)}</span>
                    )}
                  </p>
                  <p className={`text-sm leading-tight line-clamp-2 ${isActive ? 'text-white font-medium' : 'text-white/80'}`}>
                    {ep.title}
                  </p>
                </div>
              </Link>
            )
          })
        )}
      </div>
    </div>
  )
}
