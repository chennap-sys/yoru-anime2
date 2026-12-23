// Feature: yoru-anime-platform, Property 2
// Tasks 5.9 + 5.13 (search portion) — Search_Service tests
// Property 2: Search results contain the query term — Validates: Requirements 2.1, 2.2

import { describe, it, expect } from 'vitest'
import * as fc from 'fast-check'
import type { TenraiAnime } from '@/lib/tenrai/types'
import { searchAnime, matchesQuery } from '@/lib/tenrai/search'

// --- Dataset builder --------------------------------------------------------

const wordArb = fc
  .string({ minLength: 2, maxLength: 12 })
  .map((s) => s.replace(/\s/g, 'x'))

function buildAnime(overrides: Partial<TenraiAnime>): TenraiAnime {
  return {
    mal_id: 1,
    url: 'https://api.tenrai.org/v1/anime/1',
    images: {
      jpg: {
        image_url: null,
        small_image_url: null,
        large_image_url: null,
      },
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
  title_english: fc.option(wordArb),
  title_japanese: fc.option(wordArb),
  title_synonyms: fc.array(wordArb, { maxLength: 3 }),
  titles: fc.array(fc.record({ type: wordArb, title: wordArb }), {
    maxLength: 3,
  }),
  genresNames: fc.array(wordArb, { maxLength: 3 }),
})

const datasetArb = fc
  .array(liteAnimeArb, { minLength: 1, maxLength: 8 })
  .map((rows) =>
    rows.map((row, index) =>
      buildAnime({
        mal_id: index + 1,
        title: row.title,
        title_english: row.title_english,
        title_japanese: row.title_japanese,
        title_synonyms: row.title_synonyms,
        titles: row.titles,
        genres: row.genresNames.map((name, gi) => ({
          mal_id: gi + 1,
          type: 'genre',
          name,
          url: 'https://api.tenrai.org/v1/genres',
        })),
      })
    )
  )

function titleFields(anime: TenraiAnime): string[] {
  return [
    anime.title,
    anime.title_english,
    anime.title_japanese,
    ...anime.title_synonyms,
    ...anime.titles.map((t) => t.title),
  ].filter((value): value is string => typeof value === 'string')
}

describe('Property 2: search results contain the query term', () => {
  it('every result matches the query in at least one title field (case-insensitive)', () => {
    fc.assert(
      fc.property(datasetArb, fc.option(fc.boolean(), { nil: null }), (dataset, flipCase) => {
        const candidates = dataset.flatMap(titleFields).filter((s) => s.trim().length >= 2)
        if (candidates.length === 0) return

        const original = candidates[0]
        const query = flipCase
          ? original.toUpperCase()
          : original
        const needle = query.toLowerCase().trim()

        const results = searchAnime(dataset, query)

        // Completeness: every anime that matches the needle is returned
        const expected = dataset.filter((anime) =>
          titleFields(anime).some((field) =>
            field.toLowerCase().includes(needle)
          )
        )
        expect(results.map((a) => a.mal_id)).toEqual(
          expected.map((a) => a.mal_id)
        )

        // Soundness: every returned item contains the query in a title field
        for (const anime of results) {
          expect(
            titleFields(anime).some((field) =>
              field.toLowerCase().includes(needle)
            )
          ).toBe(true)
        }
      }),
      { numRuns: 100 }
    )
  })
})

describe('Search_Service unit cases', () => {
  const anime = buildAnime({
    mal_id: 7,
    title: 'Yoru no Anime',
    title_english: 'Night Anime',
    title_japanese: '夜のアニメ',
    title_synonyms: ['Yoru Synonym'],
    titles: [
      { type: 'French', title: 'Anime Nocturne' },
      { type: 'Default', title: 'Yoru no Anime' },
    ],
  })
  const dataset = [anime, buildAnime({ mal_id: 8, title: 'Totally Unrelated' })]

  it('returns an empty array for queries shorter than 2 characters', () => {
    expect(searchAnime(dataset, 'a')).toEqual([])
    expect(searchAnime(dataset, '')).toEqual([])
    expect(matchesQuery(anime, 'a')).toBe(false)
  })

  it('returns an empty array when no title matches', () => {
    expect(searchAnime(dataset, 'zzznomatchzzz')).toEqual([])
  })

  it('matches the primary title field', () => {
    const results = searchAnime(dataset, 'yoru no')
    expect(results.map((a) => a.mal_id)).toEqual([7])
  })

  it('matches the English title field', () => {
    const results = searchAnime(dataset, 'night anime')
    expect(results.map((a) => a.mal_id)).toEqual([7])
  })

  it('matches the Japanese title field', () => {
    const results = searchAnime(dataset, '夜のアニメ')
    expect(results.map((a) => a.mal_id)).toEqual([7])
  })

  it('matches a title synonym', () => {
    const results = searchAnime(dataset, 'yoru synonym')
    expect(results.map((a) => a.mal_id)).toEqual([7])
  })

  it('matches an entry of the multi-title array (French title)', () => {
    const results = searchAnime(dataset, 'anime nocturne')
    expect(results.map((a) => a.mal_id)).toEqual([7])
  })

  it('matches case-insensitively', () => {
    const results = searchAnime(dataset, 'NIGHT ANIME')
    expect(results.map((a) => a.mal_id)).toEqual([7])
  })
})
