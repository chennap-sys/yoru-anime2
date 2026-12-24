'use client'
// ============================================================
// YORU — Library page (user watchlist)
// Requirements: 9.1, 9.2, 9.3, 9.4, 9.6
// ============================================================

import { useEffect, useState } from 'react'
import { LibraryList } from '@/components/library/LibraryList'
import { FavoritesSection } from '@/components/library/FavoritesSection'
import { Spinner } from '@/components/ui/Spinner'
import { ErrorMessage } from '@/components/ui/ErrorMessage'

interface LibraryItem {
  id: number
  anime_id: number
  status: string
  updated_at: string
  favorite: boolean
}

interface WatchlistRow {
  id?: number
  anime_id: number
  status: string
  updated_at: string | null
}

export default function LibraryPage() {
  const [items, setItems] = useState<LibraryItem[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    let cancelled = false

    async function load() {
      setLoading(true)
      setError(null)
      try {
        const res = await fetch('/api/library')
        const json = await res.json().catch(() => null)
        if (!res.ok) {
          if (res.status === 401) {
            if (!cancelled) setItems([])
            return
          }
          throw new Error(json?.error ?? 'Échec du chargement de la bibliothèque.')
        }
        const rows: WatchlistRow[] = Array.isArray(json?.items) ? json.items : []
        const mapped: LibraryItem[] = rows.map(row => ({
          id: row.id ?? row.anime_id,
          anime_id: row.anime_id,
          status: row.status,
          updated_at: row.updated_at ?? '',
          favorite: (row as unknown as { favorite?: boolean }).favorite ?? false,
        }))
        if (!cancelled) setItems(mapped)
      } catch (e) {
        if (!cancelled) setError(e instanceof Error ? e.message : 'Une erreur est survenue.')
      } finally {
        if (!cancelled) setLoading(false)
      }
    }

    load()
    return () => { cancelled = true }
  }, [])

  async function handleChangeStatus(animeId: number, status: string) {
    setError(null)
    const res = await fetch('/api/library', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ anime_id: animeId, status }),
    })
    if (!res.ok) {
      const json = await res.json().catch(() => null)
      setError(json?.error ?? 'Impossible de mettre à jour le statut.')
      return
    }
    setItems(prev => prev.map(i => (i.anime_id === animeId ? { ...i, status } : i)))
  }

  async function handleRemove(animeId: number) {
    setError(null)
    const res = await fetch('/api/library', {
      method: 'DELETE',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ anime_id: animeId }),
    })
    if (!res.ok) {
      const json = await res.json().catch(() => null)
      setError(json?.error ?? 'Impossible de supprimer cette entrée.')
      return
    }
    setItems(prev => prev.filter(i => i.anime_id !== animeId))
  }

  return (
    <main className="min-h-screen bg-yoru-bg py-10">
      <div className="mx-auto max-w-4xl px-4 space-y-6">
        <h1 className="text-3xl font-bold text-white">Ma bibliothèque</h1>

        {error && <ErrorMessage message={error} />}

        {loading ? (
          <div className="flex justify-center py-16"><Spinner size="lg" /></div>
        ) : (
          <>
            <FavoritesSection items={items} />
            <LibraryList
              items={items}
              onChangeStatus={handleChangeStatus}
              onRemove={handleRemove}
            />
          </>
        )}
      </div>
    </main>
  )
}
