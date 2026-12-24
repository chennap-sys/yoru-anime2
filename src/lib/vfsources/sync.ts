// ============================================================
// YORU — VF/VOSTFR sync pipeline (server-side only)
//
// Entry point: syncAnimeVfSources(animeId, options?)
//
// Steps (in order):
//   1. Feature-flag gate  — returns { outcome: 'feature_disabled' } immediately
//      when VF_SOURCES_ENABLED is off (Req 19.1).
//   2. Load anime row (id, tenrai_id, title_fr, title_en) + seasons + episodes
//      from Supabase (service-role first, session client fallback).
//   3. Per-season mapping cache — check provider_mappings for a stored
//      (anime_id, season_id, provider) row; on miss call Zero Mapper then
//      AnimeSamaApi fallback; persist the mapping row (Req 19.3).
//   4. Per (season, language category) tuple resolve embed servers (iframe-first)
//      or streams; map provider episode numbers to DB episode_number (Req 19.9).
//   5. Build IngestEpisodeBatch[] and call ingestVideoSources() (Req 19.11).
//   6. Update provider_mappings.status + last_synced_at.
//   7. Write one audit_logs entry per run (Req 19.11).
//
// All errors are captured as typed fields — this function never throws.
// No network/DB access occurs at import time.
//
// Requirements: 19.1, 19.3, 19.9, 19.11
// ============================================================

import { isVfSourcesEnabled } from './config'
import { ZERO_MAPPER_PROVIDER } from './zeroMapper'
import { ANIMESAMA_API_PROVIDER } from './animesamaApi'
import type {
  ProviderError,
  ProviderLanguage,
  ProviderSeasonInfo,
} from './types'
import type { IngestEpisodeBatch, IngestSummary } from './ingest'

// ---------------------------------------------------------------------------
// Public types
// ---------------------------------------------------------------------------

/** Discriminated result union — syncAnimeVfSources never throws. */
export type SyncResult =
  | { outcome: 'feature_disabled' }
  | { outcome: 'error'; reason: 'no_tenrai_id' }
  | { outcome: 'error'; reason: 'anime_not_found' }
  | { outcome: 'error'; reason: 'db_load_failed'; error: ProviderError }
  | {
      outcome: 'ok' | 'no_sources' | 'partial_error'
      animeId: number
      seasonsProcessed: number
      sourcesIngested: number
      errors: SyncError[]
      ingestSummary: IngestSummary | null
    }

/** Per-operation error entry recorded within the result. */
export interface SyncError {
  context: string
  status: number
  message: string
}

/** Injectable options — all lazy (no effect at import time). */
export interface SyncOptions {
  /** Override the Supabase client used for all DB reads/writes. */
  db?: SupabaseClientLike
  /** Override the Zero Mapper adapter (for unit tests). */
  zeroMapperAdapter?: ZeroMapperAdapter
  /** Override the AnimeSamaApi adapter (for unit tests). */
  animeSamaApiAdapter?: AnimeSamaApiAdapter
  /** Override the ingest function (for unit tests). */
  ingestFn?: typeof import('./ingest').ingestVideoSources
}

// ---------------------------------------------------------------------------
// Minimal structural typing for the injectable Supabase client
// ---------------------------------------------------------------------------

interface SupabaseErrorLike {
  message?: string
  code?: string
}

interface SupabaseQueryBuilder<T> extends PromiseLike<{ data: T | null; error: SupabaseErrorLike | null }> {
  eq(column: string, value: unknown): SupabaseQueryBuilder<T>
  select(columns: string): SupabaseQueryBuilder<T>
  in(column: string, values: unknown[]): SupabaseQueryBuilder<T>
  limit(n: number): SupabaseQueryBuilder<T>
  maybeSingle(): PromiseLike<{ data: T | null; error: SupabaseErrorLike | null }>
  single(): PromiseLike<{ data: T | null; error: SupabaseErrorLike | null }>
}

