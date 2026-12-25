// ============================================================
// YORU — Page statut : compte en attente de validation
// ============================================================

import Link from 'next/link'

export default function PendingApprovalPage() {
  return (
    <main className="min-h-screen bg-yoru-bg flex items-center justify-center px-4">
      <div className="max-w-md w-full text-center space-y-6">
        <p className="text-2xl font-black tracking-widest text-yoru-violet-light">YORU</p>

        <div className="text-6xl">⏳</div>

        <div className="space-y-2">
          <h1 className="text-2xl font-bold text-white">Compte en cours de validation</h1>
          <p className="text-white/60 leading-relaxed">
            Votre demande d&apos;accès est en attente de validation par l&apos;administrateur.
            Vous recevrez l&apos;accès dès qu&apos;elle sera approuvée.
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
