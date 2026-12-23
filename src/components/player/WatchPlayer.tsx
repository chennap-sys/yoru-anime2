'use client'
// ============================================================
// YORU — WatchPlayer
// Wrapper client autour de YoruPlayer avec sélecteur de
// fournisseur manuel (MegaPlay, VidCloud, etc.)
// ============================================================

import { useState } from 'react'
import YoruPlayer from '@/lib/player/YoruPlayer'
import { ProviderSelector } from './ProviderSelector'
import type { VideoSource } from '@/lib/tenrai/types'

interface WatchPlayerProps {
  sources: VideoSource[]
  episodeId: number
  animeId: number
  seasonId?: number | null
  savedTimestamp?: number
  isAuthenticated?: boolean
}

export default function WatchPlayer({
  sources,
  episodeId,
  animeId,
  seasonId,
  savedTimestamp,
  isAuthenticated = false,
}: WatchPlayerProps) {
  const [activeSourceId, setActiveSourceId] = useState(sources[0]?.id ?? '')

  // Source active : celle sélectionnée par l'utilisateur
  const activeSource = sources.find(s => s.id === activeSourceId) ?? sources[0]

  // On ne passe que la source active à YoruPlayer
  const activeSources: VideoSource[] = activeSource ? [activeSource] : sources

  const providers = sources.map((s, i) => ({
    id: s.id,
    label: s.provider.replace(/\.(buzz|sbs|se|to|su)$/, '') || `Source ${i + 1}`,
    url: s.url,
  }))

  return (
    <div className="space-y-3">
      <YoruPlayer
        sources={activeSources}
        episodeId={episodeId}
        animeId={animeId}
        seasonId={seasonId}
        savedTimestamp={savedTimestamp}
        isAuthenticated={isAuthenticated}
      />
      <ProviderSelector
        providers={providers}
        activeId={activeSourceId}
        onSelect={setActiveSourceId}
      />
    </div>
  )
}
