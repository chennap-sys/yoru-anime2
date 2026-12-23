// ============================================================
// YORU — Filter_Service
// Filtering by genre, year, status + sorting — AND semantics
// Requirements: 2.4, 2.5, 2.6, 2.7
// ============================================================

import type { TenraiAnime, CatalogueQuery } from './types'

/** Maps YORU status values to Tenrai API status strings */
const STATUS_MAP: Record<NonNullable<CatalogueQuery['status']>, TenraiAnime['status']> = {
  ongoing:  'Currently Airing',
  finished: 'Finished Airing',
  upcoming: 'Not yet aired',
  airing:   'Currently Airing',
  complete: 'Finished Airing',
}

/**
 * Applies genre, year, and status filters with AND semantics.
 * Any filter that is undefined/null is treated as "no restriction".
 */
export function filterAnime(
  animes: TenraiAnime[],
  filters: Pick<CatalogueQuery, 'genre' | 'year' | 'status'>
): TenraiAnime[] {
  const { genre, year, status } = filters

  return animes.filter(anime => {
    // Genre filter — matches if at least one genre name equals the filter value (case-insensitive)
    if (genre) {
      const hasGenre = anime.genres.some(g => g.name.toLowerCase() === genre.toLowerCase())
      if (!hasGenre) return false
    }

    // Year filter
    if (year !== undefined && year !== null) {
      if (anime.year !== year) return false
    }

    // Status filter
    if (status) {
      const tenraiStatus = STATUS_MAP[status]
      if (anime.status !== tenraiStatus) return false
    }

    return true
  })
}

/**
 * Sorts a list of TenraiAnime by the specified criterion.
 * Returns a new array — does not mutate the input.
 */
export function sortAnime(
  animes: TenraiAnime[],
  sort: CatalogueQuery['sort']
): TenraiAnime[] {
  const copy = [...animes]

  switch (sort) {
    case 'title':
      return copy.sort((a, b) => a.title.localeCompare(b.title))

    case 'popularity':
      // Lower popularity rank number = more popular; nulls go last
      return copy.sort((a, b) => {
        if (a.popularity === null && b.popularity === null) return 0
        if (a.popularity === null) return 1
        if (b.popularity === null) return -1
        return a.popularity - b.popularity
      })

    case 'rating':
      // Higher score = better; nulls go last
      return copy.sort((a, b) => {
        if (a.score === null && b.score === null) return 0
        if (a.score === null) return 1
        if (b.score === null) return -1
        return b.score - a.score
      })

    default:
      return copy
  }
}

/**
 * Applies both filtering and sorting in one pass.
 * Resetting all filters (passing empty {}) returns the full dataset.
 */
export function applyFiltersAndSort(
  animes: TenraiAnime[],
  query: CatalogueQuery
): TenraiAnime[] {
  const filtered = filterAnime(animes, {
    genre: query.genre,
    year: query.year,
    status: query.status,
  })
  return sortAnime(filtered, query.sort)
}
