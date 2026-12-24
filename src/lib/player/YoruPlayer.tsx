'use client'
// Requirements: 5.1, 5.4, 5.8, 5.9, 5.10, 6.2, 19.5, 19.7
import { useRef, useState } from 'react'
import { useHls } from './useHls'
import { useFallback } from './useFallback'
import { useProgress } from './useProgress'
import type { VideoSource, Track } from '@/lib/tenrai/types'

// ── Priority ordering ──────────────────────────────────────────────────────
const PRIORITY_ORDER: Record<VideoSource['priority'], number> = {
  primary: 0,
  secondary: 1,
  external: 2,
  fallback: 3,
}

/** Pure helper: returns sources sorted ascending by priority (primary first). */
export function sortSourcesByPriority(sources: VideoSource[]): VideoSource[] {
  return [...sources].sort(
    (a, b) => PRIORITY_ORDER[a.priority] - PRIORITY_ORDER[b.priority],
  )
}

// ── Component ──────────────────────────────────────────────────────────────
interface PlayerProps {
  sources: VideoSource[]
  episodeId: number
  animeId: number
  seasonId?: number | null
  savedTimestamp?: number
  subtitleTracks?: Track[]
  audioTracks?: Track[]
  onEnded?: () => void
  isAuthenticated?: boolean
}

export default function YoruPlayer({
  sources, episodeId, animeId, seasonId, savedTimestamp,
  subtitleTracks, onEnded, isAuthenticated = false,
}: PlayerProps) {
  const videoRef = useRef<HTMLVideoElement>(null)
  const [showResumePrompt, setShowResumePrompt] = useState(!!savedTimestamp)

  // Sort sources by priority before passing to useFallback (primary → secondary → external → fallback)
  const sortedSources = sortSourcesByPriority(sources)

  const { currentSource, allSourcesFailed, onSourceError, onIframeLoaded } = useFallback({ sources: sortedSources })

  // Resolve proxy URL for mp4/hls sources that require server-side header injection
  const resolvedMp4Url =
    currentSource?.type === 'mp4'
      ? currentSource.needsProxy && currentSource.id
        ? `/api/stream/${currentSource.id}`
        : currentSource.url
      : undefined

  useHls({
    url: currentSource?.type === 'hls' ? currentSource.url : '',
    sourceId: currentSource?.type === 'hls' ? currentSource.id : undefined,
    needsProxy: currentSource?.type === 'hls' ? currentSource.needsProxy : false,
    videoRef,
    onError: (fatal) => { if (fatal) onSourceError() },
    onReady: () => {
      if (videoRef.current && showResumePrompt === false && savedTimestamp) {
        videoRef.current.currentTime = savedTimestamp
      }
    },
  })

  useProgress({ videoRef, episodeId, animeId, seasonId, enabled: isAuthenticated })

  if (allSourcesFailed) {
    return (
      <div className="flex items-center justify-center bg-yoru-surface rounded-lg p-8 text-center">
        <p className="text-red-400">Ce contenu est temporairement indisponible. Réessayez plus tard.</p>
      </div>
    )
  }

  if (!currentSource) return null

  if (currentSource.type === 'iframe') {
    return (
      <div className="relative w-full aspect-video bg-black rounded-lg overflow-hidden">
        <iframe
          key={currentSource.id}
          src={currentSource.url}
          className="w-full h-full"
          allowFullScreen
          allow="autoplay; encrypted-media; picture-in-picture; fullscreen"
          sandbox="allow-scripts allow-same-origin allow-forms allow-presentation allow-popups allow-popups-to-escape-sandbox"
          title="YORU Player"
          onLoad={onIframeLoaded}
          onError={onSourceError}
        />
      </div>
    )
  }

  return (
    <div className="relative w-full aspect-video bg-black rounded-lg overflow-hidden group">
      {showResumePrompt && savedTimestamp && (
        <div className="absolute inset-0 z-20 flex items-center justify-center bg-black/70">
          <div className="bg-yoru-surface rounded-lg p-6 text-center space-y-4">
            <p className="text-white">Reprendre depuis {Math.floor(savedTimestamp / 60)}:{String(Math.floor(savedTimestamp % 60)).padStart(2, '0')} ?</p>
            <div className="flex gap-3 justify-center">
              <button onClick={() => { if (videoRef.current) videoRef.current.currentTime = savedTimestamp; setShowResumePrompt(false) }} className="px-4 py-2 bg-yoru-pink rounded text-white hover:bg-yoru-pink-light transition">Reprendre</button>
              <button onClick={() => setShowResumePrompt(false)} className="px-4 py-2 bg-yoru-surface border border-white/20 rounded text-white hover:bg-white/10 transition">Depuis le début</button>
            </div>
          </div>
        </div>
      )}
      <video
        ref={videoRef}
        className="w-full h-full"
        controls
        onEnded={onEnded}
        src={currentSource.type === 'mp4' ? resolvedMp4Url : undefined}
      />
      {subtitleTracks && subtitleTracks.length > 0 && subtitleTracks.map(t => (
        <track key={t.id} kind="subtitles" srcLang={t.language} label={t.label} src={t.src} />
      ))}
    </div>
  )
}