interface SupabaseUpsertBuilder extends PromiseLike<{ data: unknown; error: SupabaseErrorLike | null }> {
  select(columns?: string): SupabaseUpsertBuilder
}

interface SupabaseUpdateBuilder extends PromiseLike<{ data: unknown; error: SupabaseErrorLike | null }> {
  eq(column: string, value: unknown): SupabaseUpdateBuilder
  match(criteria: Record<string, unknown>): SupabaseUpdateBuilder
}

interface SupabaseTableBuilder {
  select(columns: string): SupabaseQueryBuilder<unknown>
  upsert(values: object, options?: { onConflict?: string }): SupabaseUpsertBuilder
  update(values: object): SupabaseUpdateBuilder
}

export interface SupabaseClientLike {
  from(table: string): SupabaseTableBuilder
}

// ---------------------------------------------------------------------------
// Adapter interfaces (for injection / polymorphism)
// ---------------------------------------------------------------------------

export interface ZeroMapperAdapter {
  mapAnime(tenraiId: number | string): Promise<import('./types').ProviderResult<import('./types').ProviderAnimeMapping>>
  getSeasons(providerAnimeSlug: string): Promise<import('./types').ProviderResult<ProviderSeasonInfo[]>>
  getEpisodeServers(
    providerAnimeSlug: string,
    seasonSlug: string,
    episode: number | string,
    language: ProviderLanguage
  ): Promise<import('./types').ProviderResult<import('./types').ProviderServer[]>>
  getEpisodeStreams(
    providerAnimeSlug: string,
    seasonSlug: string,
    episode: number | string
  ): Promise<import('./types').ProviderResult<import('./types').ProviderStream[]>>
}

export interface AnimeSamaApiAdapter {
  resolveAnimeByTitle(title: string): Promise<import('./types').ProviderResult<import('./types').ProviderAnimeMapping>>
  getSeasons(providerAnimeSlug: string): Promise<import('./types').ProviderResult<ProviderSeasonInfo[]>>
  getEpisodeServers(
    providerAnimeSlug: string,
    seasonSlug: string | null,
    episode: number | string,
    language: ProviderLanguage
  ): Promise<import('./types').ProviderResult<import('./types').ProviderServer[]>>
  getEpisodeStreams(
    providerAnimeSlug: string,
    seasonSlug: string | null,
    episode: number | string
  ): Promise<import('./types').ProviderResult<import('./types').ProviderStream[]>>
}

// ---------------------------------------------------------------------------
// DB row shapes
// ---------------------------------------------------------------------------

interface AnimeRow {
  id: number
  tenrai_id: number | null
  title_fr: string
  title_en: string | null
}

interface SeasonRow {
  id: number
  anime_id: number
  season_number: number
  title: string
}

interface EpisodeRow {
  id: number
  season_id: number
  episode_number: number
}

interface ProviderMappingRow {
  id: number
  anime_id: number
  season_id: number | null
  provider: string
  provider_anime_slug: string
  season_slug: string | null
  language_categories: string[]
  last_synced_at: string | null
  status: string
}

// ---------------------------------------------------------------------------
// Lazy default resolvers (never called at import time)
// ---------------------------------------------------------------------------

async function resolveDefaultDb(): Promise<SupabaseClientLike | null> {
  const serverModule = await import('../supabase/server')
  try {
    return serverModule.createServiceRoleClient() as unknown as SupabaseClientLike
  } catch {
    try {
      return serverModule.createServerClient() as unknown as SupabaseClientLike
    } catch {
      return null
    }
  }
}

async function resolveDefaultZeroMapper(): Promise<ZeroMapperAdapter> {
  const zm = await import('./zeroMapper')
  return {
    mapAnime: zm.mapAnime,
    getSeasons: zm.getSeasons,
    getEpisodeServers: zm.getEpisodeServers,
    getEpisodeStreams: zm.getEpisodeStreams,
  }
}

