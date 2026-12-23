'use client'
// ============================================================
// YORU — Global error boundary (replaces root layout on crash)
// Requirements: 15.4, 16.3
// ============================================================

export default function GlobalError({
  error,
  reset,
}: {
  error: Error & { digest?: string }
  reset: () => void
}) {
  console.error(error.message)

  return (
    <html lang="fr">
      <body style={{ backgroundColor: '#000', color: '#fff', fontFamily: 'system-ui, sans-serif' }}>
        <div style={{ minHeight: '100vh', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '1rem' }}>
          <div style={{ maxWidth: '28rem', textAlign: 'center' }}>
            <h1 style={{ fontSize: '1.5rem', fontWeight: 700, marginBottom: '0.5rem' }}>Une erreur est survenue</h1>
            <p style={{ color: 'rgba(255,255,255,0.6)', marginBottom: '1.5rem' }}>
              Une erreur inattendue a interrompu YORU. Veuillez réessayer.
            </p>
            <button
              onClick={reset}
              style={{ backgroundColor: '#ec4899', color: '#fff', fontWeight: 600, border: 'none', borderRadius: '0.5rem', padding: '0.5rem 1rem', cursor: 'pointer' }}
            >
              Réessayer
            </button>
          </div>
        </div>
      </body>
    </html>
  )
}
