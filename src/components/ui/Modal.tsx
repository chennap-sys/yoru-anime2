'use client'
import { useEffect } from 'react'

interface ModalProps { title: string; children: React.ReactNode; onClose: () => void; open: boolean }
export function Modal({ title, children, onClose, open }: ModalProps) {
  useEffect(() => {
    if (!open) return
    const handler = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose() }
    document.addEventListener('keydown', handler)
    return () => document.removeEventListener('keydown', handler)
  }, [open, onClose])
  if (!open) return null
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4" onClick={onClose}>
      <div className="bg-yoru-surface rounded-2xl max-w-md w-full p-6 space-y-4" onClick={e => e.stopPropagation()}>
        <div className="flex items-center justify-between"><h2 className="text-lg font-bold text-white">{title}</h2><button onClick={onClose} className="text-white/50 hover:text-white" aria-label="Fermer">✕</button></div>
        {children}
      </div>
    </div>
  )
}
