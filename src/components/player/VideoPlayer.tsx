'use client'
// ============================================================
// YORU — VideoPlayer
//
// Gère deux modes (sourceType) :
//
//   TRAILER  → affiche le trailer officiel issu de Tenrai.
//              Priorité : trailer.embed_url → trailer.youtube_id.
//
//   EXTERNAL → génère dynamiquement l'URL d'intégration via
//              generateEmbedUrl() + NEXT_PUBLIC_VIDEO_PROVIDER_PATTERN.
//              Changer de fournisseur = changer une seule variable
//              d'environnement, sans toucher au code.
//
// Fallback : si sourceType n'est pas fourni, on lit
// NEXT_PUBLIC_VIDEO_SOURCE (rétrocompatibilité).
// ============================================================

import { useState } from 'react'
import { generateEmbedUrl } from '@/lib/player/embed-url'

// ── Types ────────────────────────────────────────────────────

/** Données trailer issues de TenraiAnime.trailer */
export interface TrailerData {
  embed_url?: string | null
  youtube_id?: string | null
}

export interface ExternalSource {
  id: string
  name: string
  url: string
}

export type VideoSourceType = 'TRAILER' | 'EXTERNAL'

interface VideoPlayerProps {
  /**
   * Mode de lecture.
   * Prioritaire sur `mode` (maintenu pour rétrocompatibilité).
   */
  sourceType?: VideoSourceType

  // ── Props TRAILER ──────────────────────────────────────────
  /**
   * Objet trailer de Tenrai (trailer.embed_url / trailer.youtube_id).
   * Utilisé quand sourceType === 'TRAILER'.
   */
  trailer?: TrailerData | null
  /**
   * @deprecated Préférer `trailer`. URL directe acceptée en fallback.
   */
  trailerUrl?: string | null

  // ── Props EXTERNAL ─────────────────────────────────────────
  /**
   * ID de l'anime Tenrai (mal_id).
   * Utilisé par generateEmbedUrl quand sourceType === 'EXTERNAL'.
   */
  animeId?: number | null
  /**
   * Titre principal de l'anime.
   * Nécessaire si le pattern contient {title}.
   */
  animeTitle?: string | null
  /**
   * Numéro d'épisode.
   * Nécessaire si le pattern contient {episode}.
   */
  episode?: number | null
  /**
   * Sources supplémentaires avec URL pré-calculée
   * (rétrocompatibilité avec l'ancien prop externalSources).
   */
  externalSources?: ExternalSource[]

  /**
   * @deprecated Utiliser `sourceType`. Maintenu pour rétrocompatibilité.
   */
  mode?: string
}

// ── Helpers ──────────────────────────────────────────────────

/** Résout l'URL embed à partir des données trailer Tenrai. */
function resolveTrailerUrl(
  trailer?: TrailerData | null,
  legacyUrl?: string | null
): string | null {
  if (trailer?.embed_url) return trailer.embed_url
  if (trailer?.youtube_id) {
    return `https://www.youtube.com/embed/${trailer.youtube_id}`
  }
  return legacyUrl ?? null
}

/** Résout le mode effectif (sourceType prioritaire > mode > env). */
function resolveMode(
  sourceType?: VideoSourceType,
  mode?: string
): VideoSourceType {
  if (sourceType === 'TRAILER' || sourceType === 'EXTERNAL') return sourceType
  const env = process.env.NEXT_PUBLIC_VIDEO_SOURCE
  if (env === 'TRAILER' || env === 'EXTERNAL') return env
  if (mode === 'TRAILER' || mode === 'EXTERNAL') return mode
  return 'TRAILER'
}

// ── Sous-composants ──────────────────────────────────────────

function EmptyState({ message }: { message: string }) {
  return (
    <div className="flex items-center justify-center w-full aspect-video bg-yoru-surface rounded-xl border border-white/10">
      <div className="text-center space-y-2 px-6">
        <span className="text-4xl" aria-hidden>🌙</span>
        <p className="text-white/50 text-sm">{message}</p>
      </div>
    </div>
  )
}

