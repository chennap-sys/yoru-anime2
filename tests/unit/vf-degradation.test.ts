// Feature: yoru-anime-platform, Task 18.14 — feature flag, embed ingestion, graceful degradation
// Unit tests for the VF source pipeline degradation paths (plain cases, no fast-check)
// Validates: Requirements 19.2, 19.9

import { beforeEach, afterEach, describe, expect, it } from 'vitest'
import {
  syncAnimeVfSources,
  type AnimeSamaApiAdapter,
  type SupabaseClientLike,
  type SyncOptions,
  type SyncResult,
  type ZeroMapperAdapter,
} from '@/lib/vfsources/sync'
import {
  ingestVideoSources,
  type IngestDbClient,
  type IngestEpisodeBatch,
  type IngestEpisodeError,
  type IngestOptions,
  type IngestSummary,
  type IngestVideoSourceRow,
} from '@/lib/vfsources/ingest'
import { ZERO_MAPPER_PROVIDER } from '@/lib/vfsources/zeroMapper'
import { ANIMESAMA_API_PROVIDER } from '@/lib/vfsources/animesamaApi'
import type {
  ProviderError,
  ProviderLanguage,
  ProviderResult,
  ProviderSeasonInfo,
  ProviderServer,
  ProviderStream,
} from '@/lib/vfsources/types'

// --- In-memory fake SupabaseClientLike (adapted from the Property 13 suite) --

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
 * Structural fake of the `SupabaseClientLike` port used by sync.ts,
 * trimmed to the degradation scenarios: it holds the `anime`,
 * `seasons`, `episodes` and `provider_mappings` tables in memory,
 * honours the (anime_id, season_id, provider) upsert conflict key,
 * applies `.update()` filters onto stored rows, and records every
 * provider_mappings status update the pipeline issues — including
 * updates that match no stored row (a no-op write, exactly like the
 * real client), so tests can still assert the recorded status.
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
      if (this.table === 'provider_mappings') {
        const existing = tables.provider_mappings.find(
          stored =>
            stored.anime_id === this.row.anime_id &&
            (stored.season_id ?? null) === (this.row.season_id ?? null) &&
            stored.provider === this.row.provider
        )
        if (existing) Object.assign(existing, this.row)
        else tables.provider_mappings.push({ id: nextMappingId++, ...this.row })
      } else {
        tables[this.table].push(this.row)
      }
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
    mappingRows: () => [...tables.provider_mappings],
    getMappingStatusUpdates: () => mappingStatusUpdates.map(entry => ({
      values: entry.values as Record<string, unknown>,
      filters: entry.filters,
    })),
  }
}

// --- Behaviour-driven Provider adapters ---------------------------------------

interface AdapterBehaviour {
  zeroMappingOk: boolean
  asaResolveOk: boolean
  languageCategories: ProviderLanguage[]
  serversData: ProviderServer[]
  serversError: ProviderError | null
  streamsData: ProviderStream[]
  streamsError: ProviderError | null
}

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

/**
 * Counting adapters whose every Provider call is recorded and whose
 * responses are driven by the declared behaviour: mapping failures,
 * structured (timeout-shaped) server/stream errors, empty payloads,
 * or concrete embed/stream entries.
 */
