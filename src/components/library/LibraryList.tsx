'use client'
import Link from 'next/link'
import { StatusBadge } from './StatusBadge'
import { Button } from '@/components/ui/Button'
import { EmptyState } from '@/components/ui/EmptyState'

interface WatchlistEntry { id: number; anime_id: number; status: string; updated_at: string }
interface LibraryListProps { items: WatchlistEntry[]; onChangeStatus: (animeId: number, status: string) => void; onRemove: (animeId: number) => void }

export function LibraryList({ items, onChangeStatus, onRemove }: LibraryListProps) {
  if (!items.length) return <EmptyState title="Votre bibliothèque est vide" description="Ajoutez des animes à votre liste pour les retrouver ici." />
  return (
    <ul className="space-y-3">
      {items.map(item => (
        <li key={item.id} className="flex items-center justify-between gap-4 bg-yoru-surface rounded-xl px-4 py-3">
          <Link href={`/anime/${item.anime_id}`} className="text-white hover:text-yoru-pink transition font-medium">Anime #{item.anime_id}</Link>
          <div className="flex items-center gap-3">
            <StatusBadge status={item.status} />
            <select value={item.status} onChange={e => onChangeStatus(item.anime_id, e.target.value)} className="bg-black/40 border border-white/10 rounded px-2 py-1 text-white text-xs focus:outline-none" aria-label="Changer le statut">
              {['watching','completed','plan_to_watch','on_hold','dropped'].map(s => <option key={s} value={s}>{s}</option>)}
            </select>
            <Button variant="danger" onClick={() => onRemove(item.anime_id)} className="text-xs px-2 py-1">Supprimer</Button>
          </div>
        </li>
      ))}
    </ul>
  )
}
