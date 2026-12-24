'use client'

import { useState, useCallback, useEffect, useRef } from 'react'
import type { VideoSource } from '@/lib/tenrai/types'

const FALLBACK_TIMEOUT_MS = 10_000

export interface UseFallbackResult {
  currentSource: VideoSource | null
  sourceIndex: number
  allSourcesFailed: boolean
  onSourceError: () => void
  onIframeLoaded: () => void
  resetSources: () => void
}

export function useFallback({ sources }: { sources: VideoSource[] }): UseFallbackResult {
  const activeSources = sources.filter(s => s.active)
  const [sourceIndex, setSourceIndex] = useState(0)
  const timeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const iframeLoadedRef = useRef(false)
  const allSourcesFailed = sourceIndex >= activeSources.length
  const currentSource = allSourcesFailed ? null : activeSources[sourceIndex] ?? null

  const advance = useCallback(() => setSourceIndex(prev => prev + 1), [])
  const onSourceError = useCallback(() => { if (timeoutRef.current) clearTimeout(timeoutRef.current); advance() }, [advance])
  const resetSources = useCallback(() => { if (timeoutRef.current) clearTimeout(timeoutRef.current); setSourceIndex(0) }, [])

  // Called by the iframe's onLoad — marks it as successfully loaded so the timeout is cleared
  const onIframeLoaded = useCallback(() => {
    iframeLoadedRef.current = true
    if (timeoutRef.current) clearTimeout(timeoutRef.current)
  }, [])

  useEffect(() => {
    if (!currentSource) return

    iframeLoadedRef.current = false

    if (currentSource.type !== 'iframe') {
      // mp4/hls: advance after 10 s if loadeddata hasn't fired (handled in YoruPlayer via onReady)
      timeoutRef.current = setTimeout(advance, FALLBACK_TIMEOUT_MS)
    } else {
      // iframe: advance after 10 s unless onIframeLoaded fires first
      timeoutRef.current = setTimeout(() => {
        if (!iframeLoadedRef.current) advance()
      }, FALLBACK_TIMEOUT_MS)
    }

    return () => { if (timeoutRef.current) clearTimeout(timeoutRef.current) }
  }, [sourceIndex, currentSource, advance])

  return { currentSource, sourceIndex, allSourcesFailed, onSourceError, onIframeLoaded, resetSources }
}