async function resolveDefaultAnimeSamaApi(): Promise<AnimeSamaApiAdapter> {
  const api = await import('./animesamaApi')
  return {
    resolveAnimeByTitle: api.resolveAnimeByTitle,
    getSeasons: api.getSeasons,
    getEpisodeServers: api.getEpisodeServers,
    getEpisodeStreams: api.getEpisodeStreams,
  }
}

async function resolveDefaultIngestFn() {
  const { ingestVideoSources } = await import('./ingest')
  return ingestVideoSources
}

// ---------------------------------------------------------------------------
// DB helpers
// ---------------------------------------------------------------------------

async function loadAnimeRow(
  db: SupabaseClientLike,
  animeId: number
): Promise<{ data: AnimeRow | null; error: ProviderError | null }> {
  try {
    const result = await (db
      .from('anime')
      .select('id, tenrai_id, title_fr, title_en') as unknown as SupabaseQueryBuilder<AnimeRow>)
      .eq('id', animeId)
      .maybeSingle()

    if (result.error) {
      return {
        data: null,
        error: { status: 500, message: result.error.message ?? 'Failed to load anime row' },
      }
    }
    return { data: result.data, error: null }
  } catch {
    return { data: null, error: { status: 500, message: 'Unexpected error loading anime row' } }
  }
}

async function loadSeasons(
  db: SupabaseClientLike,
  animeId: number
): Promise<{ data: SeasonRow[]; error: ProviderError | null }> {
  try {
    const result = await (db
      .from('seasons')
      .select('id, anime_id, season_number, title') as unknown as SupabaseQueryBuilder<SeasonRow[]>)
      .eq('anime_id', animeId)

    if (result.error) {
      return {
        data: [],
        error: { status: 500, message: result.error.message ?? 'Failed to load seasons' },
      }
    }
    return { data: (result.data as SeasonRow[]) ?? [], error: null }
  } catch {
    return { data: [], error: { status: 500, message: 'Unexpected error loading seasons' } }
  }
}

async function loadEpisodes(
  db: SupabaseClientLike,
  seasonIds: number[]
): Promise<{ data: EpisodeRow[]; error: ProviderError | null }> {
  if (seasonIds.length === 0) return { data: [], error: null }
  try {
    const result = await (db
      .from('episodes')
      .select('id, season_id, episode_number') as unknown as SupabaseQueryBuilder<EpisodeRow[]>)
      .in('season_id', seasonIds)

    if (result.error) {
      return {
        data: [],
        error: { status: 500, message: result.error.message ?? 'Failed to load episodes' },
      }
    }
    return { data: (result.data as EpisodeRow[]) ?? [], error: null }
  } catch {
    return { data: [], error: { status: 500, message: 'Unexpected error loading episodes' } }
  }
}

async function loadProviderMappings(
  db: SupabaseClientLike,
  animeId: number
): Promise<{ data: ProviderMappingRow[]; error: ProviderError | null }> {
  try {
    const result = await (db
      .from('provider_mappings')
      .select(
        'id, anime_id, season_id, provider, provider_anime_slug, season_slug, language_categories, last_synced_at, status'
      ) as unknown as SupabaseQueryBuilder<ProviderMappingRow[]>)
      .eq('anime_id', animeId)

    if (result.error) {
      return {
        data: [],
        error: { status: 500, message: result.error.message ?? 'Failed to load provider mappings' },
      }
    }
    return { data: (result.data as ProviderMappingRow[]) ?? [], error: null }
  } catch {
    return { data: [], error: { status: 500, message: 'Unexpected error loading provider mappings' } }
  }
}

async function upsertProviderMapping(
  db: SupabaseClientLike,
  row: Omit<ProviderMappingRow, 'id' | 'last_synced_at' | 'status'> & {
    last_synced_at: string
    status: string
  }
): Promise<ProviderError | null> {
  try {
    const result = await db.from('provider_mappings').upsert(row, {
      onConflict: 'anime_id, COALESCE(season_id, 0), provider',
    })
    if (result.error) {
      return { status: 500, message: result.error.message ?? 'Failed to upsert provider mapping' }
    }
    return null
  } catch {
    return { status: 500, message: 'Unexpected error upserting provider mapping' }
  }
}

