'use client'

// ============================================================
// YORU — UserManagementPanel (Client Component)
// Requirements: 14.1, 14.5
// ============================================================

import { useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import type { UserRow } from './page'

function formatDate(iso: string): string {
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) return iso
  return date.toLocaleDateString('fr-FR', { day: '2-digit', month: '2-digit', year: 'numeric' })
}

function StatusBadge({ status }: { status: string }) {
  const styles: Record<string, string> = {
    pending: 'bg-yellow-500/20 text-yellow-400',
    approved: 'bg-green-500/20 text-green-400',
    rejected: 'bg-red-500/20 text-red-400',
  }
  const labels: Record<string, string> = {
    pending: 'En attente',
    approved: 'Approuvé',
    rejected: 'Refusé',
  }
  const cls = styles[status] ?? 'bg-white/10 text-white/50'
  return (
    <span className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-medium ${cls}`}>
      {labels[status] ?? status}
    </span>
  )
}

function RoleBadge({ role }: { role: string | null }) {
  if (role === 'admin') {
    return (
      <span className="inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-medium bg-purple-500/20 text-yoru-violet-light">
        ADMIN
      </span>
    )
  }
  return <span className="text-white/70 text-sm">{role === 'user' ? 'Utilisateur' : (role ?? '—')}</span>
}

type ActionKey = 'approve' | 'reject' | 'deactivate' | 'promote'

interface ActionButtonProps {
  label: string
  variant: 'green' | 'red' | 'orange' | 'violet'
  loading: boolean
  onClick: () => void
}

function ActionButton({ label, variant, loading, onClick }: ActionButtonProps) {
  const variantStyles: Record<string, string> = {
    green: 'bg-green-500/20 text-green-400 hover:bg-green-500/30 border border-green-500/30',
    red: 'bg-red-500/20 text-red-400 hover:bg-red-500/30 border border-red-500/30',
    orange: 'bg-orange-500/20 text-orange-400 hover:bg-orange-500/30 border border-orange-500/30',
    violet: 'bg-purple-500/20 text-yoru-violet-light hover:bg-purple-500/30 border border-purple-500/30',
  }
  return (
    <button
      onClick={onClick}
      disabled={loading}
      className={`inline-flex items-center gap-1 rounded-full px-3 py-1 text-xs font-medium transition disabled:opacity-50 disabled:cursor-not-allowed ${variantStyles[variant]}`}
    >
      {loading && (
        <svg className="animate-spin h-3 w-3" viewBox="0 0 24 24" fill="none">
          <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
          <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8v8H4z" />
        </svg>
      )}
      {loading ? '...' : label}
    </button>
  )
}

interface Props {
  initialUsers: UserRow[]
}

export default function UserManagementPanel({ initialUsers }: Props) {
  const router = useRouter()
  const [search, setSearch] = useState('')
  const [loadingMap, setLoadingMap] = useState<Record<string, ActionKey | null>>({})
  const [errorMap, setErrorMap] = useState<Record<string, string>>({})
  const [, startTransition] = useTransition()

  const filtered = initialUsers.filter(u =>
    !search.trim() || (u.username ?? '').toLowerCase().includes(search.trim().toLowerCase())
  )

  async function callAction(userId: string, action: ActionKey) {
    setLoadingMap(prev => ({ ...prev, [userId]: action }))
    setErrorMap(prev => { const next = { ...prev }; delete next[userId]; return next })

    try {
      const res = await fetch(`/api/admin/users/${userId}/${action}`, { method: 'POST' })
      if (!res.ok) {
        const body = await res.json().catch(() => ({}))
        setErrorMap(prev => ({ ...prev, [userId]: body?.error ?? `Erreur ${res.status}` }))
      } else {
        startTransition(() => router.refresh())
      }
    } catch {
      setErrorMap(prev => ({ ...prev, [userId]: 'Erreur réseau' }))
    } finally {
      setLoadingMap(prev => ({ ...prev, [userId]: null }))
    }
  }

  function getActions(user: UserRow): { key: ActionKey; label: string; variant: 'green' | 'red' | 'orange' | 'violet' }[] {
    const isLoading = loadingMap[user.id] != null

    if (!user.is_active) return []

    if (user.account_status === 'pending') {
      return [
        { key: 'approve', label: 'Approuver', variant: 'green' },
        { key: 'reject', label: 'Refuser', variant: 'red' },
      ]
    }

    if (user.account_status === 'approved') {
      const actions: { key: ActionKey; label: string; variant: 'green' | 'red' | 'orange' | 'violet' }[] = [
        { key: 'deactivate', label: 'Désactiver', variant: 'orange' },
      ]
      if (user.role !== 'admin') {
        actions.push({ key: 'promote', label: 'Promouvoir Admin', variant: 'violet' })
      }
      return actions
    }

    if (user.account_status === 'rejected') {
      return [{ key: 'approve', label: 'Approuver', variant: 'green' }]
    }

    return []
  }

  return (
    <div className="space-y-4">
      {/* Search */}
      <div className="flex items-center gap-3">
        <input
          type="text"
          value={search}
          onChange={e => setSearch(e.target.value)}
          placeholder="Rechercher par pseudo…"
          className="w-full max-w-sm rounded-xl bg-yoru-surface border border-white/10 px-4 py-2 text-sm text-white placeholder:text-white/30 focus:outline-none focus:border-yoru-violet-light transition"
        />
        {search && (
          <button
            onClick={() => setSearch('')}
            className="text-xs text-white/40 hover:text-white/70 transition"
          >
            Effacer
          </button>
        )}
      </div>

      {/* Table */}
      <section className="overflow-x-auto rounded-2xl border border-white/10 bg-yoru-surface">
        <table className="w-full text-left text-sm">
          <thead className="border-b border-white/10 text-white/50">
            <tr>
              <th scope="col" className="px-4 py-3 font-medium">Pseudo</th>
              <th scope="col" className="px-4 py-3 font-medium">Statut</th>
              <th scope="col" className="px-4 py-3 font-medium">Rôle</th>
              <th scope="col" className="px-4 py-3 font-medium">Actif</th>
              <th scope="col" className="px-4 py-3 font-medium">Inscrit le</th>
              <th scope="col" className="px-4 py-3 font-medium">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-white/5">
            {filtered.map(user => {
              const actions = getActions(user)
              const currentLoading = loadingMap[user.id]
              const errorMsg = errorMap[user.id]
              return (
                <tr key={user.id} className="text-white align-middle">
                  <td className="px-4 py-3 font-medium">{user.username ?? '—'}</td>
                  <td className="px-4 py-3">
                    <StatusBadge status={user.account_status} />
                  </td>
                  <td className="px-4 py-3">
                    <RoleBadge role={user.role} />
                  </td>
                  <td className="px-4 py-3">
                    <span className={user.is_active ? 'text-green-400' : 'text-red-400'}>
                      {user.is_active ? 'Oui' : 'Non'}
                    </span>
                  </td>
                  <td className="px-4 py-3 text-white/70">{formatDate(user.created_at)}</td>
                  <td className="px-4 py-3">
                    <div className="flex flex-wrap items-center gap-2">
                      {actions.map(action => (
                        <ActionButton
                          key={action.key}
                          label={action.label}
                          variant={action.variant}
                          loading={currentLoading === action.key}
                          onClick={() => callAction(user.id, action.key)}
                        />
                      ))}
                      {errorMsg && (
                        <span className="text-xs text-red-400">{errorMsg}</span>
                      )}
                    </div>
                  </td>
                </tr>
              )
            })}
            {filtered.length === 0 && (
              <tr>
                <td colSpan={6} className="px-4 py-8 text-center text-white/50">
                  {search ? 'Aucun utilisateur ne correspond à la recherche.' : 'Aucun utilisateur enregistré.'}
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </section>

      <p className="text-xs text-white/30">{filtered.length} utilisateur{filtered.length !== 1 ? 's' : ''} affiché{filtered.length !== 1 ? 's' : ''}</p>
    </div>
  )
}
