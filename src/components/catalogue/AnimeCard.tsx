import Link from 'next/link'
import { ImageWithFallback } from '@/components/ui/ImageWithFallback'
import { Badge } from '@/components/ui/Badge'
import type { TenraiAnime } from '@/lib/tenrai/types'

export function AnimeCard({ anime }: { anime: TenraiAnime }) {
  const poster = anime.images?.jpg?.large_image_url ?? anime.images?.jpg?.image_url
  const status = anime.status === 'Currently Airing' ? 'En cours' : anime.status === 'Finished Airing' ? 'Terminé' : 'À venir'
  return (
    <Link href={`/anime/${anime.mal_id}`} className="group relative block rounded-xl overflow-hidden bg-yoru-surface hover:scale-105 transition-transform duration-300">
      <div className="relative aspect-[2/3]">
        <ImageWithFallback src={poster} alt={anime.title} fill className="object-cover" />
        <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-transparent to-transparent opacity-0 group-hover:opacity-100 transition-opacity duration-300" />
      </div>
      <div className="p-3 space-y-1">
        <h3 className="text-white text-sm font-medium line-clamp-2">{anime.title}</h3>
        <div className="flex items-center gap-2">
          {anime.score && <span className="text-yoru-pink text-xs font-bold">★ {anime.score.toFixed(1)}</span>}
          <Badge label={status} color={anime.airing ? 'green' : 'gray'} />
        </div>
      </div>
    </Link>
  )
}
