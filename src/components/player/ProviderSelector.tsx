'use client'
// ============================================================
// YORU — ProviderSelector
// Permet à l'utilisateur de changer manuellement de fournisseur
// vidéo quand plusieurs sources sont disponibles.
// ============================================================

interface Provider {
  id: string
  label: string
  url: string
}

interface ProviderSelectorProps {
  providers: Provider[]
  activeId: string
  onSelect: (id: string) => void
}

export function ProviderSelector({ providers, activeId, onSelect }: ProviderSelectorProps) {
  if (providers.length <= 1) return null

  return (
    <div className="flex flex-wrap items-center gap-2">
      <span className="text-white/40 text-xs uppercase tracking-wide shrink-0">
        Fournisseur :
      </span>
      {providers.map((p) => (
        <button
          key={p.id}
          onClick={() => onSelect(p.id)}
          aria-current={p.id === activeId ? 'true' : undefined}
          className={`px-3 py-1.5 rounded-full text-xs font-medium transition-all border ${
            p.id === activeId
              ? 'bg-yoru-pink text-white border-yoru-pink'
              : 'bg-white/10 text-white/60 hover:bg-white/20 hover:text-white border-white/10'
          }`}
        >
          {p.label}
        </button>
      ))}
    </div>
  )
}
