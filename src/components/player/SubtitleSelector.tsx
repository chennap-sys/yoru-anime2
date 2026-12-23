'use client'
import type { Track } from '@/lib/tenrai/types'
interface SubtitleSelectorProps { tracks: Track[]; onSelect: (id: string | null) => void; selected: string | null }
export function SubtitleSelector({ tracks, onSelect, selected }: SubtitleSelectorProps) {
  if (!tracks.length) return null
  return (
    <div className="flex items-center gap-2 text-sm text-white/70">
      <span>Sous-titres :</span>
      <select value={selected ?? ''} onChange={e => onSelect(e.target.value || null)} className="bg-yoru-surface border border-white/10 rounded px-2 py-1 text-white text-sm focus:outline-none" aria-label="Sélectionner les sous-titres">
        <option value="">Désactivés</option>{tracks.map(t => <option key={t.id} value={t.id}>{t.label}</option>)}
      </select>
    </div>
  )
}
