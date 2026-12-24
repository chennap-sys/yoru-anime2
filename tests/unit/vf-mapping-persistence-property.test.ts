// Feature: yoru-anime-platform, Property 13: Provider mapping persistence prevents re-scraping
// Task 18.11 — property test for provider_mappings persistence across sync runs
// **Validates: Requirements 19.3**

import { beforeAll, afterEach, describe, expect, it } from 'vitest'
import * as fc from 'fast-check'
import {
  syncAnimeVfSources,
  type AnimeSamaApiAdapter,
  type SupabaseClientLike,
  type SyncOptions,
  type SyncResult,
  type ZeroMapperAdapter,
} from '@/lib/vfsources/sync'
import type {
  IngestEpisodeBatch,
  IngestOptions,
  IngestSummary,
} from '@/lib/vfsources/ingest'
import { ZERO_MAPPER_PROVIDER } from '@/lib/vfsources/zeroMapper'
import { ANIMESAMA_API_PROVIDER } from '@/lib/vfsources/animesamaApi'
import type {
  ProviderLanguage,
  ProviderResult,
  ProviderSeasonInfo,
} from '@/lib/vfsources/types'

// --- In-memory fake SupabaseClientLike --------------------------------------

type Row = Record<string, unknown>

interface Filter {
  column: string
  op: 'eq' | 'in'
  value: unknown
}

interface FakeDbSeed {
  anime: Row
  seasons: Row[]
  episodes: Row[]
}

/**
 * Structural fake of the `SupabaseClientLike` port used by sync.ts.
 * Holds the `anime`, `seasons`, `episodes` and `provider_mappings`
 * tables in memory, persists across calls, honours the upsert
 * semantics sync.ts relies on (one row per (anime_id, season_id,
 * provider) key, later upserts refresh status/last_synced_at without
 * inserting duplicates), and records how many mapping rows were ever
 * inserted per conflict key.
 */
