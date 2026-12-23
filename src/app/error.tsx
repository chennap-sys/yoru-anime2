'use client'
// ============================================================
// YORU — App Router error boundary
// Requirements: 15.4, 16.3
// ============================================================

export default function AppError({
  error,
  reset,
}: {
  error: Error & { digest?: string }
  reset: () => void
}) {
  console.error(error.message)

  return (
    <main className="flex min-h-screen items-center justify-center bg-yoru-bg px-4">
      <div className="w-full max-w-md space-y-6 rounded-2xl border border-white/10 bg-yoru-surface p-8 text-center">
        <p className="text-sm uppercase tracking-widest text-yoru-violet-light">YORU</p>
        <h1 className="text-2xl font-bold text-white">Une erreur est survenue</h1>
        <p className="text-sm text-white/60">
          Veuillez réessayer. Si le problème persiste, l&apos;équipe YORU a été notifiée.
        </p>
        <button
          onClick={reset}
          className="mx-auto block rounded-lg bg-yoru-pink px-4 py-2 font-semibold text-white transition hover:bg-yoru-pink-light"
        >
          Réessayer
        </button>
      </div>
    </main>
  )
}
