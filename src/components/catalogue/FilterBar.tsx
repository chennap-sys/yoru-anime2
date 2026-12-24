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
  { id: '62', label: 'Mythologie' },
  { id: '38', label: 'Militaire' },
  { id: '19', label: 'Musique' },
  { id: '6',  label: 'Mecha' },
  { id: '11', label: 'Jeu' },
  { id: '17', label: 'Arts martiaux' },
  { id: '65', label: 'Arts du spectacle' },
  { id: '40', label: 'Psychologique' },
  { id: '22', label: 'Romance' },
  { id: '24', label: 'Sci-Fi' },
  { id: '21', label: 'Samouraï' },
  { id: '36', label: 'Slice of Life' },
  { id: '30', label: 'Sport' },
  { id: '37', label: 'Surnaturel' },
  { id: '41', label: 'Suspense' },
  { id: '76', label: 'Survie' },
  { id: '15', label: 'Enfants' },
  { id: '42', label: 'Seinen' },
  { id: '25', label: 'Shoujo' },
  { id: '27', label: 'Shonen' },
  { id: '43', label: 'Josei' },
  { id: '33', label: 'Espace' },
  { id: '23', label: 'École' },
  { id: '29', label: 'Super Pouvoir' },
  { id: '20', label: 'Parodie' },
  { id: '48', label: 'Animaux' },
  { id: '63', label: 'Réincarnation' },
  { id: '31', label: 'Vampire' },
  { id: '32', label: 'Ecchi' },
  { id: '49', label: 'Isekai (retour)' },
  { id: '51', label: 'Vilain' },
  { id: '52', label: 'Journées de travail' },
  { id: '53', label: 'Gore' },
  { id: '54', label: 'Stratégie de jeu' },
  { id: '55', label: 'Médiéval' },
  { id: '56', label: 'Plage' },
  { id: '57', label: 'Fratrie' },
  { id: '59', label: 'Voitures' },
  { id: '60', label: 'Détective' },
  { id: '61', label: 'Crime' },
  { id: '64', label: 'Organisation secrète' },
  { id: '66', label: 'Combat' },
  { id: '67', label: 'Rôle historique' },
  { id: '68', label: 'Idoles' },
  { id: '69', label: 'Fantasy urbaine' },
  { id: '70', label: 'Village' },
  { id: '71', label: 'Avocats' },
  { id: '72', label: 'Médecine' },
  { id: '73', label: 'Cuisine' },
  { id: '74', label: 'Post-apocalyptique' },
  { id: '75', label: 'Magie' },
  { id: '77', label: 'Ninja' },
  { id: '78', label: 'Réalité virtuelle' },
  { id: '79', label: 'Zombie' },
  { id: '80', label: 'Comédie noire' },
  { id: '81', label: 'Monstres' },
  { id: '82', label: 'Nature' },
  { id: '83', label: 'Amnésie' },
  { id: '84', label: 'Pouvoirs occultes' },
  { id: '85', label: 'Révolution' },
  { id: '86', label: 'Échecs' },
  { id: '87', label: 'Idoles militaires' },
  { id: '88', label: 'Delinquants' },
  { id: '89', label: 'Espionnage' },
  { id: '90', label: 'Course' },
  { id: '91', label: 'Catch' },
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
