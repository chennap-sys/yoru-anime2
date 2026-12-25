// ============================================================
// YORU — Page statut : compte suspendu
// ============================================================

import Link from 'next/link'

export default function SuspendedPage() {
  return (
    <main className="min-h-screen bg-yoru-bg flex items-center justify-center px-4">
      <div className="max-w-md w-full text-center space-y-6">
        <p className="text-2xl font-black tracking-widest text-yoru-violet-light">YORU</p>

        <div className="text-6xl">🚫</div>

        <div className="space-y-2">
          <h1 className="text-2xl font-bold text-white">Compte suspendu</h1>
          <p className="text-white/60 leading-relaxed">
            Votre compte a été désactivé par l&apos;administrateur. Pour plus d&apos;informations,
            contactez le support.
          </p>
        </div>

        <Link
          href="/"
          className="inline-block text-sm text-yoru-pink hover:text-white transition-colors"
        >
          ← Retour à l&apos;accueil
        </Link>
      </div>
    </main>
  )
}
