'use client'
// ============================================================
// YORU — Client-side global error logger
// Requirements: 16.4
// ============================================================

import { useEffect } from 'react'

async function logError(message: string): Promise<void> {
  try {
    await fetch('/api/client-errors', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ message }),
    })
  } catch {
    // Best-effort logging: never surface or propagate the failure.
  }
}

export function ErrorLogger(): null {
  useEffect(() => {
    function handleError(event: ErrorEvent): void {
      const message = event.message ?? 'Unknown client error'
      void logError(message)
    }

    function handleRejection(event: PromiseRejectionEvent): void {
      const reason = event.reason
      const message =
        typeof reason === 'string'
          ? reason
          : reason instanceof Error
            ? reason.message
            : 'Unhandled promise rejection'
      void logError(message)
    }

    window.addEventListener('error', handleError)
    window.addEventListener('unhandledrejection', handleRejection)

    return () => {
      window.removeEventListener('error', handleError)
      window.removeEventListener('unhandledrejection', handleRejection)
    }
  }, [])

  return null
}
