'use client'
import { useState, FormEvent } from 'react'
import { useRouter } from 'next/navigation'
import Link from 'next/link'
import { createBrowserClient } from '@/lib/supabase/browser'

// Génère un email fictif interne à partir du pseudo — l'utilisateur ne le voit jamais
function pseudoToEmail(pseudo: string): string {
  return `${pseudo.toLowerCase().replace(/[^a-z0-9_]/g, '_')}@yoru-platform.com`
}

export default function RegisterPage() {
  const router = useRouter()
  const [pseudo, setPseudo] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [loading, setLoading] = useState(false)

  async function handleSubmit(e: FormEvent) {
    e.preventDefault()
    if (!/^[a-zA-Z0-9_]{3,30}$/.test(pseudo)) {
      setError('Le pseudo doit contenir entre 3 et 30 caractères (lettres, chiffres, _).')
      return
    }
    if (password.length < 8) {
      setError('Le mot de passe doit contenir au moins 8 caractères.')
      return
    }
    setLoading(true)
    setError(null)
    const supabase = createBrowserClient()
    const email = pseudoToEmail(pseudo)

    const { error: authError } = await supabase.auth.signUp({
      email,
      password,
      options: { data: { username: pseudo } },
    })

    if (authError) {
      if (authError.message.toLowerCase().includes('already') || authError.status === 422) {
        setError('Ce pseudo est déjà utilisé.')
      } else if (authError.message.toLowerCase().includes('signup') || authError.message.toLowerCase().includes('not allowed')) {
        setError('Les inscriptions sont temporairement désactivées. Contactez l\'administrateur.')
      } else {
        setError(`Erreur : ${authError.message}`)
      }
      setLoading(false)
      return
    }

    router.push('/?registered=1')
  }

  return (
    <main className="min-h-screen bg-yoru-bg flex items-center justify-center p-4">
      <div className="w-full max-w-md bg-yoru-surface rounded-2xl p-8 space-y-6">
        {/* Logo */}
        <div className="text-center">
          <h1 className="text-3xl font-black text-white">夜 <span className="text-yoru-pink">YORU</span></h1>
          <p className="text-white/50 text-sm mt-1">Créer un compte</p>
        </div>

        {error && <p role="alert" className="text-red-400 text-sm text-center">{error}</p>}

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label htmlFor="pseudo" className="block text-sm text-white/70 mb-1">Pseudo</label>
            <input
              id="pseudo"
              type="text"
              required
              minLength={3}
              maxLength={30}
              pattern="^[a-zA-Z0-9_]+$"
              placeholder="MonPseudo123"
              value={pseudo}
              onChange={e => setPseudo(e.target.value)}
              className="w-full bg-black/40 border border-white/10 rounded-lg px-4 py-2 text-white placeholder:text-white/30 focus:outline-none focus:border-yoru-pink"
            />
            <p className="text-white/30 text-xs mt-1">3–30 caractères : lettres, chiffres, _</p>
          </div>
          <div>
            <label htmlFor="password" className="block text-sm text-white/70 mb-1">Mot de passe</label>
            <input
              id="password"
              type="password"
              required
              minLength={8}
              placeholder="8 caractères minimum"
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
            {loading ? 'Création...' : 'Créer mon compte'}
          </button>
        </form>

        <p className="text-center text-white/50 text-sm">
          Déjà un compte ?{' '}
          <Link href="/login" className="text-yoru-pink hover:underline">Se connecter</Link>
        </p>
      </div>
    </main>
  )
}
