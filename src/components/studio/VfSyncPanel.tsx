'use client'
// ============================================================
// YORU — Studio: VF source sync button + provider mappings panel
// Requirements: 19.10, 13.1, 13.4
// ============================================================

import { useCallback, useEffect, useState } from 'react'
import { Button } from '@/components/ui/Button'
import { ConfirmModal } from '@/components/studio/ConfirmModal'

interface SyncResult {
  outcome: string
  sourcesIngested: number
  seasonsProcessed: number
  errors: string[]
}

interface MappingRow {
  id: number
  provider: string
  season_slug: string
  language_categories: string[]
  last_synced_at: string | null
  status: string
}

interface VfSyncPanelProps {
  animeId: number
}

export function VfSyncPanel({ animeId }: VfSyncPanelProps) {
  const [syncing, setSyncing] = useState(false)
  const [syncResult, setSyncResult] = useState<SyncResult | null>(null)
  const [syncError, setSyncError] = useState<string | null>(null)

  const [mappings, setMappings] = useState<MappingRow[]>([])
  const [mappingsLoading, setMappingsLoading] = useState(true)

  const [deleteTarget, setDeleteTarget] = useState<number | null>(null)
  const [deleting, setDeleting] = useState(false)

  const loadMappings = useCallback(async () => {
    setMappingsLoading(true)
    try {
      const res = await fetch(`/api/studio/anime/${animeId}/mappings`)
      if (res.ok) {
        const json = (await res.json()) as { mappings?: MappingRow[] }
        setMappings(json.mappings ?? [])
      }
    } finally {
      setMappingsLoading(false)
    }
  }, [animeId])

  useEffect(() => {
    void loadMappings()
  }, [loadMappings])

  async function handleSync() {
    setSyncing(true)
    setSyncResult(null)
    setSyncError(null)
    try {
      const res = await fetch(`/api/studio/anime/${animeId}/sync`, { method: 'POST' })
      const json = (await res.json().catch(() => ({}))) as Partial<SyncResult> & { error?: string }
      if (!res.ok) {
        setSyncError(json.error ?? 'Sync failed')
      } else {
        setSyncResult({
          outcome: json.outcome ?? 'unknown',
          sourcesIngested: json.sourcesIngested ?? 0,
          seasonsProcessed: json.seasonsProcessed ?? 0,
          errors: json.errors ?? [],
        })
        await loadMappings()
      }
    } catch {
      setSyncError('Network error')
    } finally {
      setSyncing(false)
    }
  }

  async function handleDeleteMapping() {
    if (deleteTarget === null) return
    setDeleting(true)
    try {
      await fetch(`/api/studio/anime/${animeId}/mappings`, {
        method: 'DELETE',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ mappingId: deleteTarget }),
      })
      await loadMappings()
    } finally {
      setDeleting(false)
      setDeleteTarget(null)
    }
  }

  return (
    <div className="space-y-4 rounded-2xl border border-white/10 bg-yoru-surface p-6">
      <h2 className="text-lg font-bold text-white">Sources VF / VOSTFR</h2>

      {/* Sync button */}
      <div className="flex items-center gap-4">
        <Button type="button" onClick={() => void handleSync()} disabled={syncing}>
          {syncing ? (
            <span className="flex items-center gap-2">
              <svg className="h-4 w-4 animate-spin" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2}>
                <path d="M12 2v4M12 18v4M4.93 4.93l2.83 2.83M16.24 16.24l2.83 2.83M2 12h4M18 12h4M4.93 19.07l2.83-2.83M16.24 7.76l2.83-2.83" />
              </svg>
              Synchronisation…
            </span>
          ) : 'Sync VF sources'}
        </Button>
      </div>

      {/* Sync result toast */}
      {syncResult && (
        <div className="rounded-lg border border-green-500/30 bg-green-500/10 px-4 py-3 text-sm text-green-300 space-y-1">
          <p className="font-semibold">Résultat : {syncResult.outcome}</p>
          <p>Sources ingérées : {syncResult.sourcesIngested} · Saisons traitées : {syncResult.seasonsProcessed}</p>
          {syncResult.errors.length > 0 && (
            <ul className="list-disc list-inside text-yellow-300">
              {syncResult.errors.map((e, i) => <li key={i}>{e}</li>)}
            </ul>
          )}
        </div>
      )}
      {syncError && (
        <p role="alert" className="rounded-lg border border-red-500/30 bg-red-500/10 px-4 py-3 text-sm text-red-400">
          {syncError}
        </p>
      )}

      {/* Mappings table */}
      <div className="space-y-2">
        <h3 className="text-sm font-semibold uppercase tracking-wide text-white/70">Provider mappings</h3>
        {mappingsLoading ? (
          <p className="text-sm text-white/50">Chargement…</p>
        ) : mappings.length === 0 ? (
          <p className="text-sm text-white/50">Aucun mapping enregistré.</p>
        ) : (
          <div className="overflow-x-auto rounded-xl border border-white/10">
            <table className="w-full text-sm text-white">
              <thead className="bg-white/5">
                <tr>
                  <th className="px-4 py-3 text-left text-white/60 font-medium">Provider</th>
                  <th className="px-4 py-3 text-left text-white/60 font-medium">Season slug</th>
                  <th className="px-4 py-3 text-left text-white/60 font-medium">Languages</th>
                  <th className="px-4 py-3 text-left text-white/60 font-medium">Last synced</th>
                  <th className="px-4 py-3 text-left text-white/60 font-medium">Status</th>
                  <th className="px-4 py-3 text-right text-white/60 font-medium">Actions</th>
                </tr>
              </thead>
              <tbody>
                {mappings.map(m => (
                  <tr key={m.id} className="border-t border-white/5 hover:bg-white/5 transition">
                    <td className="px-4 py-3">{m.provider}</td>
                    <td className="px-4 py-3 font-mono text-xs">{m.season_slug}</td>
                    <td className="px-4 py-3">{(m.language_categories ?? []).join(', ')}</td>
                    <td className="px-4 py-3 text-white/60">
                      {m.last_synced_at ? new Date(m.last_synced_at).toLocaleString('fr-FR') : '—'}
                    </td>
                    <td className="px-4 py-3">
                      <span className={`rounded px-2 py-0.5 text-xs font-medium ${m.status === 'ok' ? 'bg-green-500/20 text-green-300' : m.status === 'error' ? 'bg-red-500/20 text-red-300' : 'bg-white/10 text-white/60'}`}>
                        {m.status}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-right">
                      <button
                        type="button"
                        onClick={() => setDeleteTarget(m.id)}
                        className="text-red-400 hover:underline text-sm"
                      >
                        Supprimer
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <ConfirmModal
        open={deleteTarget !== null}
        title="Supprimer le mapping"
        message="Supprimer définitivement ce provider mapping ? Les sources vidéo déjà ingérées ne seront pas supprimées."
        loading={deleting}
        onClose={() => setDeleteTarget(null)}
        onConfirm={() => void handleDeleteMapping()}
      />
    </div>
  )
}