function createFakeSyncDb(seed: FakeDbSeed) {
  const tables: Record<string, Row[]> = {
    anime: [seed.anime],
    seasons: [...seed.seasons],
    episodes: [...seed.episodes],
    provider_mappings: [],
  }

  let nextMappingId = 1
  let fromCallCount = 0
  const mappingInsertCounts = new Map<string, number>()
  const mappingStatusUpdates: Array<{ values: Row; filters: Filter[] }> = []

  const rowMatches = (row: Row, filters: Filter[]): boolean =>
    filters.every(filter =>
      filter.op === 'eq'
        ? (row[filter.column] ?? null) === (filter.value ?? null)
        : Array.isArray(filter.value) &&
          (filter.value as unknown[]).some(candidate => candidate === row[filter.column])
    )

  const selectRows = (table: string, filters: Filter[]): Row[] =>
    (tables[table] ?? []).filter(row => rowMatches(row, filters))

  const mappingKeyOf = (row: Row): string =>
    `${String(row.anime_id)}:${String(row.season_id ?? 0)}:${String(row.provider)}`

  const sameMappingKey = (a: Row, b: Row): boolean =>
    a.anime_id === b.anime_id &&
    (a.season_id ?? null) === (b.season_id ?? null) &&
    a.provider === b.provider

  /** Upsert: insert once per conflict key, refresh fields afterwards. */
  const upsertProviderMapping = (row: Row): void => {
    const existing = tables.provider_mappings.find(stored =>
      sameMappingKey(stored, row)
    )
    if (existing) {
      Object.assign(existing, row)
      return
    }
    tables.provider_mappings.push({ id: nextMappingId, ...row })
    const key = mappingKeyOf(row)
    mappingInsertCounts.set(key, (mappingInsertCounts.get(key) ?? 0) + 1)
  }

  class QueryBuilder {
    private readonly filters: Filter[] = []
    constructor(private readonly table: string) {}
    eq(column: string, value: unknown): this {
      this.filters.push({ column, op: 'eq', value })
      return this
    }
    in(column: string, values: unknown[]): this {
      this.filters.push({ column, op: 'in', value: values })
      return this
    }
    select(): this {
      return this
    }
    limit(): this {
      return this
    }
    private rows(): Row[] {
      return selectRows(this.table, this.filters)
    }
    maybeSingle(): Promise<{ data: unknown; error: null }> {
      return Promise.resolve({ data: this.rows()[0] ?? null, error: null })
    }
    single(): Promise<{ data: unknown; error: null }> {
      return Promise.resolve({ data: this.rows()[0] ?? null, error: null })
    }
    then(
      onFulfilled?: (value: { data: unknown; error: null }) => unknown,
      onRejected?: (reason: unknown) => unknown
    ): PromiseLike<unknown> {
      return Promise.resolve({ data: this.rows(), error: null }).then(
        onFulfilled as (value: { data: unknown; error: null }) => unknown,
        onRejected as (reason: unknown) => unknown
      )
    }
  }

  class UpsertBuilder {
    constructor(private readonly table: string, private readonly row: Row) {}
    select(): this {
      return this
    }
    then(
      onFulfilled?: (value: { data: unknown; error: null }) => unknown,
      onRejected?: (reason: unknown) => unknown
    ): PromiseLike<unknown> {
      if (this.table === 'provider_mappings') upsertProviderMapping(this.row)
      else tables[this.table].push(this.row)
      return Promise.resolve({ data: null, error: null }).then(
        onFulfilled as (value: { data: unknown; error: null }) => unknown,
        onRejected as (reason: unknown) => unknown
      )
    }
  }

  class UpdateBuilder {
    private readonly filters: Filter[] = []
    constructor(
      private readonly table: string,
      private readonly values: Row
    ) {}
    eq(column: string, value: unknown): this {
      this.filters.push({ column, op: 'eq', value })
      return this
    }
    match(criteria: Record<string, unknown>): this {
      for (const [column, value] of Object.entries(criteria)) {
        this.filters.push({ column, op: 'eq', value })
      }
      return this
    }
    then(
      onFulfilled?: (value: { data: unknown; error: null }) => unknown,
      onRejected?: (reason: unknown) => unknown
    ): PromiseLike<unknown> {
      if (this.table === 'provider_mappings') {
        mappingStatusUpdates.push({ values: this.values, filters: [...this.filters] })
      }
      for (const row of tables[this.table] ?? []) {
        if (rowMatches(row, this.filters)) Object.assign(row, this.values)
      }
      return Promise.resolve({ data: null, error: null }).then(
        onFulfilled as (value: { data: unknown; error: null }) => unknown,
        onRejected as (reason: unknown) => unknown
      )
    }
  }

  const client: unknown = {
    from(table: string) {
      fromCallCount += 1
      return {
        select: () => new QueryBuilder(table),
        upsert: (row: object) => new UpsertBuilder(table, row as Row),
        update: (values: object) => new UpdateBuilder(table, values as Row),
      }
    },
  }

  return {
    db: client as SupabaseClientLike,
    get fromCallCount() {
      return fromCallCount
    },
    mappingInsertCounts,
    mappingRows: () => [...tables.provider_mappings],
    mappingStatusUpdateCount: () => mappingStatusUpdates.length,
  }
}

// --- Counting Provider adapters ---------------------------------------------

interface AdapterCounts {
  zmMapAnime: number
  zmGetSeasons: number
  zmServers: number
  zmStreams: number
  asaResolveAnimeByTitle: number
  asaGetSeasons: number
  asaServers: number
  asaStreams: number
  serverCalls: number
  streamCalls: number
}

interface AdapterBehaviour {
  /** When false, the Zero Mapper mapping resolution fails (Req 19.3 fallback). */
  zeroMappingOk: boolean
  /** Language categories advertised by the Provider season entries. */
  languageCategories: ProviderLanguage[]
}

/**
 * Injectable adapters recording every outbound Provider call. Mapping
 * calls (`mapAnime`/`getSeasons`/`resolveAnimeByTitle`) are the calls
 * the provider_mappings cache must suppress on the second run; the
 * episode server/stream calls must still happen on every run.
 */