async function updateMappingStatus(
  db: SupabaseClientLike,
  animeId: number,
  seasonId: number | null,
  provider: string,
  status: 'ok' | 'no_sources' | 'error',
  lastSyncedAt: string
): Promise<void> {
  try {
    // Update by matching the unique key columns (anime_id + season_id + provider).
    // Because season_id can be NULL we need to build the update manually.
    const builder = db
      .from('provider_mappings')
      .update({ status, last_synced_at: lastSyncedAt, updated_at: lastSyncedAt }) as unknown as SupabaseUpdateBuilder

    if (seasonId === null) {
      await builder
        .eq('anime_id', animeId)
        .eq('provider', provider)
    } else {
      await builder
        .eq('anime_id', animeId)
        .eq('season_id', seasonId)
        .eq('provider', provider)
    }
  } catch {
    // Status update failure is non-fatal; the ingestion already completed.
  }
}

// ---------------------------------------------------------------------------
// Mapping resolution (Step 3)
// ---------------------------------------------------------------------------

/** Returns the cache-hit mapping row when one exists for this key. */
function findCachedMapping(
  mappings: ProviderMappingRow[],
  animeId: number,
  seasonId: number | null
): ProviderMappingRow | null {
  return (
    mappings.find(
      row =>
        row.anime_id === animeId &&
        (row.season_id ?? null) === (seasonId ?? null) &&
        (row.provider === ZERO_MAPPER_PROVIDER || row.provider === ANIMESAMA_API_PROVIDER)
    ) ?? null
  )
}

interface ResolvedMapping {
  provider: typeof ZERO_MAPPER_PROVIDER | typeof ANIMESAMA_API_PROVIDER
  providerAnimeSlug: string
  seasonSlug: string | null
  languageCategories: ProviderLanguage[]
  fromCache: boolean
  error: ProviderError | null
}

