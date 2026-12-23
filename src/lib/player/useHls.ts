// ============================================================
// YORU — useHls: HLS lifecycle hook
// Manages hls.js instance creation, source loading, and cleanup
// Requirements: 5.2, 5.3, 5.11, 16.2
// ============================================================

'use client'

import { useEffect, useRef } from 'react'
import type { RefObject } from 'react'

export interface UseHlsOptions {
  url: string
  videoRef: RefObject<HTMLVideoElement>
  onError?: (fatal: boolean) => void
  onReady?: () => void
}

/**
 * Manages an hls.js instance for a given URL and <video> element.
 * - Uses native HLS (Safari) when Hls.isSupported() returns false
 * - Destroys the instance on unmount or when url/videoRef changes
 */
export function useHls({ url, videoRef, onError, onReady }: UseHlsOptions) {
  const hlsRef = useRef<InstanceType<typeof import('hls.js').default> | null>(null)

  useEffect(() => {
    const video = videoRef.current
    if (!video || !url) return

    let destroyed = false

    async function setup() {
      const Hls = (await import('hls.js')).default

      if (Hls.isSupported()) {
        const hls = new Hls()
        hlsRef.current = hls

        hls.on(Hls.Events.MANIFEST_PARSED, () => {
          if (!destroyed) onReady?.()
        })

        hls.on(Hls.Events.ERROR, (_event, data) => {
          if (!destroyed) onError?.(data.fatal)
        })

        hls.loadSource(url)
        hls.attachMedia(video!)
      } else if (video!.canPlayType('application/vnd.apple.mpegurl')) {
        // Native HLS (Safari)
        video!.src = url
        video!.addEventListener('loadedmetadata', () => onReady?.(), { once: true })
        video!.addEventListener('error', () => onError?.(true), { once: true })
      } else {
        onError?.(true)
      }
    }

    setup()

    return () => {
      destroyed = true
      if (hlsRef.current) {
        hlsRef.current.destroy()
        hlsRef.current = null
      }
      if (video) {
        video.src = ''
        video.load()
      }
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [url])

  return { hlsRef }
}
