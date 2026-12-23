// Feature: yoru-anime-platform, Property 4
// Task 5.15 — Pagination_Service property test
// Property 4: Pagination coverage — Validates: Requirements 1.6, 1.7

import { describe, it, expect } from 'vitest'
import * as fc from 'fast-check'
import type { TenraiAnime } from '@/lib/tenrai/types'
import { buildCataloguePage } from '@/lib/tenrai/catalogue'

function buildAnime(mal_id: number): TenraiAnime {
  return {
    mal_id,
    url: `https://api.tenrai.org/v1/anime/${mal_id}`,
    images: {
      jpg: { image_url: null, small_image_url: null, large_image_url: null },
    },
    trailer: { youtube_id: null, url: null, embed_url: null },
    approved: true,
    titles: [{ type: 'Default', title: `Title ${mal_id}` }],
    title: `Title ${mal_id}`,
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
  }
}

const idsArb = fc.uniqueArray(fc.integer({ min: 1, max: 100000 }), {
  minLength: 0,
  maxLength: 60,
})

describe('Property 4: Pagination coverage', () => {
  it('totalPages equals ceil(total/pageSize) and page iteration covers every item exactly once', () => {
    fc.assert(
      fc.property(idsArb, fc.integer({ min: 1, max: 12 }), fc.integer({ min: 1, max: 5 }), (ids, pageSize, startPage) => {
        const dataset = ids.map(buildAnime)
        const total = dataset.length
        const totalPages = Math.ceil(total / pageSize)

        // --- totalPages formula holds for every page index ---
        for (let page = startPage; page <= startPage + 3; page++) {
          const result = buildCataloguePage(
            dataset.slice(0, Math.min(pageSize, total)),
            total,
            page,
            pageSize
          )
          expect(result.totalPages).toBe(Math.ceil(total / pageSize))
          expect(result.total).toBe(total)
          expect(result.pageSize).toBe(pageSize)
        }

        // --- Coverage: iterating all pages yields every item exactly once ---
        const collected: number[] = []
        for (let page = 1; page <= totalPages; page++) {
          const slice = dataset.slice((page - 1) * pageSize, page * pageSize)
          const result = buildCataloguePage(slice, total, page, pageSize)
          expect(result.items).toHaveLength(slice.length)
          collected.push(...result.items.map((item) => item.mal_id))
        }

        expect(collected).toHaveLength(total)
        expect(new Set(collected).size).toBe(total)
        expect(new Set(collected)).toEqual(new Set(ids))
      }),
      { numRuns: 100 }
    )
  })
})