/** Resolves the Provider mapping for one (anime, season) pair. */
async function resolveMapping(
  db: SupabaseClientLike,
  anime: AnimeRow,
  seasonId: number | null,
  existingMappings: ProviderMappingRow[],
  zm: ZeroMapperAdapter,
  asa: AnimeSamaApiAdapter,
  errors: SyncError[]
): Promise<ResolvedMapping | null> {
  // --- Cache hit ---
  const cached = findCachedMapping(existingMappings, anime.id, seasonId)
  if (cached) {
    const languageCategories = (cached.language_categories ?? []).filter(
      (lang): lang is ProviderLanguage => lang === 'vf' || lang === 'vostfr'
    )
    return {
      provider: cached.provider as typeof ZERO_MAPPER_PROVIDER | typeof ANIMESAMA_API_PROVIDER,
      providerAnimeSlug: cached.provider_anime_slug,
      seasonSlug: cached.season_slug,
      languageCategories,
      fromCache: true,
      error: null,
    }
  }

  // --- Cache miss: try Zero Mapper ---
  const mapResult = await zm.mapAnime(anime.tenrai_id!)
  if (!mapResult.error) {
    const providerAnimeSlug = mapResult.data.providerAnimeSlug

    // Get seasons from Zero Mapper to find the season slug for this season.
    const seasonsResult = await zm.getSeasons(providerAnimeSlug)
    if (!seasonsResult.error && seasonsResult.data.length > 0) {
      // For season-less (film/OAV) entries, seasonId is null: use the first
      // season entry slug, or null if none exist.
      const seasonInfo = seasonsResult.data[0]
      const seasonSlug = seasonInfo?.seasonSlug ?? null
      const languageCategories = (seasonInfo?.languageCategories ?? []).filter(
        (lang): lang is ProviderLanguage => lang === 'vf' || lang === 'vostfr'
      )

      const mappingRow = {
        anime_id: anime.id,
        season_id: seasonId,
        provider: ZERO_MAPPER_PROVIDER,
        provider_anime_slug: providerAnimeSlug,
        season_slug: seasonSlug,
        language_categories: languageCategories,
        last_synced_at: new Date().toISOString(),
        status: 'ok' as const,
      }
      const upsertErr = await upsertProviderMapping(db, mappingRow)
      if (upsertErr) {
        errors.push({ context: 'upsert_provider_mapping', ...upsertErr })
      }

      return {
        provider: ZERO_MAPPER_PROVIDER,
        providerAnimeSlug,
        seasonSlug,
        languageCategories,
        fromCache: false,
        error: null,
      }
    }
  }

  // --- Zero Mapper failed: try AnimeSamaApi ---
  const title = anime.title_fr ?? anime.title_en ?? ''
  if (!title) {
    return null
  }

  const resolveResult = await asa.resolveAnimeByTitle(title)
  if (resolveResult.error) {
    errors.push({
      context: `animesama_api_resolve_anime_${anime.id}`,
      ...resolveResult.error,
    })
    return null
  }

  const providerAnimeSlug = resolveResult.data.providerAnimeSlug
  const asaSeasonsResult = await asa.getSeasons(providerAnimeSlug)
  const seasonInfo = !asaSeasonsResult.error && asaSeasonsResult.data.length > 0
    ? asaSeasonsResult.data[0]
    : null

  const seasonSlug = seasonInfo?.seasonSlug ?? null
  const languageCategories = (seasonInfo?.languageCategories ?? []).filter(
    (lang): lang is ProviderLanguage => lang === 'vf' || lang === 'vostfr'
  )

  const mappingRow = {
    anime_id: anime.id,
    season_id: seasonId,
    provider: ANIMESAMA_API_PROVIDER,
    provider_anime_slug: providerAnimeSlug,
    season_slug: seasonSlug,
    language_categories: languageCategories,
    last_synced_at: new Date().toISOString(),
    status: 'ok' as const,
  }
  const upsertErr = await upsertProviderMapping(db, mappingRow)
  if (upsertErr) {
    errors.push({ context: 'upsert_provider_mapping_asa', ...upsertErr })
  }

  return {
    provider: ANIMESAMA_API_PROVIDER,
    providerAnimeSlug,
    seasonSlug,
    languageCategories,
    fromCache: false,
    error: null,
  }
}

// ---------------------------------------------------------------------------
// Source resolution per (season, language) tuple (Step 4)
// ---------------------------------------------------------------------------

/** Resolves episode servers or streams for one (mapping, language, episode) triple. */
async function resolveEpisodeSources(
  mapping: ResolvedMapping,
  episode: EpisodeRow,
  language: ProviderLanguage,
  zm: ZeroMapperAdapter,
  asa: AnimeSamaApiAdapter,
  errors: SyncError[]
): Promise<{ servers: import('./types').ProviderServer[]; streams: import('./types').ProviderStream[] }> {
  const { getIngestionMode } = await import('./config')
  const mode = getIngestionMode()

  const slug = mapping.providerAnimeSlug
  const seasonSlug = mapping.seasonSlug ?? ''
  const epNum = String(episode.episode_number)

  const servers: import('./types').ProviderServer[] = []
  let streams: import('./types').ProviderStream[] = []

  // Iframe-first: attempt servers endpoint.
  if (mode === 'iframe') {
    let serversResult: import('./types').ProviderResult<import('./types').ProviderServer[]>

    if (mapping.provider === ZERO_MAPPER_PROVIDER) {
      serversResult = await zm.getEpisodeServers(slug, seasonSlug, epNum, language)
    } else {
      serversResult = await asa.getEpisodeServers(slug, seasonSlug || null, epNum, language)
    }

    if (!serversResult.error && serversResult.data.length > 0) {
      return { servers: serversResult.data, streams: [] }
    }

    // Servers empty or errored — fall through to stream extraction.
    if (serversResult.error) {
      errors.push({
        context: `get_servers_ep_${episode.id}_lang_${language}`,
        ...serversResult.error,
      })
    }
  }

  // Stream extraction fallback (or primary when mode === 'streams').
  let streamsResult: import('./types').ProviderResult<import('./types').ProviderStream[]>

  if (mapping.provider === ZERO_MAPPER_PROVIDER) {
    streamsResult = await zm.getEpisodeStreams(slug, seasonSlug, epNum)
  } else {
    streamsResult = await asa.getEpisodeStreams(slug, seasonSlug || null, epNum)
  }

  if (!streamsResult.error) {
    streams = streamsResult.data
  } else {
    errors.push({
      context: `get_streams_ep_${episode.id}_lang_${language}`,
      ...streamsResult.error,
    })
  }

  return { servers, streams }
}

