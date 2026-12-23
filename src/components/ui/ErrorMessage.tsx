interface ErrorMessageProps { message: string }
export function ErrorMessage({ message }: ErrorMessageProps) {
  return (
    <div role="alert" className="flex items-center gap-2 rounded-lg bg-red-500/10 border border-red-500/30 px-4 py-3 text-red-400 text-sm">
      <span>⚠</span> <span>{message}</span>
    </div>
  )
}
