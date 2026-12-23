'use client'
// ============================================================
// YORU — TenraiEpisodeSidebar
// Liste d'épisodes 100% depuis Tenrai API — zéro Supabase.
// Pagination par chunks de 50 épisodes.
// ============================================================

import { useState } from 'react'
import Link from 'next/link'
import type { TenraiEpisode } from '@/lib/tenrai/types'

interface TenraiEpisodeSidebarProps {
  malId: number
  totalEpisodes: number
  currentEp: number
  initialEpisodes: TenraiEpisode[]
  totalPages: number
}

export default function TenraiEpisodeSidebar({
  malId,
  totalEpisodes,
  currentEp,
  initialEpisodes,
  totalPages,
}: TenraiEpisodeSidebarProps) {
  const [page, setPage] = useState(1)
  const [episodes, setEpisodes] = useState<TenraiEpisode[]>(initialEpisodes)
  const [loading, setLoading] = useState(false)

  async function loadPage(p: number) {
    if (p === page) return
    setLoading(true)
    const res = await fetch(`/api/anime/${malId}/episodes?page=${p}`)
    const data = await res.json() as { items?: TenraiEpisode[]; total?: number; totalPages?: number }
    setEpisodes(data.items ?? [])
    setPage(p)
    setLoading(false)
  }

  // Numéro de départ des épisodes de la page courante
  const pageStart = (page - 1) * 50 + 1
  const pageEnd   = Math.min(page * 50, totalEpisodes || page * 50)

  return (
    <div className="rounded-xl bg-yoru-surface border border-white/10 flex flex-col max-h-[80vh] lg:max-h-[calc(100vh-10rem)]">

      {/* En-tête */}
      <div className="p-3 border-b border-white/10 shrink-0 space-y-2">
        <div className="flex items-center justify-between">
          <p className="text-xs uppercase tracking-widest text-white/40">Épisodes</p>
          {totalEpisodes > 0 && (
            <span className="text-xs text-white/30">{totalEpisodes} épisodes</span>
          )}
        </div>

        {/* Pagination par page si > 50 épisodes */}
        {totalPages > 1 && (
          <div className="flex flex-wrap gap-1.5">
            {Array.from({ length: totalPages }, (_, i) => i + 1).map(p => {
              const start = (p - 1) * 50 + 1
              const end   = Math.min(p * 50, totalEpisodes)
              return (
                <button
                  key={p}
                  onClick={() => loadPage(p)}
                  aria-current={p === page ? 'true' : undefined}
                  className={`px-2.5 py-1 rounded-full text-xs font-medium transition-all ${
                    p === page
                      ? 'bg-yoru-pink text-white'
                      : 'bg-white/10 text-white/60 hover:bg-white/20 hover:text-white'
                  }`}
                >
                  {start}–{end}
                </button>
              )
            })}
          </div>
        )}
      </div>

      {/* Liste épisodes */}
      <div className="overflow-y-auto flex-1 py-1">
        {loading ? (
          <div className="flex justify-center py-6">
            <span className="text-white/30 text-sm">Chargement...</span>
          </div>
        ) : episodes.length > 0 ? (
          episodes.map((ep, i) => {
            const epNumber = pageStart + i
            const isActive = epNumber === currentEp
            return (
              <Link
                key={ep.mal_id ?? epNumber}
                href={`/anime/${malId}/episode/${epNumber}`}
                className={`flex items-start gap-3 px-3 py-2.5 transition-all ${
                  isActive
                    ? 'bg-yoru-pink/15 border-l-2 border-yoru-pink'
                    : 'hover:bg-white/5 border-l-2 border-transparent'
                }`}
              >
                {/* Numéro */}
                <div className={`shrink-0 w-9 h-9 rounded-lg flex items-center justify-center text-xs font-bold ${
                  isActive ? 'bg-yoru-pink text-white' : 'bg-white/10 text-white/60'
                }`}>
                  {epNumber}
                </div>

                {/* Titre */}
                <div className="flex-1 min-w-0 py-0.5">
                  <p className={`text-sm leading-tight line-clamp-2 ${
                    isActive ? 'text-white font-medium' : 'text-white/70'
                  }`}>
                    {ep.title || `Épisode ${epNumber}`}
                  </p>
                  {ep.aired && (
                    <p className="text-xs text-white/30 mt-0.5">
                      {new Date(ep.aired).toLocaleDateString('fr-FR', { year: 'numeric', month: 'short', day: 'numeric' })}
                    </p>
                  )}
                </div>
              </Link>
            )
          })
        ) : (
          // Fallback si Tenrai ne retourne pas les épisodes : génère depuis le total
          totalEpisodes > 0 ? (
            Array.from({ length: Math.min(50, totalEpisodes - pageStart + 1) }, (_, i) => {
              const epNumber = pageStart + i
              const isActive = epNumber === currentEp
              return (
                <Link
                  key={epNumber}
                  href={`/anime/${malId}/episode/${epNumber}`}
                  className={`flex items-center gap-3 px-3 py-2 transition-all ${
                    isActive
                      ? 'bg-yoru-pink/15 border-l-2 border-yoru-pink'
                      : 'hover:bg-white/5 border-l-2 border-transparent'
                  }`}
                >
                  <div className={`shrink-0 w-9 h-9 rounded-lg flex items-center justify-center text-xs font-bold ${
                    isActive ? 'bg-yoru-pink text-white' : 'bg-white/10 text-white/60'
                  }`}>
                    {epNumber}
                  </div>
                  <span className={`text-sm ${isActive ? 'text-white font-medium' : 'text-white/70'}`}>
                    Épisode {epNumber}
                  </span>
                </Link>
              )
            })
          ) : (
            <p className="text-white/30 text-sm text-center py-6">Aucun épisode disponible.</p>
          )
        )}
      </div>
    </div>
  )
}
