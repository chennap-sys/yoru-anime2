interface BadgeProps { label: string; color?: 'pink' | 'violet' | 'green' | 'yellow' | 'red' | 'gray' }
export function Badge({ label, color = 'gray' }: BadgeProps) {
  const colors = { pink: 'bg-yoru-pink/20 text-yoru-pink', violet: 'bg-yoru-violet/20 text-yoru-violet-light', green: 'bg-green-500/20 text-green-400', yellow: 'bg-yellow-500/20 text-yellow-400', red: 'bg-red-500/20 text-red-400', gray: 'bg-white/10 text-white/60' }
  return <span className={`inline-block px-2 py-0.5 rounded-full text-xs font-medium ${colors[color]}`}>{label}</span>
}
