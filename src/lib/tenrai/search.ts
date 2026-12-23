// ============================================================
// YORU — Search_Service
// Multi-language title matching (FR, EN, JA), case-insensitive
// Requirements: 2.1, 2.2, 2.3
// ============================================================

import type { TenraiAnime } from './types'

/**
 * Returns true if the anime title (in any supported language) contains the query.
 * Matches against: primary title, English title, Japanese title, and the
 * multi-title array (which may include French titles tagged 'French').
 */
export function matchesQuery(anime: TenraiAnime, query: string): boolean {
  const q = query.toLowerCase().trim()
  if (q.length < 2) return false

  const candidates: (string | null | undefined)[] = [
    anime.title,
    anime.title_english,
    anime.title_japanese,
    ...anime.title_synonyms,
    ...anime.titles.map(t => t.title),
  ]

  return candidates.some(c => c?.toLowerCase().includes(q))
}

/**
 * Filters a dataset of TenraiAnime objects by a search query.
 * Returns an empty array when no titles match — never fabricates results.
 */
export function searchAnime(animes: TenraiAnime[], query: string): TenraiAnime[] {
  if (!query || query.trim().length < 2) return []
  return animes.filter(anime => matchesQuery(anime, query))
}
