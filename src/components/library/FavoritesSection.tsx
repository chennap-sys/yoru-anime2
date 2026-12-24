'use client'
// ============================================================
// YORU — FavoritesSection
// "Favoris" section on the library page
// Fetches anime metadata (title, poster) from /api/anime/[id]
// Requirements: 5.1, 5.2, 5.3
// ============================================================

import Link from 'next/link'
import { useEffect, useState } from 'react'
import { ImageWithFallback } from '@/components/ui/ImageWithFallback'

interface LibraryItem {
  id: number
  anime_id: number
  status: string
  updated_at: string
  favorite: boolean
}

interface AnimeMeta {
  anime_id: number
  title: string
  poster: string | null
}

interface FavoritesSectionProps {
  items: LibraryItem[]
}

export function FavoritesSection({ items }: FavoritesSectionProps) {
  const favorites = items.filter(i => i.favorite)
  const [metas, setMetas] = useState<Record<number, AnimeMeta>>({})

  useEffect(() => {
    if (favorites.length === 0) return

    // Fetch metadata for all favorites in parallel
    Promise.all(
      favorites.map(async item => {
        try {
          const res = await fetch(`/api/anime/${item.anime_id}`)
          if (!res.ok) return null
          const json = await res.json()
          const data = json?.data ?? json
          const title: string =
            data?.title_english ?? data?.title ?? `Anime #${item.anime_id}`
          const poster: string | null =
            data?.images?.jpg?.image_url ?? data?.images?.jpg?.large_image_url ?? null
          return { anime_id: item.anime_id, title, poster } satisfies AnimeMeta
        } catch {
          return null
        }
      })
    ).then(results => {
      const map: Record<number, AnimeMeta> = {}
      for (const r of results) {
        if (r) map[r.anime_id] = r
      }
      setMetas(map)
    })
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [favorites.map(f => f.anime_id).join(',')])

  if (favorites.length === 0) {
    return (
      <section className="space-y-4">
        <h2 className="text-xl font-bold text-white">Favoris</h2>
        <div className="flex flex-col items-center py-10 space-y-2 text-center">
          <span className="text-4xl">♡</span>
          <p className="text-white/50 text-sm">Aucun favori pour le moment.</p>
          <p className="text-white/30 text-xs">
            Clique sur le cœur sur la fiche d&apos;un anime pour l&apos;ajouter ici.
          </p>
        </div>
      </section>
    )
  }

  return (
    <section className="space-y-4">
      <h2 className="text-xl font-bold text-white">Favoris</h2>
      <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6 gap-3">
        {favorites.map(item => {
          const meta = metas[item.anime_id]
          return (
            <Link
              key={item.anime_id}
              href={`/anime/${item.anime_id}`}
              className="group flex flex-col rounded-xl overflow-hidden bg-yoru-surface border border-white/10 hover:border-yoru-pink transition-all"
            >
              <div className="relative aspect-[2/3] bg-black/40 overflow-hidden">
                <ImageWithFallback
                  src={meta?.poster ?? null}
                  alt={meta?.title ?? `Anime ${item.anime_id}`}
                  fill
                  className="object-cover group-hover:scale-105 transition-transform duration-300"
                />
              </div>
              <div className="p-2">
                <p className="text-white text-xs font-medium line-clamp-2 leading-tight">
                  {meta?.title ?? `Anime #${item.anime_id}`}
                </p>
              </div>
            </Link>
          )
        })}
      </div>
    </section>
  )
}
