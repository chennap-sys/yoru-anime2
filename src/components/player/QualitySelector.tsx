'use client'
interface Level { height: number; bitrate: number }
interface QualitySelectorProps { levels: Level[]; currentLevel: number; onSelect: (level: number) => void }
export function QualitySelector({ levels, currentLevel, onSelect }: QualitySelectorProps) {
  if (!levels.length) return null
  return (
    <div className="flex items-center gap-2 text-sm text-white/70">
      <span>Qualité :</span>
      <select value={currentLevel} onChange={e => onSelect(Number(e.target.value))} className="bg-yoru-surface border border-white/10 rounded px-2 py-1 text-white text-sm focus:outline-none" aria-label="Sélectionner la qualité">
        <option value={-1}>Auto</option>{levels.map((l, i) => <option key={i} value={i}>{l.height}p</option>)}
      </select>
    </div>
  )
}
