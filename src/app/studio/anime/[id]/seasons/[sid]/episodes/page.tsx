'use client'
// ============================================================
// YORU — Studio: gestion des épisodes d'une saison (admin only)
// ============================================================

import { useEffect, useState, type FormEvent } from 'react'
import Link from 'next/link'
import { useParams } from 'next/navigation'
import { Button } from '@/components/ui/Button'
import { ConfirmModal } from '@/components/studio/ConfirmModal'

const inputClass =
  'w-full bg-black/40 border border-white/10 rounded-lg px-3 py-2 text-white text-sm focus:outline-none focus:border-yoru-pink'

interface Episode {
  id: number
  episode_number: number
  title: string
  air_date: string | null
  duration_sec: number | null
}

interface EpisodeForm {
  episode_number: string
  title: string
  air_date: string
  duration_sec: string
  thumbnail_url: string
  description: string
}

const emptyForm: EpisodeForm = {
  episode_number: '', title: '', air_date: '', duration_sec: '', thumbnail_url: '', description: '',
}

export default function StudioEpisodesPage() {
  const params = useParams<{ id: string; sid: string }>()
  const animeId = Number(params.id)
  const seasonId = Number(params.sid)

  const [episodes, setEpisodes] = useState<Episode[]>([])
  const [loading, setLoading] = useState(true)
  const [form, setForm] = useState<EpisodeForm>(emptyForm)
  const [editingId, setEditingId] = useState<number | null>(null)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [deleteId, setDeleteId] = useState<number | null>(null)
  const [deleting, setDeleting] = useState(false)

  function set<K extends keyof EpisodeForm>(key: K, value: string) {
    setForm(f => ({ ...f, [key]: value }))
  }

  async function fetchEpisodes() {
    setLoading(true)
    const res = await fetch(`/api/studio/episodes?season_id=${seasonId}`)
    const data = await res.json() as { items?: Episode[] }
    setEpisodes(data.items ?? [])
    setLoading(false)
  }

  useEffect(() => { void fetchEpisodes() }, [seasonId]) // eslint-disable-line react-hooks/exhaustive-deps

  function startEdit(ep: Episode) {
    setEditingId(ep.id)
    setForm({
      episode_number: String(ep.episode_number),
      title: ep.title,
      air_date: ep.air_date ?? '',
      duration_sec: ep.duration_sec != null ? String(ep.duration_sec) : '',
      thumbnail_url: '',
      description: '',
    })
  }

  function cancelEdit() {
    setEditingId(null)
    setForm(emptyForm)
    setError(null)
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault()
    setSaving(true)
    setError(null)

    const payload = {
      season_id: seasonId,
      episode_number: Number(form.episode_number),
      title: form.title,
      air_date: form.air_date || undefined,
      duration_sec: form.duration_sec ? Number(form.duration_sec) : undefined,
      thumbnail_url: form.thumbnail_url || undefined,
      description: form.description || undefined,
    }

    const res = editingId
      ? await fetch(`/api/studio/episodes/${editingId}`, {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload),
        })
      : await fetch('/api/studio/episodes', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload),
        })

    if (!res.ok) {
      const json = await res.json().catch(() => ({})) as { error?: string }
      setError(json.error ?? 'Erreur inconnue')
      setSaving(false)
      return
    }

    setEditingId(null)
    setForm(emptyForm)
    await fetchEpisodes()
    setSaving(false)
  }

  async function handleDelete() {
    if (!deleteId) return
    setDeleting(true)
    await fetch(`/api/studio/episodes/${deleteId}`, { method: 'DELETE' })
    setDeleteId(null)
    setDeleting(false)
    await fetchEpisodes()
  }

  return (
    <main className="min-h-screen bg-yoru-bg py-10">
      <div className="mx-auto max-w-5xl px-4 space-y-8">
        <header className="flex flex-wrap items-center justify-between gap-4">
          <div className="space-y-1">
            <p className="text-sm uppercase tracking-widest text-yoru-violet-light">YORU Studio</p>
            <h1 className="text-3xl font-bold text-white">Épisodes — Saison #{seasonId}</h1>
          </div>
          <Link href={`/studio/anime/${animeId}/seasons`} className="text-sm text-white/60 hover:text-white">
            ← Retour aux saisons
          </Link>
        </header>

        {/* Formulaire */}
        <form onSubmit={handleSubmit} className="rounded-2xl border border-white/10 bg-yoru-surface p-6 space-y-4">
          <h2 className="text-lg font-semibold text-white">
            {editingId ? 'Modifier l\'épisode' : 'Ajouter un épisode'}
          </h2>
          {error && (
            <p className="rounded-lg border border-red-500/30 bg-red-500/10 px-4 py-3 text-sm text-red-400">{error}</p>
          )}
          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label htmlFor="ep_number" className="mb-1 block text-sm text-white/70">Numéro d&apos;épisode *</label>
              <input id="ep_number" required type="number" min={1} value={form.episode_number}
                onChange={e => set('episode_number', e.target.value)} className={inputClass} />
            </div>
            <div>
              <label htmlFor="ep_title" className="mb-1 block text-sm text-white/70">Titre *</label>
              <input id="ep_title" required value={form.title}
                onChange={e => set('title', e.target.value)} className={inputClass} />
            </div>
            <div>
              <label htmlFor="ep_air_date" className="mb-1 block text-sm text-white/70">Date de diffusion (YYYY-MM-DD)</label>
              <input id="ep_air_date" type="date" value={form.air_date}
                onChange={e => set('air_date', e.target.value)} className={inputClass} />
            </div>
            <div>
              <label htmlFor="ep_duration" className="mb-1 block text-sm text-white/70">Durée (secondes)</label>
              <input id="ep_duration" type="number" min={1} value={form.duration_sec}
                onChange={e => set('duration_sec', e.target.value)} placeholder="ex : 1440 = 24min" className={inputClass} />
            </div>
            <div className="sm:col-span-2">
              <label htmlFor="ep_thumbnail" className="mb-1 block text-sm text-white/70">URL miniature</label>
              <input id="ep_thumbnail" type="url" value={form.thumbnail_url}
                onChange={e => set('thumbnail_url', e.target.value)} className={inputClass} />
            </div>
            <div className="sm:col-span-2">
              <label htmlFor="ep_desc" className="mb-1 block text-sm text-white/70">Description</label>
              <textarea id="ep_desc" rows={3} value={form.description}
                onChange={e => set('description', e.target.value)} className={inputClass} />
            </div>
          </div>
          <div className="flex items-center gap-3 pt-1">
            <Button type="submit" disabled={saving}>{saving ? 'Enregistrement...' : editingId ? 'Mettre à jour' : 'Ajouter'}</Button>
            {editingId && (
              <button type="button" onClick={cancelEdit} className="text-sm text-white/60 hover:text-white">Annuler</button>
            )}
          </div>
        </form>

        {/* Liste des épisodes */}
        {loading ? (
          <p className="text-white/40">Chargement...</p>
        ) : episodes.length === 0 ? (
          <p className="text-white/40">Aucun épisode dans cette saison.</p>
        ) : (
          <div className="rounded-2xl border border-white/10 bg-yoru-surface overflow-hidden">
            <table className="w-full text-sm text-left">
              <thead className="border-b border-white/10 text-white/50">
                <tr>
                  <th className="px-4 py-3 font-medium w-16">N°</th>
                  <th className="px-4 py-3 font-medium">Titre</th>
                  <th className="px-4 py-3 font-medium">Date</th>
                  <th className="px-4 py-3 font-medium">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/5">
                {episodes.map(ep => (
                  <tr key={ep.id} className="text-white">
                    <td className="px-4 py-3 text-white/60">{ep.episode_number}</td>
                    <td className="px-4 py-3 font-medium">{ep.title}</td>
                    <td className="px-4 py-3 text-white/40 text-xs">{ep.air_date ?? '—'}</td>
                    <td className="px-4 py-3 flex gap-3">
                      <button onClick={() => startEdit(ep)} className="text-yoru-pink hover:underline text-xs">Modifier</button>
                      <button onClick={() => setDeleteId(ep.id)} className="text-red-400 hover:underline text-xs">Supprimer</button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <ConfirmModal
        open={deleteId !== null}
        title="Supprimer l'épisode"
        message="Cette action supprimera l'épisode et toutes ses sources vidéo. Confirmer ?"
        loading={deleting}
        onClose={() => setDeleteId(null)}
        onConfirm={handleDelete}
      />
    </main>
  )
}
