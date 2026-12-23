'use client'
// ============================================================
// YORU — Studio: gestion des saisons d'un anime (admin only)
// ============================================================

import { useEffect, useState, type FormEvent } from 'react'
import Link from 'next/link'
import { useParams } from 'next/navigation'
import { Button } from '@/components/ui/Button'
import { ConfirmModal } from '@/components/studio/ConfirmModal'

const inputClass =
  'w-full bg-black/40 border border-white/10 rounded-lg px-3 py-2 text-white text-sm focus:outline-none focus:border-yoru-pink'

interface Season {
  id: number
  season_number: number
  title: string
  order: number
}

interface SeasonForm {
  season_number: string
  title: string
  order: string
}

const emptyForm: SeasonForm = { season_number: '', title: '', order: '0' }

export default function StudioSeasonsPage() {
  const params = useParams<{ id: string }>()
  const animeId = Number(params.id)

  const [seasons, setSeasons] = useState<Season[]>([])
  const [loading, setLoading] = useState(true)
  const [form, setForm] = useState<SeasonForm>(emptyForm)
  const [editingId, setEditingId] = useState<number | null>(null)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [deleteId, setDeleteId] = useState<number | null>(null)
  const [deleting, setDeleting] = useState(false)

  function set<K extends keyof SeasonForm>(key: K, value: string) {
    setForm(f => ({ ...f, [key]: value }))
  }

  async function fetchSeasons() {
    setLoading(true)
    const res = await fetch(`/api/studio/seasons?anime_id=${animeId}`)
    const data = await res.json() as { items?: Season[] }
    setSeasons(data.items ?? [])
    setLoading(false)
  }

  useEffect(() => { void fetchSeasons() }, [animeId]) // eslint-disable-line react-hooks/exhaustive-deps

  function startEdit(s: Season) {
    setEditingId(s.id)
    setForm({ season_number: String(s.season_number), title: s.title, order: String(s.order) })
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
      anime_id: animeId,
      season_number: Number(form.season_number),
      title: form.title,
      order: Number(form.order),
    }

    const res = editingId
      ? await fetch(`/api/studio/seasons/${editingId}`, {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload),
        })
      : await fetch('/api/studio/seasons', {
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
    await fetchSeasons()
    setSaving(false)
  }

  async function handleDelete() {
    if (!deleteId) return
    setDeleting(true)
    await fetch(`/api/studio/seasons/${deleteId}`, { method: 'DELETE' })
    setDeleteId(null)
    setDeleting(false)
    await fetchSeasons()
  }

  return (
    <main className="min-h-screen bg-yoru-bg py-10">
      <div className="mx-auto max-w-4xl px-4 space-y-8">
        <header className="flex flex-wrap items-center justify-between gap-4">
          <div className="space-y-1">
            <p className="text-sm uppercase tracking-widest text-yoru-violet-light">YORU Studio</p>
            <h1 className="text-3xl font-bold text-white">Saisons — Anime #{animeId}</h1>
          </div>
          <div className="flex gap-3">
            <Link href={`/studio/anime/${animeId}/edit`} className="text-sm text-white/60 hover:text-white">
              ← Modifier l&apos;anime
            </Link>
          </div>
        </header>

        {/* Formulaire ajout / édition */}
        <form onSubmit={handleSubmit} className="rounded-2xl border border-white/10 bg-yoru-surface p-6 space-y-4">
          <h2 className="text-lg font-semibold text-white">
            {editingId ? 'Modifier la saison' : 'Ajouter une saison'}
          </h2>
          {error && (
            <p className="rounded-lg border border-red-500/30 bg-red-500/10 px-4 py-3 text-sm text-red-400">{error}</p>
          )}
          <div className="grid gap-4 sm:grid-cols-3">
            <div>
              <label htmlFor="season_number" className="mb-1 block text-sm text-white/70">Numéro *</label>
              <input id="season_number" required type="number" min={1} value={form.season_number}
                onChange={e => set('season_number', e.target.value)} className={inputClass} />
            </div>
            <div className="sm:col-span-2">
              <label htmlFor="season_title" className="mb-1 block text-sm text-white/70">Titre *</label>
              <input id="season_title" required value={form.title}
                onChange={e => set('title', e.target.value)} placeholder="ex : Saison 1" className={inputClass} />
            </div>
          </div>
          <div className="flex items-center gap-3 pt-1">
            <Button type="submit" disabled={saving}>{saving ? 'Enregistrement...' : editingId ? 'Mettre à jour' : 'Ajouter'}</Button>
            {editingId && (
              <button type="button" onClick={cancelEdit} className="text-sm text-white/60 hover:text-white">Annuler</button>
            )}
          </div>
        </form>

        {/* Liste des saisons */}
        {loading ? (
          <p className="text-white/40">Chargement...</p>
        ) : seasons.length === 0 ? (
          <p className="text-white/40">Aucune saison pour cet anime.</p>
        ) : (
          <div className="rounded-2xl border border-white/10 bg-yoru-surface overflow-hidden">
            <table className="w-full text-sm text-left">
              <thead className="border-b border-white/10 text-white/50">
                <tr>
                  <th className="px-4 py-3 font-medium">N°</th>
                  <th className="px-4 py-3 font-medium">Titre</th>
                  <th className="px-4 py-3 font-medium">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/5">
                {seasons.map(s => (
                  <tr key={s.id} className="text-white">
                    <td className="px-4 py-3 text-white/60">{s.season_number}</td>
                    <td className="px-4 py-3 font-medium">{s.title}</td>
                    <td className="px-4 py-3 flex gap-3">
                      <button onClick={() => startEdit(s)} className="text-yoru-pink hover:underline text-xs">Modifier</button>
                      <Link href={`/studio/anime/${animeId}/seasons/${s.id}/episodes`}
                        className="text-yoru-violet-light hover:underline text-xs">Épisodes</Link>
                      <button onClick={() => setDeleteId(s.id)} className="text-red-400 hover:underline text-xs">Supprimer</button>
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
        title="Supprimer la saison"
        message="Cette action supprimera la saison et tous ses épisodes. Confirmer ?"
        loading={deleting}
        onClose={() => setDeleteId(null)}
        onConfirm={handleDelete}
      />
    </main>
  )
}