function createCountingAdapters(behaviour: AdapterBehaviour): {
  zero: ZeroMapperAdapter
  asa: AnimeSamaApiAdapter
  counts: AdapterCounts
} {
  const counts: AdapterCounts = {
    zmMapAnime: 0,
    zmGetSeasons: 0,
    zmServers: 0,
    zmStreams: 0,
    asaResolveAnimeByTitle: 0,
    asaGetSeasons: 0,
    asaServers: 0,
    asaStreams: 0,
    serverCalls: 0,
    streamCalls: 0,
  }

  const seasonInfo = (): ProviderSeasonInfo => ({
    seasonSlug: 'season-1',
    languageCategories: [...behaviour.languageCategories],
    episodeCount: null,
  })

  const zero: ZeroMapperAdapter = {
    async mapAnime() {
      counts.zmMapAnime += 1
      if (!behaviour.zeroMappingOk) {
        return { data: null, error: { status: 503, message: 'zero mapper unavailable' } }
      }
      return {
        data: { provider: ZERO_MAPPER_PROVIDER, providerAnimeSlug: 'zm-slug-x' },
        error: null,
      }
    },
    async getSeasons() {
      counts.zmGetSeasons += 1
      const result: ProviderResult<ProviderSeasonInfo[]> = {
        data: [seasonInfo()],
        error: null,
      }
      return result
    },
    async getEpisodeServers(slug, _seasonSlug, episode, language) {
      counts.zmServers += 1
      counts.serverCalls += 1
      return {
        data: [
          {
            serverType: 'sibnet',
            url: `https://embed.example/${slug}/${String(episode)}/${language}`,
            language,
          },
        ],
        error: null,
      }
    },
    async getEpisodeStreams() {
      counts.zmStreams += 1
      counts.streamCalls += 1
      return { data: [], error: null }
    },
  }

  const asa: AnimeSamaApiAdapter = {
    async resolveAnimeByTitle() {
      counts.asaResolveAnimeByTitle += 1
      return {
        data: { provider: ANIMESAMA_API_PROVIDER, providerAnimeSlug: 'asa-slug-x' },
        error: null,
      }
    },
    async getSeasons() {
      counts.asaGetSeasons += 1
      const result: ProviderResult<ProviderSeasonInfo[]> = {
        data: [seasonInfo()],
        error: null,
      }
      return result
    },
    async getEpisodeServers(slug, _seasonSlug, episode, language) {
      counts.asaServers += 1
      counts.serverCalls += 1
      return {
        data: [
          {
            serverType: 'vidmoly',
            url: `https://embed.example/${slug}/${String(episode)}/${language}`,
            language,
          },
        ],
        error: null,
      }
    },
    async getEpisodeStreams() {
      counts.asaStreams += 1
      counts.streamCalls += 1
      return { data: [], error: null }
    },
  }

  return { zero, asa, counts }
}

// --- Fake ingest function -----------------------------------------------------

function createFakeIngest(): {
  ingestFn: NonNullable<SyncOptions['ingestFn']>
  calls: Array<{ batches: IngestEpisodeBatch[] }>
} {
  const calls: Array<{ batches: IngestEpisodeBatch[] }> = []
  const ingestFn = async (
    batches: IngestEpisodeBatch[],
    _options?: IngestOptions
  ): Promise<IngestSummary> => {
    calls.push({ batches: [...batches] })
    return {
      inserted: batches.length,
      skippedDuplicates: 0,
      skippedCap: 0,
      episodesTouched: new Set(batches.map(batch => batch.episodeId)).size,
      fatal: null,
      errors: [],
    }
  }
  return { ingestFn, calls }
}

// --- Generators ---------------------------------------------------------------

/** Episode counts per season — the array length doubles as season count. */
const episodesPerSeasonArb = fc.array(fc.integer({ min: 0, max: 4 }), {
  maxLength: 5,
})

const languageCategoriesArb = fc.uniqueArray(
  fc.constantFrom<ProviderLanguage>('vf', 'vostfr'),
  { maxLength: 2 }
)

const zeroMappingOkArb = fc.boolean()

interface Scenario {
  episodesPerSeason: number[]
  languageCategories: ProviderLanguage[]
  zeroMappingOk: boolean
}

