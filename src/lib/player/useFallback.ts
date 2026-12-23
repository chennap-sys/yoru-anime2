'use client'

import { useState, useCallback, useEffect, useRef } from 'react'
import type { VideoSource } from '@/lib/tenrai/types'

const FALLBACK_TIMEOUT_MS = 10_000

export interface UseFallbackResult {
  currentSource: VideoSource | null
  sourceIndex: number
  allSourcesFailed: boolean
  onSourceError: () => void
  resetSources: () => void
}

export function useFallback({ sources }: { sources: VideoSource[] }): UseFallbackResult {
  const activeSources = sources.filter(s => s.active)
  const [sourceIndex, setSourceIndex] = useState(0)
  const timeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const allSourcesFailed = sourceIndex >= activeSources.length
  const currentSource = allSourcesFailed ? null : activeSources[sourceIndex] ?? null

  const advance = useCallback(() => setSourceIndex(prev => prev + 1), [])
  const onSourceError = useCallback(() => { if (timeoutRef.current) clearTimeout(timeoutRef.current); advance() }, [advance])
  const resetSources = useCallback(() => { if (timeoutRef.current) clearTimeout(timeoutRef.current); setSourceIndex(0) }, [])

  useEffect(() => {
    if (!currentSource || currentSource.type === 'iframe') return
    timeoutRef.current = setTimeout(advance, FALLBACK_TIMEOUT_MS)
    return () => { if (timeoutRef.current) clearTimeout(timeoutRef.current) }
  }, [sourceIndex, currentSource, advance])

  return { currentSource, sourceIndex, allSourcesFailed, onSourceError, resetSources }
}
