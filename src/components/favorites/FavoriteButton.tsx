'use client'
// ============================================================
// YORU — FavoriteButton
// Heart-icon toggle on anime detail page
// Requirements: 2.1–2.5, 3.1–3.3, 4.1–4.2, 7.1–7.6
// ============================================================

import { usePathname } from 'next/navigation'
import { useState, useEffect } from 'react'

interface FavoriteButtonProps {
  animeId: number
  initialFavorited: boolean | null  // null = loading state
  isAuthenticated: boolean
}

export function FavoriteButton({ animeId, initialFavorited, isAuthenticated }: FavoriteButtonProps) {
  const pathname = usePathname()

  // null = loading, boolean = resolved
  const [isFavorited, setIsFavorited] = useState<boolean | null>(initialFavorited)
  const [isPending, setIsPending] = useState(false)
  const [error, setError] = useState<string | null>(null)

  // Sync when prop changes (e.g. server re-render)
  useEffect(() => {
    setIsFavorited(initialFavorited)
  }, [initialFavorited])

  // Auto-clear error after 3 s
  useEffect(() => {
    if (!error) return
    const t = setTimeout(() => setError(null), 3000)
    return () => clearTimeout(t)
  }, [error])

  async function handleClick() {
    if (!isAuthenticated) {
      const redirect = pathname ?? null
      if (!redirect) {
        setError('Impossible de déterminer la page actuelle.')
        return
      }
      window.location.href = `/login?redirect=${encodeURIComponent(redirect)}`
      return
    }

    if (isPending || isFavorited === null) return

    const previous = isFavorited
    const next = !previous

    // Optimistic update
    setIsFavorited(next)
    setIsPending(true)
    setError(null)

    try {
      const res = await fetch('/api/favorites', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ anime_id: animeId, favorite: next }),
      })

      if (!res.ok) {
        throw new Error((await res.json().catch(() => null))?.error ?? 'Erreur serveur')
      }
    } catch (e) {
      // Rollback
      setIsFavorited(previous)
      setError(e instanceof Error ? e.message : 'Une erreur est survenue.')
    } finally {
      setIsPending(false)
    }
  }

  // Derived display values
  const isLoading = isFavorited === null
  const favorited = isFavorited === true

  const ariaLabel = isLoading
    ? 'Chargement…'
    : favorited
    ? 'Retirer des favoris'
    : 'Ajouter aux favoris'

  return (
    <div className="flex flex-col items-start gap-1">
      <button
        onClick={handleClick}
        disabled={isPending || isLoading}
        aria-label={ariaLabel}
        aria-busy={isPending ? 'true' : undefined}
        className={[
          'flex items-center gap-2 px-4 py-2 rounded-xl border font-semibold text-sm transition-all',
          favorited
            ? 'bg-yoru-pink border-yoru-pink text-white hover:bg-yoru-pink-light'
            : 'bg-transparent border-white/20 text-white/70 hover:border-yoru-pink hover:text-white',
          (isPending || isLoading) ? 'opacity-60 cursor-not-allowed' : 'cursor-pointer',
        ].join(' ')}
      >
        {isPending ? (
          <svg
            className="h-4 w-4 animate-spin"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth={2}
            aria-hidden
          >
            <path d="M12 2v4M12 18v4M4.93 4.93l2.83 2.83M16.24 16.24l2.83 2.83M2 12h4M18 12h4M4.93 19.07l2.83-2.83M16.24 7.76l2.83-2.83" />
          </svg>
        ) : (
          <span aria-hidden className="text-base leading-none">
            {favorited ? '♥' : '♡'}
          </span>
        )}
        <span>{favorited ? 'Favori' : 'Ajouter aux favoris'}</span>
      </button>

      {error && (
        <p className="text-red-400 text-xs" role="alert">
          {error}
        </p>
      )}
    </div>
  )
}
