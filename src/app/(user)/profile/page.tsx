'use client'
// ============================================================
// YORU — Profile page
// Requirements: 8.1, 8.2, 8.3, 8.4
// ============================================================

import { useEffect, useState, FormEvent } from 'react'
import { Badge } from '@/components/ui/Badge'
import { Spinner } from '@/components/ui/Spinner'
import { ErrorMessage } from '@/components/ui/ErrorMessage'

const USERNAME_REGEX = /^[a-zA-Z0-9_]{3,30}$/

interface Profile {
  id: string
  username: string | null
  avatar_url: string | null
  role: string | null
  created_at: string
}

function formatDate(iso: string): string {
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) return iso
  return date.toLocaleDateString('fr-FR', { day: '2-digit', month: 'long', year: 'numeric' })
}

export default function ProfilePage() {
  const [profile, setProfile] = useState<Profile | null>(null)
  const [username, setUsername] = useState('')
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [success, setSuccess] = useState<string | null>(null)

  useEffect(() => {
    let cancelled = false

    async function load() {
      setLoading(true)
      setError(null)
      try {
        const res = await fetch('/api/profile')
        const json = await res.json().catch(() => null)
        if (!res.ok) {
          throw new Error(json?.error ?? 'Impossible de charger votre profil.')
        }
        const p: Profile = json?.profile
        if (!cancelled) {
          setProfile(p)
          setUsername(p?.username ?? '')
        }
      } catch (e) {
        if (!cancelled) setError(e instanceof Error ? e.message : 'Une erreur est survenue.')
      } finally {
        if (!cancelled) setLoading(false)
      }
    }

    load()
    return () => { cancelled = true }
  }, [])

  async function handleSubmit(e: FormEvent) {
    e.preventDefault()
    setSuccess(null)

    if (!USERNAME_REGEX.test(username)) {
      setError("Le pseudo doit contenir entre 3 et 30 caractères alphanumériques ou '_'.")
      return
    }

    setSaving(true)
    setError(null)
    try {
      const res = await fetch('/api/profile', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username }),
      })
      const json = await res.json().catch(() => null)

      if (!res.ok) {
        if (res.status === 409) {
          // Conflict: keep the current field value so the user can adjust it.
          setError('Ce pseudo est déjà utilisé.')
          return
        }
        throw new Error(json?.error ?? 'Impossible de mettre à jour votre profil.')
      }

      const p: Profile = json?.profile
      setProfile(p)
      setUsername(p?.username ?? username)
      setSuccess('Profil mis à jour avec succès.')
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Une erreur est survenue.')
    } finally {
      setSaving(false)
    }
  }

  return (
    <main className="min-h-screen bg-yoru-bg py-10">
      <div className="mx-auto max-w-2xl px-4 space-y-6">
        <h1 className="text-3xl font-bold text-white">Mon profil</h1>

        {loading ? (
          <div className="flex justify-center py-16"><Spinner size="lg" /></div>
        ) : profile ? (
          <div className="space-y-8">
            <section className="space-y-4 rounded-2xl bg-yoru-surface border border-white/10 p-6">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <p className="text-sm text-white/50">Pseudo</p>
                  <p className="text-lg font-semibold text-white">{profile.username ?? '—'}</p>
                </div>
                <Badge
                  label={profile.role === 'admin' ? 'ADMIN' : profile.role === 'user' ? 'UTILISATEUR' : (profile.role ?? 'inconnu')}
                  color={profile.role === 'admin' ? 'violet' : 'gray'}
                />
              </div>
              <div>
                <p className="text-sm text-white/50">Inscrit le</p>
                <p className="text-white">{formatDate(profile.created_at)}</p>
              </div>
            </section>

            <section className="space-y-4 rounded-2xl bg-yoru-surface border border-white/10 p-6">
              <h2 className="text-lg font-bold text-white">Modifier mon pseudo</h2>
              <form onSubmit={handleSubmit} className="space-y-4">
                <div>
                  <label htmlFor="username" className="mb-1 block text-sm text-white/70">
                    Pseudo (3 à 30 caractères : lettres, chiffres, _)
                  </label>
                  <input
                    id="username"
                    name="username"
                    type="text"
                    value={username}
                    onChange={e => { setUsername(e.target.value); setError(null); setSuccess(null) }}
                    className="w-full rounded-lg border border-white/10 bg-black/40 px-4 py-2 text-white focus:border-yoru-pink focus:outline-none"
                  />
                </div>
                {error && <p role="alert" className="text-sm text-red-400">{error}</p>}
                {success && <p role="status" className="text-sm text-green-400">{success}</p>}
                <button
                  type="submit"
                  disabled={saving}
                  className="rounded-lg bg-yoru-pink px-5 py-2 font-semibold text-white transition hover:bg-yoru-pink-light disabled:opacity-50"
                >
                  {saving ? 'Enregistrement...' : 'Enregistrer'}
                </button>
              </form>
            </section>
          </div>
        ) : (
          <ErrorMessage message="Profil introuvable. Connectez-vous puis réessayez." />
        )}
      </div>
    </main>
  )
}
