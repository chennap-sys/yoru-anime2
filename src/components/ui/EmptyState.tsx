interface EmptyStateProps { title: string; description?: string }
export function EmptyState({ title, description }: EmptyStateProps) {
  return (
    <div className="flex flex-col items-center justify-center py-20 text-center space-y-3">
      <div className="text-5xl">🌙</div>
      <h3 className="text-lg font-semibold text-white">{title}</h3>
      {description && <p className="text-white/50 text-sm max-w-sm">{description}</p>}
    </div>
  )
}