function createBehaviourAdapters(behaviour: AdapterBehaviour): {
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

  const serversResult = (): ProviderResult<ProviderServer[]> =>
    behaviour.serversError
      ? { data: null, error: { ...behaviour.serversError } }
      : { data: behaviour.serversData.map(server => ({ ...server })), error: null }

  const streamsResult = (): ProviderResult<ProviderStream[]> =>
    behaviour.streamsError
      ? { data: null, error: { ...behaviour.streamsError } }
      : { data: behaviour.streamsData.map(stream => ({ ...stream })), error: null }

  const zero: ZeroMapperAdapter = {
    async mapAnime() {
      counts.zmMapAnime += 1
      if (!behaviour.zeroMappingOk) {
        return { data: null, error: { status: 503, message: 'zero mapper unavailable' } }
      }
      return {
        data: { provider: ZERO_MAPPER_PROVIDER, providerAnimeSlug: 'zm-slug-degr' },
        error: null,
      }
    },
    async getSeasons() {
      counts.zmGetSeasons += 1
      return { data: [seasonInfo()], error: null }
    },
    async getEpisodeServers() {
      counts.zmServers += 1
      counts.serverCalls += 1
      return serversResult()
    },
    async getEpisodeStreams() {
      counts.zmStreams += 1
      counts.streamCalls += 1
      return streamsResult()
    },
  }

  const asa: AnimeSamaApiAdapter = {
    async resolveAnimeByTitle() {
      counts.asaResolveAnimeByTitle += 1
      if (!behaviour.asaResolveOk) {
        return { data: null, error: { status: 404, message: 'animesama api resolve failed' } }
      }
      return {
        data: { provider: ANIMESAMA_API_PROVIDER, providerAnimeSlug: 'asa-slug-degr' },
        error: null,
      }
    },
    async getSeasons() {
      counts.asaGetSeasons += 1
      return { data: [seasonInfo()], error: null }
    },
    async getEpisodeServers() {
      counts.asaServers += 1
      counts.serverCalls += 1
      return serversResult()
    },
    async getEpisodeStreams() {
      counts.asaStreams += 1
      counts.streamCalls += 1
      return streamsResult()
    },
  }

  return { zero, asa, counts }
}

// --- Fake ingest function / fake IngestDbClient --------------------------------

function createFakeIngest(ingestErrors: IngestEpisodeError[] = []): {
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
      errors: ingestErrors.map(error => ({ ...error })),
    }
  }
  return { ingestFn, calls }
}

/** In-memory fake of the `IngestDbClient` port (from the Property 14 suite). */
function createFakeIngestDb() {
  const inserted: IngestVideoSourceRow[] = []
  const rowsByEpisode = new Map<number, IngestVideoSourceRow[]>()

  const client: IngestDbClient = {
    async loadEpisodeState(episodeId: number) {
      const rows = rowsByEpisode.get(episodeId) ?? []
      return { data: { urls: rows.map(row => row.url), count: rows.length }, error: null }
    },
    async insertVideoSource(row: IngestVideoSourceRow) {
      inserted.push(row)
      const rows = rowsByEpisode.get(row.episode_id) ?? []
      rows.push(row)
      rowsByEpisode.set(row.episode_id, rows)
      return { duplicate: false, error: null }
    },
  }

  return { client, inserted }
}

// --- Fixtures -------------------------------------------------------------------

const ANIME_ID = 3131
const TENRAI_ID = 4343
const SEASON_ID = 5150
const FIRST_EPISODE_ID = 6161

