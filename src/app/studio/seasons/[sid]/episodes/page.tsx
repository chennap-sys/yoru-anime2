'use client'
// ============================================================
// YORU — Studio: season episodes + video sources management
// Requirements: 12.3, 12.4, 12.5, 13.1, 13.2, 13.3, 13.4
// ============================================================

import { useCallback, useEffect, useState, type FormEvent } from 'react'
import Link from 'next/link'
import { useParams } from 'next/navigation'
import { createBrowserClient } from '@/lib/supabase/browser'
import { Button } from '@/components/ui/Button'
import { ConfirmModal } from '@/components/studio/ConfirmModal'
import { VideoSourceForm } from '@/components/studio/VideoSourceForm'

type FieldErrors = Record<string, string[]>

interface SeasonRow {
  id: number
  title: string
  season_number: number
}

interface EpisodeRow {
  id: number
  season_id: number
  episode_number: number
  title: string
  air_date: string
  thumbnail_url: string | null
}

interface VideoSourceRow {
  id: number
  episode_id: number
  provider: string
  source_type: 'mp4' | 'hls' | 'iframe'
  url: string
  language: string
  priority: 'primary' | 'secondary' | 'external' | 'fallback'
  active: boolean
  needs_proxy: boolean
}

interface EpisodeDraft {
  episode_number: string
  title: string
  air_date: string
  thumbnail_url: string
}

const emptyDraft: EpisodeDraft = { episode_number: '', title: '', air_date: '', thumbnail_url: '' }

const inputClass =
  'w-full bg-black/40 border border-white/10 rounded-lg px-3 py-2 text-white text-sm focus:outline-none focus:border-yoru-pink'

