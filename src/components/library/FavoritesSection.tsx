'use client'
// ============================================================
// YORU — FavoritesSection
// "Favoris" section on the library page
// Requirements: 5.1, 5.2, 5.3
// ============================================================

import Link from 'next/link'
import { ImageWithFallback } from '@/components/ui/ImageWithFallback'

interface LibraryItem {
  id: number
  anime_id: number
  status: string
  updated_at: string
  favorite: boolean
  title?: string
  poster_url?: string
}

interface FavoritesSectionProps {
  items: LibraryItem[]
}

export function FavoritesSection({ items }: FavoritesSectionProps) {
  const favorites = items.filter(i => i.favorite)

  return (
    <section className="space-y-4">
      <h2 className="text-xl font-bold text-white">Favoris</h2>

      {favorites.length === 0 ? (
        <div className="flex flex-col items-center py-10 space-y-2 text-center">
          <span className="text-4xl">♡</span>
          <p className="text-white/50 text-sm">Aucun favori pour le moment.</p>
          <p className="text-white/30 text-xs">
            Clique sur le cœur sur la fiche d&apos;un anime pour l&apos;ajouter ici.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6 gap-3">
          {favorites.map(item => (
            <Link
              key={item.anime_id}
              href={`/anime/${item.anime_id}`}
              className="group flex flex-col rounded-xl overflow-hidden bg-yoru-surface border border-white/10 hover:border-yoru-pink transition-all"
            >
              <div className="relative aspect-[2/3] bg-black/40 overflow-hidden">
                <ImageWithFallback
                  src={item.poster_url ?? null}
                  alt={item.title ?? `Anime ${item.anime_id}`}
                  fill
                  className="object-cover group-hover:scale-105 transition-transform duration-300"
                />
              </div>
              <div className="p-2">
                <p className="text-white text-xs font-medium line-clamp-2 leading-tight">
                  {item.title ?? `Anime #${item.anime_id}`}
                </p>
              </div>
            </Link>
          ))}
        </div>
      )}
    </section>
  )
}
