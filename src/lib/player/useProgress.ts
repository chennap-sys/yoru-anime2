'use client'
// Requirements: 6.1, 6.5
import { useEffect, useRef } from 'react'
import { shouldSave } from './progress-saver'

interface UseProgressOptions {
  videoRef: React.RefObject<HTMLVideoElement>
  episodeId: number
  animeId: number
  seasonId?: number | null
  enabled: boolean
}


export function useProgress({ videoRef, episodeId, animeId, seasonId, enabled }: UseProgressOptions) {
  const lastSavedRef = useRef<number>(-1)
  const retryRef = useRef<ReturnType<typeof setTimeout> | null>(null)

  useEffect(() => {
    const video = videoRef.current
    if (!video || !enabled) return

    async function save(timestamp: number) {
      try {
        await fetch('/api/watch-progress', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ episode_id: episodeId, anime_id: animeId, season_id: seasonId ?? null, timestamp_sec: Math.floor(timestamp) }),
        })
      } catch {
        if (retryRef.current) clearTimeout(retryRef.current)
        retryRef.current = setTimeout(() => {
          save(timestamp).catch(() => console.error('[YORU progress] retry failed'))
        }, 5_000)
      }
    }

    function onTimeUpdate() {
      const current = video!.currentTime
      if (shouldSave(current, lastSavedRef.current)) {
        lastSavedRef.current = current
        save(current)
      }
    }

    video.addEventListener('timeupdate', onTimeUpdate)
    return () => {
      video.removeEventListener('timeupdate', onTimeUpdate)
      if (retryRef.current) clearTimeout(retryRef.current)
    }
  }, [videoRef, episodeId, animeId, seasonId, enabled])
}