function EmbedFrame({
  src,
  title,
}: {
  src: string
  title: string
}) {
  return (
    <div className="relative w-full aspect-video bg-black rounded-xl overflow-hidden border border-white/10 shadow-2xl">
      <iframe
        key={src}
        src={src}
        title={title}
        className="w-full h-full"
        allowFullScreen
        allow="autoplay; encrypted-media; picture-in-picture; fullscreen"
      />
    </div>
  )
}

function SourceSelector({
  sources,
  activeIndex,
  onSelect,
}: {
  sources: ExternalSource[]
  activeIndex: number
  onSelect: (i: number) => void
}) {
  if (sources.length === 0) return null
  return (
    <div className="flex flex-wrap items-center gap-2">
      <span className="text-white/40 text-xs uppercase tracking-wide shrink-0">
        Source :
      </span>
      {sources.map((src, i) => (
        <button
          key={src.id}
          onClick={() => onSelect(i)}
          aria-current={i === activeIndex ? 'true' : undefined}
          className={`px-4 py-1.5 rounded-full text-xs font-medium transition-all ${
            i === activeIndex
              ? 'bg-yoru-pink text-white ring-2 ring-yoru-pink ring-offset-2 ring-offset-yoru-bg'
              : 'bg-white/10 text-white/60 hover:bg-white/20 hover:text-white border border-white/10'
          }`}
        >
          {src.name}
        </button>
      ))}
    </div>
  )
}

// ── Composant principal ───────────────────────────────────────

export default function VideoPlayer({
  sourceType,
  trailer,
  trailerUrl,
  animeId,
  animeTitle,
  episode,
  externalSources = [],
  mode,
}: VideoPlayerProps) {
  const [activeIndex, setActiveIndex] = useState(0)

  const effectiveMode = resolveMode(sourceType, mode)

  // ── Mode TRAILER ──────────────────────────────────────────
  if (effectiveMode === 'TRAILER') {
    const url = resolveTrailerUrl(trailer, trailerUrl)

    if (!url) {
      return <EmptyState message="Aucun trailer disponible." />
    }

    return (
      <div className="space-y-3">
        <EmbedFrame src={url} title="Trailer Officiel" />
        <div className="flex items-center gap-2">
          <span className="text-white/40 text-xs uppercase tracking-wide">Source :</span>
          <span className="px-4 py-1.5 rounded-full text-xs font-semibold bg-yoru-pink text-white">
            Trailer Officiel
          </span>
        </div>
      </div>
    )
  }

  // ── Mode EXTERNAL ─────────────────────────────────────────
  if (effectiveMode === 'EXTERNAL') {
    // 1. Générer dynamiquement l'URL principale via le pattern configurable.
    const generated = animeId != null
      ? generateEmbedUrl({ id: animeId, title: animeTitle, episode: episode ?? undefined })
      : { url: null, error: 'animeId manquant.' }

    // 2. Construire la liste de sources affichée (générée en tête, puis les
    //    sources pré-calculées en complément).
    const sources: ExternalSource[] = [
      ...(generated.url
        ? [{ id: 'generated', name: 'Fournisseur principal', url: generated.url }]
        : []),
      ...externalSources,
    ]

    if (sources.length === 0) {
      const errorMsg = generated.error
        ? `Source indisponible : ${generated.error}`
        : 'Aucune source disponible pour le moment.'
      return <EmptyState message={errorMsg} />
    }

    const currentUrl = sources[activeIndex]?.url ?? sources[0].url

    return (
      <div className="space-y-3">
        <EmbedFrame src={currentUrl} title={sources[activeIndex]?.name ?? 'Lecteur'} />
        <SourceSelector
          sources={sources}
          activeIndex={activeIndex}
          onSelect={setActiveIndex}
        />
      </div>
    )
  }

  return null
}
