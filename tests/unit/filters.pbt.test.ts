// Feature: yoru-anime-platform, Property 3
// Feature: yoru-anime-platform, Property 8
// Tasks 5.11, 5.12 + 5.13 (filter/sort portion) — Filter_Service tests
// Property 3: Filter AND semantics — Validates: Requirements 2.4, 2.6
// Property 8: Filter reset restores full catalogue — Validates: Requirements 2.7

import { describe, it, expect } from 'vitest'
import * as fc from 'fast-check'
import type { TenraiAnime, CatalogueQuery } from '@/lib/tenrai/types'
import {
  filterAnime,
  sortAnime,
  applyFiltersAndSort,
} from '@/lib/tenrai/filters'

// --- Dataset builder --------------------------------------------------------

const wordArb = fc
  .string({ minLength: 2, maxLength: 12 })
  .map((s) => s.replace(/\s/g, 'x'))

const TENRAI_STATUSES = [
  'Finished Airing',
  'Currently Airing',
  'Not yet aired',
] as const
const YORU_STATUSES = ['ongoing', 'finished', 'upcoming'] as const

function tenraiToYoru(status: string): (typeof YORU_STATUSES)[number] {
  switch (status) {
    case 'Currently Airing':
      return 'ongoing'
    case 'Not yet aired':
      return 'upcoming'
    default:
      return 'finished'
  }
}

function buildAnime(overrides: Partial<TenraiAnime>): TenraiAnime {
  return {
    mal_id: 1,
    url: 'https://api.tenrai.org/v1/anime/1',
    images: {
      jpg: { image_url: null, small_image_url: null, large_image_url: null },
    },
    trailer: { youtube_id: null, url: null, embed_url: null },
    approved: true,
    titles: [{ type: 'Default', title: 'Title' }],
    title: 'Title',
    title_english: null,
    title_japanese: null,
    title_synonyms: [],
    type: 'TV',
    source: null,
    episodes: 12,
    status: 'Finished Airing',
    airing: false,
    aired: { from: null, to: null, string: null },
    duration: null,
    rating: null,
    score: null,
    scored_by: null,
    rank: null,
    popularity: null,
    members: null,
    favorites: null,
    synopsis: null,
    background: null,
    season: null,
    year: null,
    broadcast: { day: null, time: null, timezone: null, string: null },
    producers: [],
    licensors: [],
    studios: [],
    genres: [],
    explicit_genres: [],
    themes: [],
    demographics: [],
    ...overrides,
  }
}

const liteAnimeArb = fc.record({
  title: wordArb,
  genresNames: fc.array(wordArb, { maxLength: 3 }),
  year: fc.option(fc.integer({ min: 1960, max: 2030 })),
  status: fc.option(
    fc.constantFrom(...TENRAI_STATUSES) as fc.Arbitrary<
      (typeof TENRAI_STATUSES)[number]
    >
  ),
  popularity: fc.option(fc.integer({ min: 1, max: 5000 })),
  score: fc.option(fc.float({ min: 0, max: 10, noNaN: true })),
})

const datasetArb = fc
  .array(liteAnimeArb, { minLength: 0, maxLength: 10 })
  .map((rows) =>
    rows.map((row, index) =>
      buildAnime({
        mal_id: index + 1,
        title: row.title,
        year: row.year,
        status: row.status,
        popularity: row.popularity,
        score: row.score,
        genres: row.genresNames.map((name, gi) => ({
          mal_id: gi + 1,
          type: 'genre',
          name,
          url: 'https://api.tenrai.org/v1/genres',
        })),
      })
    )
  )

function satisfiesActiveFilters(
  anime: TenraiAnime,
  filters: Pick<CatalogueQuery, 'genre' | 'year' | 'status'>
): boolean {
  if (filters.genre) {
    const ok = anime.genres.some(
      (g) => g.name.toLowerCase() === filters.genre!.toLowerCase()
    )
    if (!ok) return false
  }
  if (filters.year !== undefined && filters.year !== null) {
    if (anime.year !== filters.year) return false
  }
  if (filters.status) {
    const expected =
      filters.status === 'ongoing'
        ? 'Currently Airing'
        : filters.status === 'upcoming'
          ? 'Not yet aired'
          : 'Finished Airing'
    if (anime.status !== expected) return false
  }
  return true
}

// --- Property 3: AND semantics ----------------------------------------------

