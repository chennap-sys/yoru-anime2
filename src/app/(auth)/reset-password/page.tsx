'use client'
// Requirements: 7.4
import { useState, FormEvent } from 'react'
import Link from 'next/link'
import { createBrowserClient } from '@/lib/supabase/browser'

export default function ResetPasswordPage() {
  const [email, setEmail] = useState('')
  const [sent, setSent] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [loading, setLoading] = useState(false)

  async function handleSubmit(e: FormEvent) {
    e.preventDefault()
    setLoading(true); setError(null)
    const supabase = createBrowserClient()
    const { error: authError } = await supabase.auth.resetPasswordForEmail(email, {
      redirectTo: `${process.env.NEXT_PUBLIC_APP_URL}/update-password`,
    })
    if (authError) { setError('Une erreur est survenue. Réessayez.'); setLoading(false); return }
    setSent(true); setLoading(false)
  }

  return (
    <main className="min-h-screen bg-yoru-bg flex items-center justify-center p-4">
      <div className="w-full max-w-md bg-yoru-surface rounded-2xl p-8 space-y-6">
        <h1 className="text-2xl font-bold text-white text-center">Mot de passe oublié</h1>
        {sent ? (
          <p className="text-green-400 text-center">Un lien de réinitialisation a été envoyé à <strong>{email}</strong>.</p>
        ) : (
          <>
            {error && <p role="alert" className="text-red-400 text-sm text-center">{error}</p>}
            <form onSubmit={handleSubmit} className="space-y-4">
              <div>
                <label htmlFor="email" className="block text-sm text-white/70 mb-1">Email</label>
                <input id="email" type="email" required value={email} onChange={e => setEmail(e.target.value)} className="w-full bg-black/40 border border-white/10 rounded-lg px-4 py-2 text-white focus:outline-none focus:border-yoru-pink" />
              </div>
              <button type="submit" disabled={loading} className="w-full bg-yoru-pink hover:bg-yoru-pink-light disabled:opacity-50 text-white font-semibold py-2 rounded-lg transition">
                {loading ? 'Envoi...' : 'Envoyer le lien'}
              </button>
            </form>
          </>
        )}
        <p className="text-center text-white/50 text-sm">
          <Link href="/login" className="text-yoru-pink hover:underline">Retour à la connexion</Link>
        </p>
      </div>
    </main>
  )
}