const scenarioArb: fc.Arbitrary<Scenario> = fc
  .tuple(episodesPerSeasonArb, languageCategoriesArb, zeroMappingOkArb)
  .map(([episodesPerSeason, languageCategories, zeroMappingOk]) => ({
    episodesPerSeason,
    languageCategories,
    zeroMappingOk,
  }))

const ANIME_ID = 909
const TENRAI_ID = 4242

/** Language list a mapping actually drives per season (empty → both). */
function effectiveLanguages(categories: ProviderLanguage[]): ProviderLanguage[] {
  return categories.length > 0 ? categories : ['vf', 'vostfr']
}

function buildSeed(episodesPerSeason: number[]): FakeDbSeed {
  const seasons: Row[] = []
  const episodes: Row[] = []
  let episodeId = 7000
  episodesPerSeason.forEach((episodeCount, index) => {
    const seasonId = 9000 + index
    seasons.push({
      id: seasonId,
      anime_id: ANIME_ID,
      season_number: index + 1,
      title: `Saison ${index + 1}`,
    })
    for (let n = 1; n <= episodeCount; n += 1) {
      episodeId += 1
      episodes.push({ id: episodeId, season_id: seasonId, episode_number: n })
    }
  })
  return {
    anime: {
      id: ANIME_ID,
      tenrai_id: TENRAI_ID,
      title_fr: 'Anime de Propriété',
      title_en: 'Property Anime',
    },
    seasons,
    episodes,
  }
}

function buildOptions(
  db: SupabaseClientLike,
  adapters: { zero: ZeroMapperAdapter; asa: AnimeSamaApiAdapter },
  ingest: { ingestFn: NonNullable<SyncOptions['ingestFn']> }
): SyncOptions {
  return {
    db,
    zeroMapperAdapter: adapters.zero,
    animeSamaApiAdapter: adapters.asa,
    ingestFn: ingest.ingestFn,
  }
}

/** Total (season × language × episode) source resolutions expected per run. */
function expectedServerCalls(scenario: Scenario): number {
  const languages = effectiveLanguages(scenario.languageCategories)
  return scenario.episodesPerSeason.reduce(
    (total, episodeCount) => total + languages.length * episodeCount,
    0
  )
}

function expectedProviderFor(zeroMappingOk: boolean): string {
  return zeroMappingOk ? ZERO_MAPPER_PROVIDER : ANIMESAMA_API_PROVIDER
}

function resetCounts(counts: AdapterCounts): void {
  counts.zmMapAnime = 0
  counts.zmGetSeasons = 0
  counts.zmServers = 0
  counts.zmStreams = 0
  counts.asaResolveAnimeByTitle = 0
  counts.asaGetSeasons = 0
  counts.asaServers = 0
  counts.asaStreams = 0
  counts.serverCalls = 0
  counts.streamCalls = 0
}

// --- Environment flag handling -------------------------------------------------

let savedFlag: string | undefined
let savedMode: string | undefined

beforeAll(() => {
  savedFlag = process.env.VF_SOURCES_ENABLED
  savedMode = process.env.VF_INGESTION_MODE
})

afterEach(() => {
  if (savedFlag === undefined) delete process.env.VF_SOURCES_ENABLED
  else process.env.VF_SOURCES_ENABLED = savedFlag
  if (savedMode === undefined) delete process.env.VF_INGESTION_MODE
  else process.env.VF_INGESTION_MODE = savedMode
})

// --- Property 13 ---------------------------------------------------------------

