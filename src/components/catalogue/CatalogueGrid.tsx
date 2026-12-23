import { AnimeCard } from './AnimeCard'
import { EmptyState } from '@/components/ui/EmptyState'
import type { TenraiAnime } from '@/lib/tenrai/types'

export function CatalogueGrid({ animes }: { animes: TenraiAnime[] }) {
  if (!animes.length) return <EmptyState title="Aucun résultat" description="Essayez d'élargir vos critères de recherche." />
  return <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 gap-4">{animes.map(a => <AnimeCard key={a.mal_id} anime={a} />)}</div>
}
