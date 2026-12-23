'use client'
import { useState, useEffect, useRef } from 'react'
import Link from 'next/link'
import type { TenraiAnime } from '@/lib/tenrai/types'

export function SearchBar() {
  const [query, setQuery] = useState('')
  const [suggestions, setSuggestions] = useState<TenraiAnime[]>([])
  const [open, setOpen] = useState(false)
  const timeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null)

  useEffect(() => {
    if (query.length < 2) { setSuggestions([]); return }
    if (timeoutRef.current) clearTimeout(timeoutRef.current)
    timeoutRef.current = setTimeout(async () => {
      const res = await fetch(`/api/catalogue/search?q=${encodeURIComponent(query)}`)
      if (res.ok) { const json = await res.json(); setSuggestions(json.suggestions ?? []) }
    }, 300)
    return () => { if (timeoutRef.current) clearTimeout(timeoutRef.current) }
  }, [query])

  return (
    <div className="relative w-full max-w-md">
      <input type="search" value={query} onChange={e => { setQuery(e.target.value); setOpen(true) }} onFocus={() => setOpen(true)} onBlur={() => setTimeout(() => setOpen(false), 150)} placeholder="Rechercher un anime..." className="w-full bg-yoru-surface border border-white/10 rounded-full px-5 py-2 text-white placeholder:text-white/40 focus:outline-none focus:border-yoru-pink" aria-label="Rechercher" />
      {open && suggestions.length > 0 && (
        <ul className="absolute top-full left-0 right-0 mt-2 bg-yoru-surface border border-white/10 rounded-xl overflow-hidden z-30 shadow-xl">
          {suggestions.map(a => (
            <li key={a.mal_id}><Link href={`/anime/${a.mal_id}`} className="flex items-center gap-3 px-4 py-2 hover:bg-white/10 transition"><span className="text-white text-sm">{a.title}</span>{a.title_english && a.title_english !== a.title && <span className="text-white/40 text-xs">{a.title_english}</span>}</Link></li>
          ))}
        </ul>
      )}
    </div>
  )
}