describe('Property 13: Provider mapping persistence prevents re-scraping', () => {
  it('holds across arbitrary anime/season/episode shapes and language categories', async () => {
    await fc.assert(
      fc.asyncProperty(scenarioArb, async scenario => {
        process.env.VF_SOURCES_ENABLED = 'true'
        process.env.VF_INGESTION_MODE = 'iframe'

        const seasonCount = scenario.episodesPerSeason.length
        const totalEpisodes = scenario.episodesPerSeason.reduce(
          (total, count) => total + count,
          0
        )
        const expectedServers = expectedServerCalls(scenario)
        const expectedProvider = expectedProviderFor(scenario.zeroMappingOk)

        // One fake DB shared by BOTH runs — persistence is what must
        // suppress the second run's Provider mapping calls.
        const db = createFakeSyncDb(buildSeed(scenario.episodesPerSeason))
        const adapters = createCountingAdapters({
          zeroMappingOk: scenario.zeroMappingOk,
          languageCategories: scenario.languageCategories,
        })
        const ingest = createFakeIngest()
        const options = buildOptions(db.db, adapters, ingest)

        // ── Run 1: cold cache ────────────────────────────────────────────
        const first = await syncAnimeVfSources(ANIME_ID, options)

        expect(['ok', 'no_sources', 'partial_error']).toContain(first.outcome)
        if (first.outcome === 'feature_disabled') return
        if (first.outcome === 'error') throw new Error(`unexpected error outcome: ${first.reason}`)

        expect(first.seasonsProcessed).toBe(seasonCount)
        expect(first.sourcesIngested).toBe(expectedServers)

        // Mapping scraping happened exactly once per season on the cold run.
        expect(adapters.counts.zmMapAnime).toBe(seasonCount)
        if (scenario.zeroMappingOk) {
          expect(adapters.counts.zmGetSeasons).toBe(seasonCount)
          expect(adapters.counts.asaResolveAnimeByTitle).toBe(0)
          expect(adapters.counts.asaGetSeasons).toBe(0)
        } else {
          expect(adapters.counts.zmGetSeasons).toBe(0)
          expect(adapters.counts.asaResolveAnimeByTitle).toBe(seasonCount)
          expect(adapters.counts.asaGetSeasons).toBe(seasonCount)
        }

        // Every episode source was resolved through the Provider.
        expect(adapters.counts.serverCalls).toBe(expectedServers)
        expect(adapters.counts.streamCalls).toBe(0)
        expect(ingest.calls).toHaveLength(expectedServers > 0 ? 1 : 0)

        // Mapping rows persisted once per (anime, season, provider) key.
        const rows = db.mappingRows()
        expect(rows).toHaveLength(seasonCount)
        expect(db.mappingInsertCounts.size).toBe(seasonCount)
        db.mappingInsertCounts.forEach(count => expect(count).toBe(1))
        for (const row of rows) {
          expect(row.anime_id).toBe(ANIME_ID)
          expect(row.provider).toBe(expectedProvider)
          expect(typeof row.provider_anime_slug).toBe('string')
          expect(String(row.provider_anime_slug).length).toBeGreaterThan(0)
        }

        // ── Run 2: warm cache, same DB instance and adapters ─────────────
        resetCounts(adapters.counts)
        const beforeRows = db.mappingRows()

        const second = await syncAnimeVfSources(ANIME_ID, options)

        expect(['ok', 'no_sources', 'partial_error']).toContain(second.outcome)
        if (second.outcome === 'feature_disabled') {
          throw new Error('unexpected feature_disabled outcome on the warm run')
        }
        if (second.outcome === 'error') throw new Error(`unexpected error outcome: ${second.reason}`)

        // Zero mapping re-scraping: the persisted provider_mappings rows
        // satisfy every mapping lookup (Req 19.3).
        expect(adapters.counts.zmMapAnime).toBe(0)
        expect(adapters.counts.zmGetSeasons).toBe(0)
        expect(adapters.counts.asaResolveAnimeByTitle).toBe(0)
        expect(adapters.counts.asaGetSeasons).toBe(0)

        // Episode sources are still resolved (servers preferred, streams
        // unused while servers succeed) and still ingested.
        expect(adapters.counts.serverCalls).toBe(expectedServers)
        expect(adapters.counts.streamCalls).toBe(0)
        expect(second.seasonsProcessed).toBe(seasonCount)
        expect(second.sourcesIngested).toBe(expectedServers)
        if (totalEpisodes > 0) expect(second.sourcesIngested).toBeGreaterThan(0)
        expect(ingest.calls).toHaveLength(expectedServers > 0 ? 2 : 0)

        // No mapping row was written a second time — only status /
        // last_synced_at refreshes may touch the persisted rows.
        expect(db.mappingRows()).toHaveLength(beforeRows.length)
        db.mappingInsertCounts.forEach(count => expect(count).toBe(1))
        if (seasonCount > 0) {
          expect(db.mappingStatusUpdateCount()).toBeGreaterThanOrEqual(seasonCount)
          for (const row of db.mappingRows()) {
            expect(['ok', 'no_sources', 'error']).toContain(row.status)
          }
        }
      }),
      { numRuns: 100 }
    )
  })
})

