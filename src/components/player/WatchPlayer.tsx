'use client'
// ============================================================
// YORU — WatchPlayer
// Wrapper client autour de YoruPlayer avec sélecteur de
// fournisseur manuel (Anixo, MegaPlay, etc.) + Sub/Dub toggle.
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
  const [audioTrack, setAudioTrack] = useState<'sub' | 'dub'>('sub')

  // Remplace la piste audio dans l'URL selon le format du fournisseur
  function applyAudioTrack(url: string, track: 'sub' | 'dub'): string {
    return url
      .replace(/([?&]lang=)(sub|dub)/, `$1${track}`)      // JustPlay: ?lang=sub
      .replace(/([?&]track=)(sub|dub)/, `$1${track}`)     // Anixo: ?track=sub
      .replace(/(\/)(sub|dub)(\/|$)/, `$1${track}$3`)     // MegaPlay: /sub
  }
  const activeSources: VideoSource[] = sources
    .filter(s => s.id === activeSourceId || sources.length === 1)
    .slice(0, 1)
    .map(s => ({ ...s, url: applyAudioTrack(s.url, audioTrack) }))

  const providers = sources.map((s, i) => ({
    id: s.id,
    label: s.provider.replace(/\.(buzz|sbs|se|to|su|cyou|net)$/, '') || `Source ${i + 1}`,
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

      {/* Contrôles : fournisseur + audio */}
      <div className="flex flex-wrap items-center justify-between gap-3">

        {/* Sélecteur fournisseur */}
        <ProviderSelector
          providers={providers}
          activeId={activeSourceId}
          onSelect={setActiveSourceId}
        />

        {/* VOSTFR / VF toggle */}
        <div className="flex items-center gap-1.5">
          <span className="text-white/40 text-xs uppercase tracking-wide shrink-0">Audio :</span>
          <button
            onClick={() => setAudioTrack('sub')}
            aria-current={audioTrack === 'sub' ? 'true' : undefined}
            className={`px-3 py-1.5 rounded-full text-xs font-medium transition-all border ${
              audioTrack === 'sub'
                ? 'bg-yoru-pink text-white border-yoru-pink'
                : 'bg-white/10 text-white/60 hover:bg-white/20 hover:text-white border-white/10'
            }`}
          >
            🇯🇵 VOSTFR
          </button>
          <button
            onClick={() => setAudioTrack('dub')}
            aria-current={audioTrack === 'dub' ? 'true' : undefined}
            className={`px-3 py-1.5 rounded-full text-xs font-medium transition-all border ${
              audioTrack === 'dub'
                ? 'bg-yoru-violet-light text-white border-yoru-violet-light'
                : 'bg-white/10 text-white/60 hover:bg-white/20 hover:text-white border-white/10'
            }`}
          >
            🇫🇷 VF
          </button>
        </div>
      </div>
    </div>
  )
}
