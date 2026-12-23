'use client'
import { Modal } from '@/components/ui/Modal'
import { Button } from '@/components/ui/Button'

interface ConfirmModalProps { open: boolean; title: string; message: string; onConfirm: () => void; onClose: () => void; loading?: boolean }
export function ConfirmModal({ open, title, message, onConfirm, onClose, loading }: ConfirmModalProps) {
  return (
    <Modal open={open} title={title} onClose={onClose}>
      <p className="text-white/70 text-sm">{message}</p>
      <div className="flex gap-3 justify-end pt-2">
        <Button variant="secondary" onClick={onClose} disabled={loading}>Annuler</Button>
        <Button variant="danger" onClick={onConfirm} disabled={loading}>{loading ? 'Suppression...' : 'Confirmer'}</Button>
      </div>
    </Modal>
  )
}