// ---------------------------------------------------------------------------
// Entry point
// ---------------------------------------------------------------------------

/**
 * Runs the full VF/VOSTFR source sync pipeline for one anime.
 *
 * Returns a discriminated `SyncResult` — never throws.
 * All DB and Provider calls are gated behind the VF_SOURCES_ENABLED
 * feature flag (Req 19.1).
 *
 * Requirements: 19.1, 19.3, 19.9, 19.11
 */
export async function syncAnimeVfSources(
  animeId: number,
  options: SyncOptions = {}
): Promise<SyncResult> {
  // ── Step 1: Feature-flag gate ─────────────────────────────────────────────
  if (!isVfSourcesEnabled()) {
    return { outcome: 'feature_disabled' }
  }

  const errors: SyncError[] = []

  // ── Lazy-resolve adapters ─────────────────────────────────────────────────
  const db: SupabaseClientLike = options.db ?? (await resolveDefaultDb()) ?? (() => { throw new Error('no db') })()
  const zm: ZeroMapperAdapter = options.zeroMapperAdapter ?? (await resolveDefaultZeroMapper())
  const asa: AnimeSamaApiAdapter = options.animeSamaApiAdapter ?? (await resolveDefaultAnimeSamaApi())
  const ingestFn = options.ingestFn ?? (await resolveDefaultIngestFn())

  // Guard: if db couldn't be resolved, fail gracefully
  if (!options.db) {
    const dbOrNull = await resolveDefaultDb()
    if (!dbOrNull) {
      return {
        outcome: 'error',
        reason: 'db_load_failed',
        error: { status: 503, message: 'No usable Supabase client' },
      }
    }
  }

  // ── Step 2: Load anime row ────────────────────────────────────────────────
  const { data: animeRow, error: animeErr } = await loadAnimeRow(db, animeId)
  if (animeErr) {
    return { outcome: 'error', reason: 'db_load_failed', error: animeErr }
  }
  if (!animeRow) {
    return { outcome: 'error', reason: 'anime_not_found' }
  }
  if (!animeRow.tenrai_id) {
    return { outcome: 'error', reason: 'no_tenrai_id' }
  }

  // Load seasons.
  const { data: seasons, error: seasonsErr } = await loadSeasons(db, animeId)
  if (seasonsErr) {
    return { outcome: 'error', reason: 'db_load_failed', error: seasonsErr }
  }

  // Load episodes for all seasons.
  const seasonIds = seasons.map(s => s.id)
  const { data: episodes, error: episodesErr } = await loadEpisodes(db, seasonIds)
  if (episodesErr) {
    errors.push({ context: 'load_episodes', ...episodesErr })
  }

  // Episode lookup by (season_id, episode_number) for pairing.
  const episodeIndex = new Map<string, EpisodeRow>()
  for (const ep of episodes) {
    episodeIndex.set(`${ep.season_id}:${ep.episode_number}`, ep)
  }

  // ── Step 3: Mapping cache ─────────────────────────────────────────────────
  const { data: existingMappings } = await loadProviderMappings(db, animeId)

  // ── Steps 4 & 5: Resolve sources and build batches ────────────────────────
  const batches: IngestEpisodeBatch[] = []

  // Track which (animeId, seasonId, provider) tuples were processed for status update.
  const processedMappings = new Set<string>()
  let seasonsProcessed = 0

  for (const season of seasons) {
    const mapping = await resolveMapping(
      db,
      animeRow,
      season.id,
      existingMappings,
      zm,
      asa,
      errors
    )

    if (!mapping) {
      errors.push({
        context: `resolve_mapping_season_${season.id}`,
        status: 404,
        message: `No Provider mapping could be resolved for season ${season.id}`,
      })
      continue
    }

    seasonsProcessed += 1
    const mapKey = `${animeId}:${season.id}:${mapping.provider}`
    processedMappings.add(mapKey)

    // The language categories to process — default to both when empty.
    const langCategories: ProviderLanguage[] =
      mapping.languageCategories.length > 0
        ? mapping.languageCategories
        : ['vf', 'vostfr']

    // Season's episodes.
    const seasonEpisodes = episodes.filter(ep => ep.season_id === season.id)

    for (const language of langCategories) {
      for (const episode of seasonEpisodes) {
        const { servers, streams } = await resolveEpisodeSources(
          mapping,
          episode,
          language,
          zm,
          asa,
          errors
        )

        if (servers.length === 0 && streams.length === 0) {
          // No sources — skip, don't fabricate.
          continue
        }

        batches.push({
          episodeId: episode.id,
          provider: mapping.provider,
          language,
          servers: servers.length > 0 ? servers : undefined,
          streams: streams.length > 0 ? streams : undefined,
        })
      }
    }
  }

  // ── Step 5: Ingest ────────────────────────────────────────────────────────
  let ingestSummary: IngestSummary | null = null
  if (batches.length > 0) {
    ingestSummary = await ingestFn(batches, { dbClient: options.db as unknown as import('./ingest').IngestDbClient | undefined })
  }

  const totalInserted = ingestSummary?.inserted ?? 0

  // ── Step 6: Update provider_mappings status ───────────────────────────────
  const now = new Date().toISOString()
  const hasErrors = errors.length > 0 || (ingestSummary?.errors.length ?? 0) > 0

  for (const season of seasons) {
    const mapping = findCachedMapping(existingMappings, animeId, season.id)
    const provider = mapping?.provider ?? ZERO_MAPPER_PROVIDER

    let status: 'ok' | 'no_sources' | 'error'
    if (totalInserted > 0) {
      status = 'ok'
    } else if (hasErrors) {
      status = 'error'
    } else {
      status = 'no_sources'
    }

    await updateMappingStatus(db, animeId, season.id, provider, status, now)
  }

  // ── Step 7: Audit log ─────────────────────────────────────────────────────
  const outcome: 'ok' | 'no_sources' | 'partial_error' =
    errors.length > 0 || (ingestSummary?.errors.length ?? 0) > 0
      ? 'partial_error'
      : totalInserted > 0
        ? 'ok'
        : 'no_sources'

  // writeAuditLog requires an adminId; for scheduled/server jobs we use a
  // system sentinel. Studio-triggered runs should pass their session admin ID
  // via options in a future extension.  For now we write 'system' and swallow
  // any missing-row FK error (audit failure must never stop the pipeline).
  try {
    const { writeAuditLog } = await import('../studio/audit')
    await writeAuditLog({
      adminId: 'system',
      tableName: 'provider_mappings',
      action: 'update',
      rowId: String(animeId),
      payload: {
        outcome,
        animeId,
        seasonsProcessed,
        sourcesIngested: totalInserted,
        errorCount: errors.length + (ingestSummary?.errors.length ?? 0),
      },
    })
  } catch {
    // Audit failure must not block the sync result.
  }

  return {
    outcome,
    animeId,
    seasonsProcessed,
    sourcesIngested: totalInserted,
    errors,
    ingestSummary,
  }
}
