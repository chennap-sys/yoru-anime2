'use client'
import { useState, type FormEvent } from 'react'
import { Button } from '@/components/ui/Button'

interface VideoSourceFormProps { episodeId: number; onSuccess: () => void }
export function VideoSourceForm({ episodeId, onSuccess }: VideoSourceFormProps) {
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [form, setForm] = useState({
    provider: '',
    source_type: 'mp4' as 'mp4' | 'hls' | 'iframe',
    url: '',
    language: 'vostfr',
    priority: 'primary' as 'primary' | 'secondary' | 'external' | 'fallback',
    active: true,
    iframe_authorised: false,
    needs_proxy: false,
  })

  async function handleSubmit(e: FormEvent) {
    e.preventDefault(); setLoading(true); setError(null)
    const res = await fetch('/api/studio/video-sources', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ ...form, episode_id: episodeId }) })
    if (!res.ok) { const json = (await res.json()) as { error?: string }; setError(json.error ?? 'Erreur'); setLoading(false); return }
    onSuccess(); setLoading(false)
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-3">
      {error && <p className="text-red-400 text-sm">{error}</p>}
      <input required placeholder="Fournisseur" value={form.provider} onChange={e => setForm(f => ({...f, provider: e.target.value}))} className="w-full bg-black/40 border border-white/10 rounded-lg px-3 py-2 text-white text-sm focus:outline-none" />
      <input required placeholder="URL" type="url" value={form.url} onChange={e => setForm(f => ({...f, url: e.target.value}))} className="w-full bg-black/40 border border-white/10 rounded-lg px-3 py-2 text-white text-sm focus:outline-none" />
      <div className="flex gap-3">
        <select value={form.source_type} onChange={e => setForm(f => ({...f, source_type: e.target.value as 'mp4' | 'hls' | 'iframe'}))} className="flex-1 bg-black/40 border border-white/10 rounded-lg px-3 py-2 text-white text-sm">
          <option value="mp4">MP4</option><option value="hls">HLS</option><option value="iframe">iFrame</option>
        </select>
        <select value={form.language} onChange={e => setForm(f => ({...f, language: e.target.value}))} className="flex-1 bg-black/40 border border-white/10 rounded-lg px-3 py-2 text-white text-sm">
          <option value="vostfr">VOSTFR</option><option value="vf">VF</option><option value="fr">FR</option><option value="en">EN</option>
        </select>
        <select value={form.priority} onChange={e => setForm(f => ({...f, priority: e.target.value as 'primary' | 'secondary' | 'external' | 'fallback'}))} className="flex-1 bg-black/40 border border-white/10 rounded-lg px-3 py-2 text-white text-sm">
          <option value="primary">Principale</option><option value="secondary">Secondaire</option><option value="external">Externe</option><option value="fallback">Secours</option>
        </select>
      </div>
      {form.source_type === 'iframe' && (
        <label className="flex items-center gap-2 text-sm text-white/70 cursor-pointer">
          <input type="checkbox" checked={form.iframe_authorised} onChange={e => setForm(f => ({...f, iframe_authorised: e.target.checked}))} />
          Diffusion officiellement autorisée
        </label>
      )}
      <label className="flex items-center gap-2 text-sm text-white/70 cursor-pointer">
        <input type="checkbox" checked={form.needs_proxy} onChange={e => setForm(f => ({...f, needs_proxy: e.target.checked}))} />
        Requires proxy
      </label>
      <Button type="submit" disabled={loading} className="w-full">{loading ? 'Ajout...' : 'Ajouter la source'}</Button>
    </form>
  )
}
