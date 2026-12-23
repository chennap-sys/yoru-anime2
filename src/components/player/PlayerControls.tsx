'use client'
interface PlayerControlsProps { onPrevious?: () => void; onNext?: () => void; hasPrevious?: boolean; hasNext?: boolean }
export function PlayerControls({ onPrevious, onNext, hasPrevious, hasNext }: PlayerControlsProps) {
  return (
    <div className="flex items-center justify-between mt-3 px-1">
      <button onClick={onPrevious} disabled={!hasPrevious} className="flex items-center gap-2 text-sm text-white/70 hover:text-white disabled:opacity-30 transition" aria-label="Épisode précédent">← Précédent</button>
      <button onClick={onNext} disabled={!hasNext} className="flex items-center gap-2 text-sm text-white/70 hover:text-white disabled:opacity-30 transition" aria-label="Épisode suivant">Suivant →</button>
    </div>
  )
}