describe('Property 3: Filter AND semantics', () => {
  it('every returned item satisfies all active filters, and only those items are returned', () => {
    fc.assert(
      fc.property(
        datasetArb,
        fc.option(wordArb),
        fc.option(fc.integer({ min: 1950, max: 2040 })),
        fc.option(
          fc.constantFrom(...YORU_STATUSES) as fc.Arbitrary<
            (typeof YORU_STATUSES)[number]
          >
        ),
        (dataset, genre, year, status) => {
          const filters = {
            genre: genre ?? undefined,
            year: year ?? undefined,
            status: status ?? undefined,
          }
          const results = filterAnime(dataset, filters)

          // Soundness: every returned item satisfies every active filter
          for (const anime of results) {
            expect(satisfiesActiveFilters(anime, filters)).toBe(true)
          }

          // Completeness: every dataset item satisfying the filters is returned
          const expectedIds = dataset
            .filter((anime) => satisfiesActiveFilters(anime, filters))
            .map((anime) => anime.mal_id)
          expect(results.map((a) => a.mal_id)).toEqual(expectedIds)
        }
      ),
      { numRuns: 100 }
    )
  })

  it('an anime matching genre + year + status simultaneously is returned by the combined filter', () => {
    fc.assert(
      fc.property(datasetArb.filter((rows) => rows.length > 0), (dataset) => {
        const target = dataset[0]
        const filters = {
          genre: target.genres[0]?.name,
          year: target.year ?? undefined,
          status:
            target.status === null ? undefined : tenraiToYoru(target.status),
        }
        // Only meaningful when the target actually has a genre to filter on
        if (filters.genre === undefined) return

        const results = filterAnime(dataset, filters)
        expect(results.some((a) => a.mal_id === target.mal_id)).toBe(true)
      }),
      { numRuns: 100 }
    )
  })
})

// --- Property 8: reset restores full catalogue -------------------------------

describe('Property 8: Filter reset restores full catalogue', () => {
  it('reset returns every dataset item exactly once and is a superset of any filtered set', () => {
    fc.assert(
      fc.property(
        datasetArb,
        fc.option(wordArb),
        fc.option(fc.integer({ min: 1950, max: 2040 })),
        fc.option(
          fc.constantFrom(...YORU_STATUSES) as fc.Arbitrary<
            (typeof YORU_STATUSES)[number]
          >
        ),
        fc.constantFrom(...(['title', 'popularity', 'rating'] as const)),
        (dataset, genre, year, status, sort) => {
          const query: CatalogueQuery = {
            genre: genre ?? undefined,
            year: year ?? undefined,
            status: status ?? undefined,
            sort,
          }

          const filtered = applyFiltersAndSort(dataset, query)
          const reset = applyFiltersAndSort(dataset, {})

          // Reset yields the full dataset (same cardinality, same ids)
          expect(reset).toHaveLength(dataset.length)
          expect(new Set(reset.map((a) => a.mal_id)).size).toBe(dataset.length)
          expect(new Set(reset.map((a) => a.mal_id))).toEqual(
            new Set(dataset.map((a) => a.mal_id))
          )

          // Reset is a superset of the filtered result set
          const resetIds = new Set(reset.map((a) => a.mal_id))
          for (const anime of filtered) {
            expect(resetIds.has(anime.mal_id)).toBe(true)
          }
        }
      ),
      { numRuns: 100 }
    )
  })
})

// --- Unit cases --------------------------------------------------------------

describe('Filter_Service unit cases', () => {
  const dataset: TenraiAnime[] = [
    buildAnime({
      mal_id: 1,
      title: 'Bakemono',
      genres: [
        { mal_id: 1, type: 'genre', name: 'Action', url: 'u' },
        { mal_id: 2, type: 'genre', name: 'Romance', url: 'u' },
      ],
      year: 2020,
      status: 'Finished Airing',
      popularity: 40,
      score: 8.5,
    }),
    buildAnime({
      mal_id: 2,
      title: 'Afterschool',
      genres: [{ mal_id: 1, type: 'genre', name: 'Romance', url: 'u' }],
      year: 2020,
      status: 'Currently Airing',
      popularity: 10,
      score: null,
    }),
    buildAnime({
      mal_id: 3,
      title: 'Cosmonaut',
      genres: [],
      year: 2019,
      status: 'Finished Airing',
      popularity: null,
      score: 9.1,
    }),
  ]

  it('filters by genre (case-insensitive)', () => {
    const results = filterAnime(dataset, { genre: 'romance' })
    expect(results.map((a) => a.mal_id)).toEqual([1, 2])
  })

  it('filters by year', () => {
    const results = filterAnime(dataset, { year: 2019 })
    expect(results.map((a) => a.mal_id)).toEqual([3])
  })

  it('filters by status', () => {
    const results = filterAnime(dataset, { status: 'finished' })
    expect(results.map((a) => a.mal_id)).toEqual([1, 3])
  })

  it('combines two filters with AND semantics', () => {
    const results = filterAnime(dataset, { year: 2020, status: 'finished' })
    expect(results.map((a) => a.mal_id)).toEqual([1])
  })

  it('sorts alphabetically by title', () => {
    const sorted = sortAnime(dataset, 'title')
    expect(sorted.map((a) => a.title)).toEqual([
      'Afterschool',
      'Bakemono',
      'Cosmonaut',
    ])
  })

  it('sorts by ascending popularity with nulls last', () => {
    const sorted = sortAnime(dataset, 'popularity')
    expect(sorted.map((a) => a.popularity)).toEqual([10, 40, null])
  })

  it('sorts by descending rating with nulls last', () => {
    const sorted = sortAnime(dataset, 'rating')
    expect(sorted.map((a) => a.score)).toEqual([9.1, 8.5, null])
  })

  it('resetting all filters returns the full dataset', () => {
    const reset = applyFiltersAndSort(dataset, {})
    expect(reset.map((a) => a.mal_id)).toEqual([1, 2, 3])
  })
})