export default function StudioSeasonEpisodesPage() {
  const params = useParams<{ sid: string }>()
  const seasonId = Number(Array.isArray(params.sid) ? params.sid[0] : params.sid)

  const [loading, setLoading] = useState(true)
  const [season, setSeason] = useState<SeasonRow | null>(null)
  const [episodes, setEpisodes] = useState<EpisodeRow[]>([])
  const [sources, setSources] = useState<Record<number, VideoSourceRow[]>>({})
  const [globalError, setGlobalError] = useState<string | null>(null)
  const [fieldErrors, setFieldErrors] = useState<FieldErrors>({})

  const [draft, setDraft] = useState<EpisodeDraft>(emptyDraft)
  const [creating, setCreating] = useState(false)

  const [editingId, setEditingId] = useState<number | null>(null)
  const [editDraft, setEditDraft] = useState<EpisodeDraft>(emptyDraft)
  const [savingEdit, setSavingEdit] = useState(false)

  const [deleteTarget, setDeleteTarget] = useState<EpisodeRow | null>(null)
  const [deleting, setDeleting] = useState(false)

  const load = useCallback(async () => {
    if (!Number.isFinite(seasonId) || seasonId <= 0) {
      setLoading(false)
      return
    }

    const supabase = createBrowserClient()

    const [{ data: seasonData }, { data: episodeData, error: episodeError }] = await Promise.all([
      supabase.from('seasons').select('id, title, season_number').eq('id', seasonId).maybeSingle(),
      supabase
        .from('episodes')
        .select('id, season_id, episode_number, title, air_date, thumbnail_url')
        .eq('season_id', seasonId)
        .order('episode_number', { ascending: true }),
    ])

    if (episodeError) setGlobalError(episodeError.message)

    const eps: EpisodeRow[] = (episodeData ?? []) as EpisodeRow[]
    setSeason((seasonData ?? null) as SeasonRow | null)
    setEpisodes(eps)

    if (eps.length > 0) {
      const { data: sourceData } = await supabase
        .from('video_sources')
        .select('id, episode_id, provider, source_type, url, language, priority, active, needs_proxy')
        .in('episode_id', eps.map(e => e.id))
      const map: Record<number, VideoSourceRow[]> = {}
      for (const src of (sourceData ?? []) as VideoSourceRow[]) {
        map[src.episode_id] = [...(map[src.episode_id] ?? []), src]
      }
      setSources(map)
    } else {
      setSources({})
    }

    setLoading(false)
  }, [seasonId])

  useEffect(() => {
    void load()
  }, [load])

  async function handleCreate(e: FormEvent) {
    e.preventDefault()
    setCreating(true)
    setGlobalError(null)
    setFieldErrors({})

    const payload = {
      season_id: seasonId,
      episode_number: Number(draft.episode_number),
      title: draft.title,
      air_date: draft.air_date,
      thumbnail_url: draft.thumbnail_url || undefined,
    }

    const res = await fetch('/api/studio/episodes', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    })

    if (res.status === 422) {
      const json = (await res.json()) as { errors?: FieldErrors; error?: string }
      if (json.errors) setFieldErrors(json.errors)
      else if (json.error) setGlobalError(json.error)
      setCreating(false)
      return
    }

    if (!res.ok) {
      const json = (await res.json().catch(() => ({}))) as { error?: string }
      setGlobalError(json.error ?? 'Erreur inconnue')
      setCreating(false)
      return
    }

    setDraft(emptyDraft)
    setCreating(false)
    await load()
  }

  function startEdit(ep: EpisodeRow) {
    setEditingId(ep.id)
    setEditDraft({
      episode_number: String(ep.episode_number),
      title: ep.title,
      air_date: ep.air_date ?? '',
      thumbnail_url: ep.thumbnail_url ?? '',
    })
    setFieldErrors({})
    setGlobalError(null)
  }

  async function handleUpdate(e: FormEvent) {
    e.preventDefault()
    if (editingId === null) return
    setSavingEdit(true)
    setGlobalError(null)
    setFieldErrors({})

    const payload = {
      episode_number: Number(editDraft.episode_number),
      title: editDraft.title,
      air_date: editDraft.air_date,
      thumbnail_url: editDraft.thumbnail_url || undefined,
    }

    const res = await fetch(`/api/studio/episodes/${editingId}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    })

    if (res.status === 422) {
      const json = (await res.json()) as { errors?: FieldErrors; error?: string }
      if (json.errors) setFieldErrors(json.errors)
      else if (json.error) setGlobalError(json.error)
      setSavingEdit(false)
      return
    }

    if (!res.ok) {
      const json = (await res.json().catch(() => ({}))) as { error?: string }
      setGlobalError(json.error ?? 'Erreur inconnue')
      setSavingEdit(false)
      return
    }

    setEditingId(null)
    setSavingEdit(false)
    await load()
  }

  async function handleDelete() {
    if (!deleteTarget) return
    setDeleting(true)
    const res = await fetch(`/api/studio/episodes/${deleteTarget.id}`, { method: 'DELETE' })
    if (!res.ok) {
      const json = (await res.json().catch(() => ({}))) as { error?: string }
      setGlobalError(json.error ?? 'Erreur inconnue')
    }
    setDeleting(false)
    setDeleteTarget(null)
    await load()
  }

  if (loading) {
    return (
      <main className="min-h-screen bg-yoru-bg py-10">
        <div className="mx-auto max-w-5xl px-4 text-white/60">Chargement de la saison...</div>
      </main>
    )
  }

  if (!season) {
    return (
      <main className="min-h-screen bg-yoru-bg py-10">
        <div className="mx-auto max-w-5xl px-4 space-y-4">
          <h1 className="text-2xl font-bold text-white">Saison introuvable</h1>
          <Link href="/studio/anime" className="text-yoru-pink hover:underline">Retour aux animes</Link>
        </div>
      </main>
    )
  }

  return (
    <main className="min-h-screen bg-yoru-bg py-10">
      <div className="mx-auto max-w-5xl px-4 space-y-8">
        <header className="space-y-2">
          <p className="text-sm uppercase tracking-widest text-yoru-violet-light">YORU Studio</p>
          <h1 className="text-3xl font-bold text-white">{season.title}</h1>
          <p className="text-sm text-white/60">Saison {season.season_number} — gestion des épisodes</p>
        </header>

        {globalError && (
          <p role="alert" className="rounded-lg border border-red-500/30 bg-red-500/10 px-4 py-3 text-sm text-red-400">
            {globalError}
          </p>
        )}

        <section className="overflow-x-auto rounded-2xl border border-white/10 bg-yoru-surface">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-white/10 text-white/50">
              <tr>
                <th scope="col" className="px-4 py-3 font-medium">Numéro</th>
                <th scope="col" className="px-4 py-3 font-medium">Titre</th>
                <th scope="col" className="px-4 py-3 font-medium">Date</th>
                <th scope="col" className="px-4 py-3 font-medium">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/5">
              {episodes.map(ep => (
                <tr key={ep.id} className="align-top text-white">
                  <td className="px-4 py-3 font-medium">{ep.episode_number}</td>
                  <td className="px-4 py-3">{ep.title}</td>
                  <td className="px-4 py-3 text-white/70">{ep.air_date}</td>
                  <td className="px-4 py-3">
                    <div className="flex gap-3">
                      <button type="button" onClick={() => startEdit(ep)} className="text-yoru-pink hover:underline">Modifier</button>
                      <button type="button" onClick={() => setDeleteTarget(ep)} className="text-red-400 hover:underline">Supprimer</button>
                    </div>
                  </td>
                </tr>
              ))}
              {episodes.length === 0 && (
                <tr>
                  <td colSpan={4} className="px-4 py-8 text-center text-white/50">
                    Aucun épisode pour cette saison.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </section>

        {episodes.map(ep => (
          <section key={`detail-${ep.id}`} className="space-y-3 rounded-2xl border border-white/10 bg-yoru-surface p-5">
            <h2 className="text-lg font-bold text-white">Épisode {ep.episode_number} — {ep.title}</h2>

            {editingId === ep.id ? (
              <form onSubmit={handleUpdate} className="grid gap-4 sm:grid-cols-2" noValidate>
                <div>
                  <label htmlFor={`num-${ep.id}`} className="mb-1 block text-sm text-white/70">Numéro *</label>
                  <input id={`num-${ep.id}`} required type="number" min={1} value={editDraft.episode_number} onChange={e => setEditDraft(d => ({ ...d, episode_number: e.target.value }))} className={inputClass} />
                  {fieldErrors.episode_number && <p className="mt-1 text-xs text-red-400">{fieldErrors.episode_number.join(', ')}</p>}
                </div>
                <div>
                  <label htmlFor={`title-${ep.id}`} className="mb-1 block text-sm text-white/70">Titre *</label>
                  <input id={`title-${ep.id}`} required value={editDraft.title} onChange={e => setEditDraft(d => ({ ...d, title: e.target.value }))} className={inputClass} />
                  {fieldErrors.title && <p className="mt-1 text-xs text-red-400">{fieldErrors.title.join(', ')}</p>}
                </div>
                <div>
                  <label htmlFor={`date-${ep.id}`} className="mb-1 block text-sm text-white/70">Date (YYYY-MM-DD) *</label>
                  <input id={`date-${ep.id}`} required value={editDraft.air_date} onChange={e => setEditDraft(d => ({ ...d, air_date: e.target.value }))} className={inputClass} />
                  {fieldErrors.air_date && <p className="mt-1 text-xs text-red-400">{fieldErrors.air_date.join(', ')}</p>}
                </div>
                <div>
                  <label htmlFor={`thumb-${ep.id}`} className="mb-1 block text-sm text-white/70">Miniature (URL)</label>
                  <input id={`thumb-${ep.id}`} type="url" value={editDraft.thumbnail_url} onChange={e => setEditDraft(d => ({ ...d, thumbnail_url: e.target.value }))} className={inputClass} />
                  {fieldErrors.thumbnail_url && <p className="mt-1 text-xs text-red-400">{fieldErrors.thumbnail_url.join(', ')}</p>}
                </div>
                <div className="flex items-center gap-3 sm:col-span-2">
                  <Button type="submit" disabled={savingEdit}>{savingEdit ? 'Enregistrement...' : 'Enregistrer l\'épisode'}</Button>
                  <Button type="button" variant="secondary" onClick={() => setEditingId(null)} disabled={savingEdit}>Annuler</Button>
                </div>
              </form>
            ) : null}

            <div className="space-y-2 border-t border-white/10 pt-4">
              <h3 className="text-sm font-semibold uppercase tracking-wide text-white/70">Sources vidéo</h3>
              <ul className="space-y-1">
                {(sources[ep.id] ?? []).map(src => (
                  <li key={src.id} className="text-sm text-white/80">
                    {src.provider} — {src.source_type.toUpperCase()} — {src.language} — {src.priority}
                    {src.needs_proxy && <span className="ml-2 rounded px-1 py-0.5 text-xs bg-yellow-500/20 text-yellow-300">proxy</span>}
                    {!src.active && <span className="ml-2 text-white/40">(inactive)</span>}
                  </li>
                ))}
                {(sources[ep.id] ?? []).length === 0 && (
                  <li className="text-sm text-white/50">Aucune source vidéo.</li>
                )}
              </ul>
              <VideoSourceForm episodeId={ep.id} onSuccess={() => void load()} />
            </div>
          </section>
        ))}

        <section className="space-y-4 rounded-2xl border border-white/10 bg-yoru-surface p-6">
          <h2 className="text-lg font-bold text-white">Ajouter un épisode</h2>
          <form onSubmit={handleCreate} className="grid gap-4 sm:grid-cols-2" noValidate>
            <div>
              <label htmlFor="new-num" className="mb-1 block text-sm text-white/70">Numéro *</label>
              <input id="new-num" required type="number" min={1} value={draft.episode_number} onChange={e => setDraft(d => ({ ...d, episode_number: e.target.value }))} className={inputClass} />
              {fieldErrors.episode_number && <p className="mt-1 text-xs text-red-400">{fieldErrors.episode_number.join(', ')}</p>}
            </div>
            <div>
              <label htmlFor="new-title" className="mb-1 block text-sm text-white/70">Titre *</label>
              <input id="new-title" required value={draft.title} onChange={e => setDraft(d => ({ ...d, title: e.target.value }))} className={inputClass} />
              {fieldErrors.title && <p className="mt-1 text-xs text-red-400">{fieldErrors.title.join(', ')}</p>}
            </div>
            <div>
              <label htmlFor="new-date" className="mb-1 block text-sm text-white/70">Date (YYYY-MM-DD) *</label>
              <input id="new-date" required value={draft.air_date} onChange={e => setDraft(d => ({ ...d, air_date: e.target.value }))} className={inputClass} />
              {fieldErrors.air_date && <p className="mt-1 text-xs text-red-400">{fieldErrors.air_date.join(', ')}</p>}
            </div>
            <div>
              <label htmlFor="new-thumb" className="mb-1 block text-sm text-white/70">Miniature (URL)</label>
              <input id="new-thumb" type="url" value={draft.thumbnail_url} onChange={e => setDraft(d => ({ ...d, thumbnail_url: e.target.value }))} className={inputClass} />
              {fieldErrors.thumbnail_url && <p className="mt-1 text-xs text-red-400">{fieldErrors.thumbnail_url.join(', ')}</p>}
            </div>
            <div className="sm:col-span-2">
              <Button type="submit" disabled={creating}>{creating ? 'Ajout...' : 'Ajouter l\'épisode'}</Button>
            </div>
          </form>
        </section>
      </div>

      <ConfirmModal
        open={deleteTarget !== null}
        title="Supprimer l'épisode"
        message={`Supprimer définitivement l'épisode ${deleteTarget?.episode_number ?? ''} et ses sources vidéo ?`}
        loading={deleting}
        onClose={() => setDeleteTarget(null)}
        onConfirm={handleDelete}
      />
    </main>
  )
}
