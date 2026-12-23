// Feature: yoru-anime-platform, Property 1
// Task 5.6 — Tenrai serialisation round-trip
// Property 1: Anime serialisation round-trip — Validates: Requirements 18.6

import { describe, it, expect } from 'vitest'
import * as fc from 'fast-check'
import type {
  TenraiAnime,
  TenraiTag,
  TenraiStudio,
} from '@/lib/tenrai/types'

// --- Shared arbitraries -----------------------------------------------------

const wordArb = fc
  .string({ minLength: 2, maxLength: 16 })
  .map((s) => s.replace(/\s/g, 'x'))

const tagArb: fc.Arbitrary<TenraiTag> = fc.record({
  mal_id: fc.integer({ min: 1, max: 100000 }),
  type: wordArb,
  name: wordArb,
  url: fc.webUrl(),
})

const studioArb: fc.Arbitrary<TenraiStudio> = fc.record({
  mal_id: fc.integer({ min: 1, max: 100000 }),
  type: wordArb,
  name: wordArb,
  url: fc.webUrl(),
})

const animeArb = fc.record({
  mal_id: fc.integer({ min: 1, max: 500000 }),
  url: fc.webUrl(),
  images: fc.record({
    jpg: fc.record({
      image_url: fc.webUrl(),
      small_image_url: fc.webUrl(),
      large_image_url: fc.webUrl(),
    }),
  }),
  trailer: fc.record({
    youtube_id: fc.option(wordArb),
    url: fc.option(fc.webUrl()),
    embed_url: fc.option(fc.webUrl()),
  }),
  approved: fc.boolean(),
  titles: fc.array(
    fc.record({ type: wordArb, title: wordArb }),
    { maxLength: 4 }
  ),
  title: wordArb,
  title_english: fc.option(wordArb),
  title_japanese: fc.option(wordArb),
  title_synonyms: fc.array(wordArb, { maxLength: 4 }),
  type: fc.option(
    fc.constantFrom(
      'TV',
      'Movie',
      'OVA',
      'ONA',
      'Special',
      'Music'
    ) as fc.Arbitrary<
      'TV' | 'Movie' | 'OVA' | 'ONA' | 'Special' | 'Music'
    >
  ),
  episodes: fc.option(fc.integer({ min: 0, max: 5000 })),
  status: fc.option(
    fc.constantFrom(
      'Finished Airing',
      'Currently Airing',
      'Not yet aired'
    ) as fc.Arbitrary<
      'Finished Airing' | 'Currently Airing' | 'Not yet aired'
    >
  ),
  airing: fc.boolean(),
  aired: fc.record({
    from: fc.option(fc.webUrl()),
    to: fc.option(fc.webUrl()),
    string: fc.option(wordArb),
  }),
  duration: fc.option(wordArb),
  score: fc.option(fc.float({ min: 0, max: 10, noNaN: true })),
  studios: fc.array(studioArb, { maxLength: 3 }),
  genres: fc.array(tagArb, { maxLength: 4 }),
  themes: fc.array(tagArb, { maxLength: 3 }),
  demographics: fc.array(tagArb, { maxLength: 3 }),
})

// The record above intentionally covers a representative subset of fields;
// the remaining required fields are filled with neutral, JSON-safe values.
const fullAnimeArb: fc.Arbitrary<TenraiAnime> = fc
  .record({
    base: animeArb,
    source: fc.option(wordArb),
    scored_by: fc.option(fc.integer({ min: 0, max: 3_000_000 })),
    rank: fc.option(fc.integer({ min: 1, max: 20000 })),
    popularity: fc.option(fc.integer({ min: 1, max: 20000 })),
    members: fc.option(fc.integer({ min: 0, max: 3_000_000 })),
    favorites: fc.option(fc.integer({ min: 0, max: 500000 })),
    synopsis: fc.option(wordArb),
    background: fc.option(wordArb),
    season: fc.option(
      fc.constantFrom('spring', 'summer', 'fall', 'winter') as fc.Arbitrary<
        'spring' | 'summer' | 'fall' | 'winter'
      >
    ),
    year: fc.option(fc.integer({ min: 1900, max: 2100 })),
    rating: fc.option(wordArb),
  })
  .map(({ base, ...rest }) =>
    ({
      ...base,
      ...rest,
      explicit_genres: [],
      producers: [],
      licensors: [],
      broadcast: {
        day: null,
        time: null,
        timezone: null,
        string: null,
      },
    } as unknown as TenraiAnime)
  )

describe('Property 1: Anime serialisation round-trip', () => {
  it('JSON.parse(JSON.stringify(anime)) deeply equals the original', () => {
    fc.assert(
      fc.property(fullAnimeArb, (anime) => {
        const parsed = JSON.parse(JSON.stringify(anime))
        expect(parsed).toEqual(anime)
      }),
      { numRuns: 100 }
    )
  })
})
