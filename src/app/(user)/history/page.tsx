'use client'
// ============================================================
// YORU — Watch history page
// Requirements: 6.1, 6.3
// ============================================================

import { useEffect, useState } from 'react'
import Link from 'next/link'
import { createBrowserClient } from '@/lib/supabase/browser'
import { Spinner } from '@/components/ui/Spinner'
import { ErrorMessage } from '@/components/ui/ErrorMessage'
import { EmptyState } from '@/components/ui/EmptyState'

interface HistoryRow {
  anime_id: number
  episode_id: number
  timestamp_sec: number
  updated_at: string
}

function formatTimestamp(seconds: number): string {
  const safe = Math.max(0, Math.floor(seconds))
  const mm = String(Math.floor(safe / 60)).padStart(2, '0')
  const ss = String(safe % 60).padStart(2, '0')
  return `${mm}:${ss}`
}

function formatDate(iso: string): string {
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) return iso
  return date.toLocaleDateString('fr-FR', { day: '2-digit', month: 'long', year: 'numeric' })
}

export default function HistoryPage() {
  const [rows, setRows] = useState<HistoryRow[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    let cancelled = false

    async function load() {
      setLoading(true)
      setError(null)
      try {
        const supabase = createBrowserClient()
        const { data: { user } } = await supabase.auth.getUser()

        if (!user) {
          if (!cancelled) setRows([])
          return
        }

        const { data, error: dbError } = await supabase
          .from('watch_history')
          .select('anime_id, episode_id, timestamp_sec, updated_at')
          .eq('user_id', user.id)
          .order('updated_at', { ascending: false })
          .limit(50)

        if (dbError) throw new Error(dbError.message)

        const history: HistoryRow[] = ((data ?? []) as HistoryRow[]).map(row => ({
          anime_id: row.anime_id,
          episode_id: row.episode_id,
          timestamp_sec: row.timestamp_sec,
          updated_at: row.updated_at,
        }))
        if (!cancelled) setRows(history)
      } catch (e) {
        if (!cancelled) setError(e instanceof Error ? e.message : 'Une erreur est survenue.')
      } finally {
        if (!cancelled) setLoading(false)
      }
    }

    load()
    return () => { cancelled = true }
  }, [])

  return (
    <main className="min-h-screen bg-yoru-bg py-10">
      <div className="mx-auto max-w-4xl px-4 space-y-6">
        <h1 className="text-3xl font-bold text-white">Historique de visionnage</h1>

        {error && <ErrorMessage message="Impossible de charger votre historique pour le moment." />}

        {loading ? (
          <div className="flex justify-center py-16"><Spinner size="lg" /></div>
        ) : rows.length === 0 ? (
          <EmptyState
            title="Aucun visionnage enregistré"
            description="Lancez un épisode et votre progression apparaîtra ici."
          />
        ) : (
          <ul className="space-y-3">
            {rows.map(row => (
              <li
                key={`${row.anime_id}-${row.episode_id}`}
                className="flex flex-wrap items-center justify-between gap-3 rounded-xl bg-yoru-surface border border-white/10 px-4 py-3"
              >
                <Link href={`/anime/${row.anime_id}`} className="font-medium text-white hover:text-yoru-pink transition">
                  Anime #{row.anime_id} — Épisode #{row.episode_id}
                </Link>
                <div className="flex items-center gap-4 text-sm">
                  <span className="rounded-full bg-yoru-violet/20 px-3 py-1 font-mono text-yoru-violet-light">
                    {formatTimestamp(row.timestamp_sec)}
                  </span>
                  <span className="text-white/50">{formatDate(row.updated_at)}</span>
                </div>
              </li>
            ))}
          </ul>
        )}
      </div>
    </main>
  )
}