/** One season with `episodeCount` episodes — the minimal degradation shape. */
function buildSeed(episodeCount: number): FakeDbSeed {
  const episodes: Row[] = []
  for (let n = 1; n <= episodeCount; n += 1) {
    episodes.push({
      id: FIRST_EPISODE_ID + n - 1,
      season_id: SEASON_ID,
      episode_number: n,
    })
  }
  return {
    anime: {
      id: ANIME_ID,
      tenrai_id: TENRAI_ID,
      title_fr: 'Anime Dégradation',
      title_en: 'Degradation Anime',
    },
    seasons: [
      { id: SEASON_ID, anime_id: ANIME_ID, season_number: 1, title: 'Saison 1' },
    ],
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

/** Narrows a SyncResult to its runnable outcomes or fails the test. */
function expectRunnableResult(
  result: SyncResult
): Extract<SyncResult, { outcome: 'ok' | 'no_sources' | 'partial_error' }> {
  if (result.outcome === 'feature_disabled') {
    throw new Error('unexpected feature_disabled outcome with the flag enabled')
  }
  if (result.outcome === 'error') {
    throw new Error(`unexpected error outcome: ${result.reason}`)
  }
  return result
}

/** Asserts every recorded sync error carries the structured contract. */
function expectStructuredErrors(errors: Array<{ status: number; message: string }>): void {
  for (const error of errors) {
    expect(typeof error.status).toBe('number')
    expect(error.message.length).toBeGreaterThan(0)
  }
}

/** The (anime_id, season_id, provider) status update the pipeline recorded. */
function mappingStatusUpdateForSeason(
  db: ReturnType<typeof createFakeSyncDb>
): Record<string, unknown> {
  const updates = db.getMappingStatusUpdates()
  expect(updates.length).toBeGreaterThanOrEqual(1)
  const update = updates.find(entry =>
    entry.filters.some(
      filter => filter.column === 'anime_id' && filter.value === ANIME_ID
    ) && entry.filters.some(
      filter => filter.column === 'season_id' && filter.value === SEASON_ID
    )
  )
  expect(update).toBeDefined()
  return update!.values
}

// --- Environment hygiene ----------------------------------------------------------

const ENV_KEYS = ['VF_SOURCES_ENABLED', 'VF_INGESTION_MODE'] as const
const savedEnv = new Map<string, string | undefined>()

beforeEach(() => {
  for (const key of ENV_KEYS) {
    savedEnv.set(key, process.env[key])
    delete process.env[key]
  }
})

afterEach(() => {
  for (const key of ENV_KEYS) {
    const value = savedEnv.get(key)
    if (value === undefined) delete process.env[key]
    else process.env[key] = value
  }
})

// --- Feature flag off (Requirement 19.2) ------------------------------------------

describe('VF feature flag off — sync is a no-op (Requirement 19.2)', () => {
  it('returns feature_disabled and performs zero adapter, DB and ingest calls', async () => {
    process.env.VF_SOURCES_ENABLED = 'false'

    const db = createFakeSyncDb(buildSeed(2))
    const adapters = createBehaviourAdapters({
      zeroMappingOk: true,
      asaResolveOk: true,
      languageCategories: ['vf'],
      serversData: [
        { serverType: 'sibnet', url: 'https://embed.example/player/vf', language: 'vf' },
      ],
      serversError: null,
      streamsData: [],
      streamsError: null,
    })
    const ingest = createFakeIngest()

    const result = await syncAnimeVfSources(
      ANIME_ID,
      buildOptions(db.db, adapters, ingest)
    )

    expect(result).toEqual({ outcome: 'feature_disabled' })
    expect(db.fromCallCount).toBe(0)
    expect(adapters.counts.zmMapAnime).toBe(0)
    expect(adapters.counts.asaResolveAnimeByTitle).toBe(0)
    expect(adapters.counts.serverCalls).toBe(0)
    expect(adapters.counts.streamCalls).toBe(0)
    expect(ingest.calls).toHaveLength(0)
    expect(db.mappingRows()).toEqual([])
  })
})

// --- Embed ingestion shape (Requirement 19.9) --------------------------------------

describe('VF embed ingestion — iframe-first row shape (Requirement 19.9)', () => {
  it('iframe mode turns one servers call into one batch of authorised, unproxied iframe rows', async () => {
    process.env.VF_SOURCES_ENABLED = 'true'
    process.env.VF_INGESTION_MODE = 'iframe'

    const embedVf: ProviderServer = {
      serverType: 'sibnet',
      url: 'https://embed.example/player/vf',
      language: 'vf',
    }
    const embedVostfr: ProviderServer = {
      serverType: 'vidmoly',
      url: 'https://embed.example/player/vostfr',
      language: 'vostfr',
    }

    const db = createFakeSyncDb(buildSeed(1))
    const adapters = createBehaviourAdapters({
      zeroMappingOk: true,
      asaResolveOk: true,
      languageCategories: ['vf'],
      serversData: [embedVf, embedVostfr],
      serversError: null,
      streamsData: [],
      streamsError: null,
    })
    const ingest = createFakeIngest()

    const result = expectRunnableResult(
      await syncAnimeVfSources(ANIME_ID, buildOptions(db.db, adapters, ingest))
    )

    // Exactly one episode × one language resolved through the servers
    // endpoint; the streams endpoint is never consulted.
    expect(adapters.counts.serverCalls).toBe(1)
    expect(adapters.counts.streamCalls).toBe(0)

    // Exactly one ingest batch carrying only embed servers.
    expect(ingest.calls).toHaveLength(1)
    const batches = ingest.calls[0].batches
    expect(batches).toHaveLength(1)
    const batch = batches[0]
    expect(batch.episodeId).toBe(FIRST_EPISODE_ID)
    expect(batch.provider).toBe(ZERO_MAPPER_PROVIDER)
    expect(batch.language).toBe('vf')
    expect(batch.streams).toBeUndefined()
    expect(batch.servers).toEqual([embedVf, embedVostfr])

    // Feeding that exact batch to the real ingestion against the fake DB
    // client writes authorised, unproxied iframe rows in both languages.
    const ingestDb = createFakeIngestDb()
    const summary = await ingestVideoSources(batches, {
      dbClient: ingestDb.client,
      mode: 'iframe',
      languagePreference: 'vostfr',
    })

    expect(summary.inserted).toBe(2)
    expect(summary.fatal).toBeNull()
    expect(summary.errors).toEqual([])
    expect(ingestDb.inserted).toHaveLength(2)

    const languages = ingestDb.inserted.map(row => row.language).sort()
    expect(languages).toEqual(['vf', 'vostfr'])
    for (const row of ingestDb.inserted) {
      expect(row.episode_id).toBe(FIRST_EPISODE_ID)
      expect(row.provider).toBe(ZERO_MAPPER_PROVIDER)
      expect(row.source_type).toBe('iframe')
      expect(row.iframe_authorised).toBe(true)
      expect(row.needs_proxy).toBe(false)
      expect(row.active).toBe(true)
      expect([embedVf.url, embedVostfr.url]).toContain(row.url)
    }
    // Preferred-language spread: vostfr outranks vf under this preference.
    const vostfrRow = ingestDb.inserted.find(row => row.language === 'vostfr')
    const vfRow = ingestDb.inserted.find(row => row.language === 'vf')
    expect(vostfrRow?.priority).toBe('primary')
    expect(vfRow?.priority).toBe('external')

    expect(result.sourcesIngested).toBe(1)
    expect(result.errors).toEqual([])
  })

  it('streams mode turns stream URLs into mp4/hls rows proxied only when flagged', async () => {
    process.env.VF_SOURCES_ENABLED = 'true'
    process.env.VF_INGESTION_MODE = 'streams'

    const flaggedMp4: ProviderStream = {
      url: 'https://cdn.example/stream/flagged.mp4',
      quality: null,
      sourceType: 'mp4',
      headers: {},
      needsProxy: true,
    }
    const directHls: ProviderStream = {
      url: 'https://cdn.example/stream/direct.m3u8',
      quality: null,
      sourceType: 'hls',
      headers: {},
      needsProxy: false,
    }

    const db = createFakeSyncDb(buildSeed(1))
    const adapters = createBehaviourAdapters({
      zeroMappingOk: true,
      asaResolveOk: true,
      languageCategories: ['vf'],
      serversData: [
        { serverType: 'sibnet', url: 'https://embed.example/player/vf', language: 'vf' },
      ],
      serversError: null,
      streamsData: [flaggedMp4, directHls],
      streamsError: null,
    })
    const ingest = createFakeIngest()

    expectRunnableResult(
      await syncAnimeVfSources(ANIME_ID, buildOptions(db.db, adapters, ingest))
    )

    // Streams mode resolves sources through the streams endpoint only.
    expect(adapters.counts.serverCalls).toBe(0)
    expect(adapters.counts.streamCalls).toBe(1)

    expect(ingest.calls).toHaveLength(1)
    const batches = ingest.calls[0].batches
    expect(batches).toHaveLength(1)
    const batch = batches[0]
    expect(batch.episodeId).toBe(FIRST_EPISODE_ID)
    expect(batch.language).toBe('vf')
    expect(batch.servers).toBeUndefined()
    expect(batch.streams).toEqual([flaggedMp4, directHls])

    // The real ingestion writes mp4/hls rows whose needs_proxy follows
    // the Provider-reported flag — embed URLs stay unused in streams mode.
    const ingestDb = createFakeIngestDb()
    const summary = await ingestVideoSources(batches, {
      dbClient: ingestDb.client,
      mode: 'streams',
      languagePreference: 'vf',
    })

    expect(summary.inserted).toBe(2)
    expect(summary.errors).toEqual([])
    expect(ingestDb.inserted).toHaveLength(2)

    const mp4Row = ingestDb.inserted.find(row => row.url === flaggedMp4.url)
    const hlsRow = ingestDb.inserted.find(row => row.url === directHls.url)
    expect(mp4Row).toBeDefined()
    expect(hlsRow).toBeDefined()
    expect(mp4Row!.source_type).toBe('mp4')
    expect(mp4Row!.needs_proxy).toBe(true)
    expect(mp4Row!.iframe_authorised).toBe(false)
    expect(hlsRow!.source_type).toBe('hls')
    expect(hlsRow!.needs_proxy).toBe(false)
    expect(hlsRow!.iframe_authorised).toBe(false)
    for (const row of ingestDb.inserted) {
      expect(row.language).toBe('vf')
      expect(row.active).toBe(true)
      expect(row.provider).toBe(ZERO_MAPPER_PROVIDER)
    }
  })
})

// --- Graceful degradation (Requirements 19.2, 19.9) ---------------------------------

describe('VF sync graceful degradation (Requirements 19.2, 19.9)', () => {
  it('records mapping status error and ingests nothing when both mappers fail', async () => {
    process.env.VF_SOURCES_ENABLED = 'true'
    process.env.VF_INGESTION_MODE = 'iframe'

    const db = createFakeSyncDb(buildSeed(2))
    const adapters = createBehaviourAdapters({
      zeroMappingOk: false,
      asaResolveOk: false,
      languageCategories: ['vf'],
      serversData: [
        { serverType: 'sibnet', url: 'https://embed.example/player/vf', language: 'vf' },
      ],
      serversError: null,
      streamsData: [],
      streamsError: null,
    })
    const ingest = createFakeIngest()

    const result = expectRunnableResult(
      await syncAnimeVfSources(ANIME_ID, buildOptions(db.db, adapters, ingest))
    )

    // Both mapping providers were attempted; nothing else was resolved.
    expect(adapters.counts.zmMapAnime).toBe(1)
    expect(adapters.counts.zmGetSeasons).toBe(0)
    expect(adapters.counts.asaResolveAnimeByTitle).toBe(1)
    expect(adapters.counts.asaGetSeasons).toBe(0)
    expect(adapters.counts.serverCalls).toBe(0)
    expect(adapters.counts.streamCalls).toBe(0)

    // Degraded run: structured outcome, zero fabricated sources.
    expect(['ok', 'no_sources', 'partial_error']).toContain(result.outcome)
    expect(result.outcome).toBe('partial_error')
    expect(result.seasonsProcessed).toBe(0)
    expect(result.sourcesIngested).toBe(0)
    expect(ingest.calls).toHaveLength(0)

    // No fabricated mapping row either — the table stays empty.
    expect(db.mappingRows()).toEqual([])

    // The mapping failure is still recorded as status='error' through the
    // provider_mappings write path.
    expect(mappingStatusUpdateForSeason(db).status).toBe('error')

    // Errors stay structured — the sync never throws.
    expect(result.errors.length).toBeGreaterThanOrEqual(2)
    expectStructuredErrors(result.errors)
    expect(
      result.errors.some(error => error.context.startsWith('animesama_api_resolve_anime'))
    ).toBe(true)
    expect(
      result.errors.some(error => error.context === `resolve_mapping_season_${SEASON_ID}`)
    ).toBe(true)
  })

  it('returns no_sources with zero ingest batches when every servers payload is empty', async () => {
    process.env.VF_SOURCES_ENABLED = 'true'
    process.env.VF_INGESTION_MODE = 'iframe'

    const db = createFakeSyncDb(buildSeed(2))
    const adapters = createBehaviourAdapters({
      zeroMappingOk: true,
      asaResolveOk: true,
      languageCategories: ['vf'],
      serversData: [],
      serversError: null,
      streamsData: [],
      streamsError: null,
    })
    const ingest = createFakeIngest()

    const result = expectRunnableResult(
      await syncAnimeVfSources(ANIME_ID, buildOptions(db.db, adapters, ingest))
    )

    // Mapping resolved; the episodes simply have no Provider sources. The
    // empty servers payload makes the iframe-first path fall through to the
    // stream-extraction endpoint, which is also empty — no fabricated rows.
    expect(adapters.counts.serverCalls).toBe(2)
    expect(adapters.counts.streamCalls).toBe(2)
    expect(db.mappingRows()).toHaveLength(1)
    expect(db.mappingRows()[0].provider).toBe(ZERO_MAPPER_PROVIDER)
    expect(db.mappingRows()[0].status).toBe('no_sources')

    expect(result.outcome).toBe('no_sources')
    expect(result.seasonsProcessed).toBe(1)
    expect(result.sourcesIngested).toBe(0)
    expect(result.errors).toEqual([])
    expect(ingest.calls).toHaveLength(0)
    expect(mappingStatusUpdateForSeason(db).status).toBe('no_sources')
  })

  it('treats provider timeout-shaped errors as structured errors without throwing', async () => {
    process.env.VF_SOURCES_ENABLED = 'true'
    process.env.VF_INGESTION_MODE = 'iframe'

    const timeoutError: ProviderError = {
      status: 504,
      message: 'provider timed out after 10s',
    }

    const db = createFakeSyncDb(buildSeed(1))
    const adapters = createBehaviourAdapters({
      zeroMappingOk: true,
      asaResolveOk: true,
      languageCategories: ['vf'],
      serversData: [],
      serversError: timeoutError,
      streamsData: [],
      streamsError: timeoutError,
    })
    const ingest = createFakeIngest()

    const result = expectRunnableResult(
      await syncAnimeVfSources(ANIME_ID, buildOptions(db.db, adapters, ingest))
    )

    // Both the servers and the stream fallback surfaces reported the
    // structured timeout; the mapping itself stayed healthy.
    expect(adapters.counts.serverCalls).toBe(1)
    expect(adapters.counts.streamCalls).toBe(1)
    expect(db.mappingRows()).toHaveLength(1)
    // The mapping row was persisted healthy, then the end-of-run status
    // update recorded the degraded 'error' state on the same row.
    expect(db.mappingRows()[0].status).toBe('error')

    expect(result.outcome).toBe('partial_error')
    expect(result.seasonsProcessed).toBe(1)
    expect(result.sourcesIngested).toBe(0)
    expect(ingest.calls).toHaveLength(0)
    expect(result.errors.length).toBeGreaterThanOrEqual(2)
    expect(result.errors.every(error => error.status === 504)).toBe(true)
    expectStructuredErrors(result.errors)
    expect(mappingStatusUpdateForSeason(db).status).toBe('error')
  })

  it('still returns a partial_error result when ingestion reports per-episode errors', async () => {
    process.env.VF_SOURCES_ENABLED = 'true'
    process.env.VF_INGESTION_MODE = 'iframe'

    const db = createFakeSyncDb(buildSeed(1))
    const adapters = createBehaviourAdapters({
      zeroMappingOk: true,
      asaResolveOk: true,
      languageCategories: ['vf'],
      serversData: [
        { serverType: 'sibnet', url: 'https://embed.example/player/vf', language: 'vf' },
      ],
      serversError: null,
      streamsData: [],
      streamsError: null,
    })
    const ingest = createFakeIngest([
      { episodeId: FIRST_EPISODE_ID, status: 500, message: 'video_sources insert failed' },
    ])

    const result = expectRunnableResult(
      await syncAnimeVfSources(ANIME_ID, buildOptions(db.db, adapters, ingest))
    )

    expect(ingest.calls).toHaveLength(1)
    expect(result.outcome).toBe('partial_error')
    expect(result.seasonsProcessed).toBe(1)
    expect(result.sourcesIngested).toBe(1)
    expect(result.errors).toEqual([])
    expect(result.ingestSummary).not.toBeNull()
    expect(result.ingestSummary!.inserted).toBe(1)
    expect(result.ingestSummary!.errors).toHaveLength(1)
    expect(result.ingestSummary!.errors[0].episodeId).toBe(FIRST_EPISODE_ID)
    expect(result.ingestSummary!.errors[0].status).toBe(500)
    expect(mappingStatusUpdateForSeason(db).status).toBe('ok')
  })
})
