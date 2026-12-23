'use client'
// ============================================================
// YORU — Reusable React class Error Boundary
// Requirements: 16.3
// ============================================================

import { Component, type ErrorInfo, type ReactNode } from 'react'

interface ErrorBoundaryProps {
  children: ReactNode
  fallback?: ReactNode
}

interface ErrorBoundaryState {
  hasError: boolean
}

export class ErrorBoundary extends Component<ErrorBoundaryProps, ErrorBoundaryState> {
  constructor(props: ErrorBoundaryProps) {
    super(props)
    this.state = { hasError: false }
  }

  static getDerivedStateFromError(): ErrorBoundaryState {
    return { hasError: true }
  }

  componentDidCatch(error: Error, errorInfo: ErrorInfo): void {
    console.error('[YORU ErrorBoundary]', error.message, errorInfo.componentStack)
  }

  render(): ReactNode {
    if (!this.state.hasError) return this.props.children
    if (this.props.fallback !== undefined) return this.props.fallback

    return (
      <section className="rounded-2xl border border-red-500/30 bg-yoru-surface p-6 text-center">
        <h2 className="text-lg font-bold text-white">Une erreur est survenue</h2>
        <p className="mt-2 text-sm text-white/60">
          Cette section n&apos;a pas pu être affichée. Le reste de la page reste utilisable.
        </p>
      </section>
    )
  }
}
