'use client'
// ============================================================
// YORU — FilterBar
// Filtres catalogue : genre, type, statut, année, tri.
// Met à jour les searchParams de l'URL (navigation côté client).
// ============================================================

import { useRouter, useSearchParams, usePathname } from 'next/navigation'
import { useCallback } from 'react'

// ── Données de référence ─────────────────────────────────────

// IDs Jikan/MAL pour les genres principaux
const GENRES = [
  { id: '1',  label: 'Action' },
  { id: '2',  label: 'Adventure' },
  { id: '5',  label: 'Avant Garde' },
  { id: '46', label: 'Award Winning' },
  { id: '28', label: 'Boys Love' },
  { id: '4',  label: 'Comédie' },
  { id: '8',  label: 'Drame' },
  { id: '10', label: 'Fantasy' },
  { id: '26', label: 'Girls Love' },
  { id: '47', label: 'Gourmet' },
  { id: '14', label: 'Horreur' },
  { id: '50', label: 'Idols & Artistes' },
  { id: '58', label: 'Isekai' },
  { id: '35', label: 'Harem' },
  { id: '13', label: 'Historique' },
  { id: '7',  label: 'Mystère' },
  { id: '62', label: 'Mythology' },
  { id: '38', label: 'Military' },
  { id: '19', label: 'Music' },
  { id: '6',  label: 'Mecha' },
  { id: '11', label: 'Game' },
  { id: '17', label: 'Martial Arts' },
  { id: '65', label: 'Performing Arts' },
  { id: '40', label: 'Psychological' },
  { id: '22', label: 'Romance' },
  { id: '24', label: 'Sci-Fi' },
  { id: '21', label: 'Samurai' },
  { id: '36', label: 'Slice of Life' },
  { id: '30', label: 'Sports' },
  { id: '37', label: 'Supernatural' },
  { id: '41', label: 'Suspense' },
  { id: '76', label: 'Survival' },
  { id: '15', label: 'Kids' },
  { id: '42', label: 'Seinen' },
  { id: '25', label: 'Shoujo' },
  { id: '27', label: 'Shonen' },
  { id: '43', label: 'Josei' },
  { id: '33', label: 'Space' },
  { id: '23', label: 'School' },
  { id: '29', label: 'Super Power' },
  { id: '20', label: 'Parody' },
  { id: '48', label: 'Pets' },
  { id: '63', label: 'Reincarnation' },
  { id: '31', label: 'Vampire' },
]

const TYPES = [
  { value: 'tv',    label: 'Série TV' },
  { value: 'movie', label: 'Film' },
  { value: 'ova',   label: 'OVA' },
  { value: 'ona',   label: 'ONA' },
  { value: 'special', label: 'Spécial' },
]

const STATUSES = [
  { value: 'airing',   label: 'En cours' },
  { value: 'complete', label: 'Terminé' },
  { value: 'upcoming', label: 'À venir' },
]

const SORTS = [
  { value: 'score',      label: 'Note' },
  { value: 'popularity', label: 'Popularité' },
  { value: 'title',      label: 'Titre A-Z' },
  { value: 'start_date', label: 'Date de sortie' },
  { value: 'rank',       label: 'Classement' },
]

const selectClass =
  'bg-yoru-surface border border-white/10 rounded-lg px-3 py-2 text-white text-sm focus:outline-none focus:border-yoru-pink appearance-none cursor-pointer hover:border-white/30 transition min-w-[120px]'

// ── Composant ────────────────────────────────────────────────

export function FilterBar() {
  const router    = useRouter()
  const pathname  = usePathname()
  const params    = useSearchParams()

  const update = useCallback((key: string, value: string) => {
    const sp = new URLSearchParams(params.toString())
    if (value) {
      sp.set(key, value)
    } else {
      sp.delete(key)
    }
    sp.delete('page') // reset pagination on filter change
    router.push(`${pathname}?${sp.toString()}`)
  }, [params, pathname, router])

  const reset = useCallback(() => {
    router.push(pathname)
  }, [pathname, router])

  const hasFilters = ['genre', 'type', 'status', 'year', 'sort'].some(k => params.has(k))

  const year = new Date().getFullYear()
  const years = Array.from({ length: 35 }, (_, i) => year - i)

  return (
    <div className="space-y-3">
      {/* Genres en chips */}
      <div className="flex flex-wrap gap-2">
        {GENRES.map(g => {
          const active = params.get('genre') === g.id
          return (
            <button
              key={g.id}
              onClick={() => update('genre', active ? '' : g.id)}
              aria-pressed={active}
              className={`px-3 py-1 rounded-full text-xs font-medium transition-all border ${
                active
                  ? 'bg-yoru-pink text-white border-yoru-pink'
                  : 'bg-yoru-surface border-white/10 text-white/60 hover:border-yoru-pink hover:text-white'
              }`}
            >
              {g.label}
            </button>
          )
        })}
      </div>

      {/* Filtres avancés */}
      <div className="flex flex-wrap items-center gap-3">
        {/* Type */}
        <select
          value={params.get('type') ?? ''}
          onChange={e => update('type', e.target.value)}
          className={selectClass}
        >
          <option value="">Type</option>
          {TYPES.map(t => <option key={t.value} value={t.value}>{t.label}</option>)}
        </select>

        {/* Statut */}
        <select
          value={params.get('status') ?? ''}
          onChange={e => update('status', e.target.value)}
          className={selectClass}
        >
          <option value="">Statut</option>
          {STATUSES.map(s => <option key={s.value} value={s.value}>{s.label}</option>)}
        </select>

        {/* Année */}
        <select
          value={params.get('year') ?? ''}
          onChange={e => update('year', e.target.value)}
          className={selectClass}
        >
          <option value="">Année</option>
          {years.map(y => <option key={y} value={y}>{y}</option>)}
        </select>

        {/* Tri */}
        <select
          value={params.get('sort') ?? ''}
          onChange={e => update('sort', e.target.value)}
          className={selectClass}
        >
          <option value="">Trier par</option>
          {SORTS.map(s => <option key={s.value} value={s.value}>{s.label}</option>)}
        </select>

        {/* Reset */}
        {hasFilters && (
          <button
            onClick={reset}
            className="px-3 py-2 rounded-lg text-sm text-white/60 hover:text-white border border-white/10 hover:border-white/30 transition"
          >
            ✕ Réinitialiser
          </button>
        )}
      </div>
    </div>
  )
}
