import { Badge } from '@/components/ui/Badge'
const STATUS_CONFIG: Record<string, { label: string; color: 'green' | 'gray' | 'pink' | 'violet' | 'yellow' | 'red' }> = {
  watching:     { label: 'En cours', color: 'green' },
  completed:    { label: 'Terminé', color: 'violet' },
  plan_to_watch:{ label: 'À regarder', color: 'yellow' },
  on_hold:      { label: 'En pause', color: 'gray' },
  dropped:      { label: 'Abandonné', color: 'red' },
}
export function StatusBadge({ status }: { status: string }) {
  const cfg = STATUS_CONFIG[status] ?? { label: status, color: 'gray' as const }
  return <Badge label={cfg.label} color={cfg.color} />
}
