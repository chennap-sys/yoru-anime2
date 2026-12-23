'use client'
// ============================================================
// YORU — Studio: anime creation form (admin only)
// Requirements: 11.1, 11.3, 11.6
// ============================================================

import { useState, type FormEvent } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { Button } from '@/components/ui/Button'

type FieldErrors = Record<string, string[]>

const STATUS_OPTIONS = [
  { value: 'ongoing', label: 'EN COURS' },
  { value: 'finished', label: 'TERMINÉ' },
  { value: 'upcoming', label: 'À VENIR' },
] as const

const inputClass =
  'w-full bg-black/40 border border-white/10 rounded-lg px-3 py-2 text-white text-sm focus:outline-none focus:border-yoru-pink'

export default function StudioAnimeNewPage() {
  const router = useRouter()
  const [loading, setLoading] = useState(false)
  const [globalError, setGlobalError] = useState<string | null>(null)
  const [fieldErrors, setFieldErrors] = useState<FieldErrors>({})
  const [form, setForm] = useState({
    title_fr: '',
    title_en: '',
    title_ja: '',
    synopsis: '',
    cover_url: '',
    poster_url: '',
    studio: '',
    release_year: '',
    status: 'ongoing' as 'ongoing' | 'finished' | 'upcoming',
    genres: '',
    tenrai_id: '',
  })

  function set<K extends keyof typeof form>(key: K, value: (typeof form)[K]) {
    setForm(f => ({ ...f, [key]: value }))
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault()
    setLoading(true)
    setGlobalError(null)
    setFieldErrors({})

    const payload = {
      title_fr: form.title_fr,
      title_en: form.title_en || undefined,
      title_ja: form.title_ja || undefined,
      synopsis: form.synopsis || undefined,
      cover_url: form.cover_url,
      poster_url: form.poster_url,
      studio: form.studio,
      release_year: Number(form.release_year),
      status: form.status,
      genres: form.genres
        .split(',')
        .map(g => g.trim())
        .filter(g => g.length > 0),
      tenrai_id: form.tenrai_id ? Number(form.tenrai_id) : undefined,
    }

    const res = await fetch('/api/studio/anime', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    })

    if (res.status === 422) {
      const json = (await res.json()) as { errors?: FieldErrors; error?: string }
      if (json.errors) setFieldErrors(json.errors)
      else if (json.error) setGlobalError(json.error)
      setLoading(false)
      return
    }

    if (!res.ok) {
      const json = (await res.json().catch(() => ({}))) as { error?: string }
      setGlobalError(json.error ?? 'Erreur inconnue')
      setLoading(false)
      return
    }

    router.push('/studio/anime')
  }

  return (
    <main className="min-h-screen bg-yoru-bg py-10">
      <div className="mx-auto max-w-3xl px-4 space-y-8">
        <header className="space-y-2">
          <p className="text-sm uppercase tracking-widest text-yoru-violet-light">YORU Studio</p>
          <h1 className="text-3xl font-bold text-white">Ajouter un anime</h1>
        </header>

        <form onSubmit={handleSubmit} className="space-y-5 rounded-2xl border border-white/10 bg-yoru-surface p-6" noValidate>
          {globalError && (
            <p role="alert" className="rounded-lg border border-red-500/30 bg-red-500/10 px-4 py-3 text-sm text-red-400">
              {globalError}
            </p>
          )}

          <div>
            <label htmlFor="title_fr" className="mb-1 block text-sm text-white/70">Titre français *</label>
            <input id="title_fr" required value={form.title_fr} onChange={e => set('title_fr', e.target.value)} className={inputClass} />
            {fieldErrors.title_fr && <p className="mt-1 text-xs text-red-400">{fieldErrors.title_fr.join(', ')}</p>}
          </div>

          <div className="grid gap-5 sm:grid-cols-2">
            <div>
              <label htmlFor="title_en" className="mb-1 block text-sm text-white/70">Titre anglais</label>
              <input id="title_en" value={form.title_en} onChange={e => set('title_en', e.target.value)} className={inputClass} />
            </div>
            <div>
              <label htmlFor="title_ja" className="mb-1 block text-sm text-white/70">Titre japonais</label>
              <input id="title_ja" value={form.title_ja} onChange={e => set('title_ja', e.target.value)} className={inputClass} />
            </div>
          </div>

          <div>
            <label htmlFor="synopsis" className="mb-1 block text-sm text-white/70">Synopsis</label>
            <textarea id="synopsis" rows={4} value={form.synopsis} onChange={e => set('synopsis', e.target.value)} className={inputClass} />
          </div>

          <div className="grid gap-5 sm:grid-cols-2">
            <div>
              <label htmlFor="cover_url" className="mb-1 block text-sm text-white/70">URL de couverture *</label>
              <input id="cover_url" required type="url" value={form.cover_url} onChange={e => set('cover_url', e.target.value)} className={inputClass} />
              {fieldErrors.cover_url && <p className="mt-1 text-xs text-red-400">{fieldErrors.cover_url.join(', ')}</p>}
            </div>
            <div>
              <label htmlFor="poster_url" className="mb-1 block text-sm text-white/70">URL d&apos;affiche *</label>
              <input id="poster_url" required type="url" value={form.poster_url} onChange={e => set('poster_url', e.target.value)} className={inputClass} />
              {fieldErrors.poster_url && <p className="mt-1 text-xs text-red-400">{fieldErrors.poster_url.join(', ')}</p>}
            </div>
          </div>

          <div className="grid gap-5 sm:grid-cols-3">
            <div>
              <label htmlFor="studio" className="mb-1 block text-sm text-white/70">Studio *</label>
              <input id="studio" required value={form.studio} onChange={e => set('studio', e.target.value)} className={inputClass} />
              {fieldErrors.studio && <p className="mt-1 text-xs text-red-400">{fieldErrors.studio.join(', ')}</p>}
            </div>
            <div>
              <label htmlFor="release_year" className="mb-1 block text-sm text-white/70">Année de sortie *</label>
              <input id="release_year" required type="number" min={1900} value={form.release_year} onChange={e => set('release_year', e.target.value)} className={inputClass} />
              {fieldErrors.release_year && <p className="mt-1 text-xs text-red-400">{fieldErrors.release_year.join(', ')}</p>}
            </div>
            <div>
              <label htmlFor="status" className="mb-1 block text-sm text-white/70">Statut</label>
              <select id="status" value={form.status} onChange={e => set('status', e.target.value as typeof form.status)} className={inputClass}>
                {STATUS_OPTIONS.map(opt => (
                  <option key={opt.value} value={opt.value}>{opt.label}</option>
                ))}
              </select>
              {fieldErrors.status && <p className="mt-1 text-xs text-red-400">{fieldErrors.status.join(', ')}</p>}
            </div>
          </div>

          <div>
            <label htmlFor="tenrai_id" className="mb-1 block text-sm text-white/70">
              MAL / Tenrai ID
              <span className="ml-2 text-white/30 text-xs">(optionnel — nécessaire pour le player automatique)</span>
            </label>
            <input
              id="tenrai_id"
              type="number"
              min={1}
              value={form.tenrai_id}
              onChange={e => set('tenrai_id', e.target.value)}
              placeholder="ex : 21 pour One Piece"
              className={inputClass}
            />
            {fieldErrors.tenrai_id && <p className="mt-1 text-xs text-red-400">{fieldErrors.tenrai_id.join(', ')}</p>}
          </div>

          <div>
            <label htmlFor="genres" className="mb-1 block text-sm text-white/70">Genres * (séparés par des virgules)</label>
            <input id="genres" required placeholder="Action, Drame, Fantasy" value={form.genres} onChange={e => set('genres', e.target.value)} className={inputClass} />
            {fieldErrors.genres && <p className="mt-1 text-xs text-red-400">{fieldErrors.genres.join(', ')}</p>}
          </div>

          <div className="flex items-center gap-3 pt-2">
            <Button type="submit" disabled={loading}>{loading ? 'Création...' : 'Créer l\'anime'}</Button>
            <Link href="/studio/anime" className="text-sm text-white/60 hover:text-white">Annuler</Link>
          </div>
        </form>
      </div>
    </main>
  )
}
