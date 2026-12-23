'use client'
import { useState, FormEvent } from 'react'
import { useRouter, useSearchParams } from 'next/navigation'
import Link from 'next/link'
import { createBrowserClient } from '@/lib/supabase/browser'

function pseudoToEmail(pseudo: string): string {
  return `${pseudo.toLowerCase().replace(/[^a-z0-9_]/g, '_')}@yoru-platform.com`
}

export default function LoginForm() {
  const router = useRouter()
  const searchParams = useSearchParams()
  const [pseudo, setPseudo] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [loading, setLoading] = useState(false)

  async function handleSubmit(e: FormEvent) {
    e.preventDefault()
    setLoading(true)
    setError(null)
    const supabase = createBrowserClient()
    const email = pseudoToEmail(pseudo)
    const { error: authError } = await supabase.auth.signInWithPassword({ email, password })
    if (authError) {
      setError('Pseudo ou mot de passe incorrect.')
      setLoading(false)
      return
    }
    const redirect = searchParams.get('redirect') ?? '/'
    // Rechargement complet pour que la navbar détecte la session
    window.location.href = redirect
  }

  return (
    <main className="min-h-screen bg-yoru-bg flex items-center justify-center p-4">
      <div className="w-full max-w-md bg-yoru-surface rounded-2xl p-8 space-y-6">
        {/* Logo */}
        <div className="text-center">
          <h1 className="text-3xl font-black text-white">夜 <span className="text-yoru-pink">YORU</span></h1>
          <p className="text-white/50 text-sm mt-1">Connexion</p>
        </div>

        {error && <p role="alert" className="text-red-400 text-sm text-center">{error}</p>}

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label htmlFor="pseudo" className="block text-sm text-white/70 mb-1">Pseudo</label>
            <input
              id="pseudo"
              type="text"
              required
              placeholder="MonPseudo123"
              value={pseudo}
              onChange={e => setPseudo(e.target.value)}
              className="w-full bg-black/40 border border-white/10 rounded-lg px-4 py-2 text-white placeholder:text-white/30 focus:outline-none focus:border-yoru-pink"
            />
          </div>
          <div>
            <label htmlFor="password" className="block text-sm text-white/70 mb-1">Mot de passe</label>
            <input
              id="password"
              type="password"
              required
              value={password}
              onChange={e => setPassword(e.target.value)}
              className="w-full bg-black/40 border border-white/10 rounded-lg px-4 py-2 text-white placeholder:text-white/30 focus:outline-none focus:border-yoru-pink"
            />
          </div>
          <button
            type="submit"
            disabled={loading}
            className="w-full bg-yoru-pink hover:bg-yoru-pink-light disabled:opacity-50 text-white font-semibold py-2 rounded-lg transition"
          >
            {loading ? 'Connexion...' : 'Se connecter'}
          </button>
        </form>

        <p className="text-center text-white/50 text-sm">
          Pas encore de compte ?{' '}
          <Link href="/register" className="text-yoru-pink hover:underline">S&apos;inscrire</Link>
        </p>
      </div>
    </main>
  )
}