// --- Concrete unit cases -------------------------------------------------------

describe('Provider mapping persistence — concrete cases', () => {
  it('performs zero adapter and DB calls when the feature flag is disabled', async () => {
    process.env.VF_SOURCES_ENABLED = 'false'

    const db = createFakeSyncDb(buildSeed([2, 3]))
    const adapters = createCountingAdapters({
      zeroMappingOk: true,
      languageCategories: ['vf'],
    })
    const ingest = createFakeIngest()
    const options = buildOptions(db.db, adapters, ingest)

    const first = await syncAnimeVfSources(ANIME_ID, options)
    const second = await syncAnimeVfSources(ANIME_ID, options)

    expect(first).toEqual({ outcome: 'feature_disabled' })
    expect(second).toEqual({ outcome: 'feature_disabled' })
    expect(db.fromCallCount).toBe(0)
    expect(adapters.counts.zmMapAnime).toBe(0)
    expect(adapters.counts.zmGetSeasons).toBe(0)
    expect(adapters.counts.asaResolveAnimeByTitle).toBe(0)
    expect(adapters.counts.serverCalls).toBe(0)
    expect(ingest.calls).toHaveLength(0)
    expect(db.mappingRows()).toEqual([])
  })

  it('falls back to AnimeSamaApi on first-run Zero Mapper failure, then caches for the second run', async () => {
    process.env.VF_SOURCES_ENABLED = 'true'
    process.env.VF_INGESTION_MODE = 'iframe'

    const db = createFakeSyncDb(buildSeed([2]))
    const adapters = createCountingAdapters({
      zeroMappingOk: false,
      languageCategories: ['vostfr'],
    })
    const ingest = createFakeIngest()
    const options = buildOptions(db.db, adapters, ingest)

    const first: SyncResult = await syncAnimeVfSources(ANIME_ID, options)
    if (first.outcome === 'feature_disabled') {
      throw new Error('unexpected feature_disabled outcome with the flag enabled')
    }
    if (first.outcome === 'error') throw new Error(`unexpected error outcome: ${first.reason}`)

    // The fallback adapter was consulted for the mapping, and its
    // provider name is what got persisted.
    expect(adapters.counts.zmMapAnime).toBe(1)
    expect(adapters.counts.zmGetSeasons).toBe(0)
    expect(adapters.counts.asaResolveAnimeByTitle).toBe(1)
    expect(adapters.counts.asaGetSeasons).toBe(1)
    expect(db.mappingRows()).toHaveLength(1)
    expect(db.mappingRows()[0].provider).toBe(ANIMESAMA_API_PROVIDER)
    // Fallback episode sources still resolved + ingested (1 language × 2 episodes).
    expect(adapters.counts.serverCalls).toBe(2)
    expect(first.sourcesIngested).toBe(2)

    resetCounts(adapters.counts)

    const second: SyncResult = await syncAnimeVfSources(ANIME_ID, options)
    if (second.outcome === 'feature_disabled') {
      throw new Error('unexpected feature_disabled outcome on the warm run')
    }
    if (second.outcome === 'error') throw new Error(`unexpected error outcome: ${second.reason}`)

    // The persisted AnimeSamaApi mapping satisfies the second run:
    // neither adapter performs a mapping call anymore.
    expect(adapters.counts.zmMapAnime).toBe(0)
    expect(adapters.counts.zmGetSeasons).toBe(0)
    expect(adapters.counts.asaResolveAnimeByTitle).toBe(0)
    expect(adapters.counts.asaGetSeasons).toBe(0)
    expect(db.mappingRows()).toHaveLength(1)
    db.mappingInsertCounts.forEach(count => expect(count).toBe(1))
    // Episode sources still resolved through the fallback adapter.
    expect(adapters.counts.asaServers).toBe(2)
    expect(second.sourcesIngested).toBe(2)
  })
})
