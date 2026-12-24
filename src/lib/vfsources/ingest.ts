// ============================================================
// YORU — VF/VOSTFR `video_sources` ingestion (server-side only)
//
// Writes resolved Provider outputs (embed servers and/or direct
// streams) into the `video_sources` table for the episodes of a
// sync run. Pure helpers (candidate selection + priority spread)
// are exported separately so the pipeline stays unit-testable
// without any database; every I/O goes through an injectable
// `IngestDbClient`, lazily resolved from the server Supabase
// module on first use — no network/DB access happens at import
// time.
//
// Ingestion contract:
//   - iframe-first: embed URLs → source_type='iframe',
//     iframe_authorised=true, needs_proxy=false (Req 19.4)
//   - mp4/hls streams → source_type from the stream, needs_proxy=true
//     ONLY when the Provider reports Referer/User-Agent/CORS needs
//     (Req 19.4)
//   - language exactly 'vf' | 'vostfr'; provider = the resolving
//     adapter's provider name constant; active=true (Req 19.4)
//   - priority spread from VF_LANGUAGE_PREFERENCE: preferred rows
//     get primary/secondary, other-language rows external/fallback,
//     so every preferred-language row outranks every other-language
//     row of the same episode (Req 19.5)
//   - idempotent: any (episode_id, url) already stored is skipped;
//     a duplicate-key insert error is treated as a skip, not a
//     failure (Req 19.6)
//   - hard cap of 4 rows per episode across the mixed
//     iframe/mp4/hls set (Req 19.6, 13.2)
//   - never fabricates rows: an episode with no resolved URL yields
//     no insert (Req 19.6)
//   - structured per-episode errors only — raw throws never escape
//
// Requirements: 19.4, 19.5, 19.6, 13.2
// ============================================================

import {
  getIngestionMode,
  getLanguagePreference,
  type VfIngestionMode,
  type VfLanguagePreference,
} from './config'
import { ZERO_MAPPER_PROVIDER } from './zeroMapper'
import { ANIMESAMA_API_PROVIDER } from './animesamaApi'
import type {
  ProviderError,
  ProviderLanguage,
  ProviderResult,
  ProviderServer,
  ProviderStream,
} from './types'

// --- Public types -----------------------------------------------------------

/** Provider names accepted on `video_sources.provider`. */
export type IngestProviderName =
  | typeof ZERO_MAPPER_PROVIDER
  | typeof ANIMESAMA_API_PROVIDER

/** Priority labels carried by `video_sources.priority`. */
export type IngestPriority = 'primary' | 'secondary' | 'external' | 'fallback'

/** Source types carried by `video_sources.source_type`. */
export type IngestSourceType = 'mp4' | 'hls' | 'iframe'

/**
 * One resolved ingestion batch for a single episode: the embed
 * servers and/or direct streams resolved by the sync pipeline,
 * together with the resolving adapter's provider name and the
 * language category the batch was resolved for. Streams carry no
 * native language label, so their rows use the batch language.
 */
export interface IngestEpisodeBatch {
  episodeId: number
  provider: IngestProviderName
  language: ProviderLanguage
  servers?: ProviderServer[]
  streams?: ProviderStream[]
}

/** Column shape of one `video_sources` insert performed here. */
export interface IngestVideoSourceRow {
  episode_id: number
  provider: IngestProviderName
  source_type: IngestSourceType
  url: string
  language: ProviderLanguage
  priority: IngestPriority
  active: boolean
  iframe_authorised: boolean
  needs_proxy: boolean
}

/** Per-episode error entry — the adapter `{ status, message }` shape. */
export interface IngestEpisodeError extends ProviderError {
  episodeId: number
}

/** Structured outcome returned to the sync pipeline — never a throw. */
export interface IngestSummary {
  inserted: number
  skippedDuplicates: number
  skippedCap: number
  /** Distinct episodes that received at least one new row in this run. */
  episodesTouched: number
  /** Fatal run-level error (e.g. no usable database client), if any. */
  fatal: ProviderError | null
  errors: IngestEpisodeError[]
}

// --- Database port (injectable, lazily resolved) ----------------------------

/** Snapshot of what an episode already holds before this run inserts. */
export interface IngestEpisodeState {
  urls: string[]
  count: number
}

/**
 * Minimal database port used by the ingestion. Real runs use the
 * Supabase adapter (`createSupabaseIngestDbClient`); tests inject
 * fakes — no Supabase dependency leaks into the pure logic.
 */
export interface IngestDbClient {
  loadEpisodeState(episodeId: number): Promise<ProviderResult<IngestEpisodeState>>
  insertVideoSource(
    row: IngestVideoSourceRow
  ): Promise<{ duplicate: boolean; error: ProviderError | null }>
}

// --- Structural Supabase typing (query-builder subset) ----------------------

interface SupabaseErrorLike {
  message?: string
  code?: string
  details?: string
  hint?: string
}

interface SupabaseResultLike<T> {
  data: T | null
  error: SupabaseErrorLike | null
  count?: number | null
}

interface SupabaseSelectBuilder
  extends PromiseLike<SupabaseResultLike<Array<{ url: string } | null>>> {
  eq(column: string, value: unknown): SupabaseSelectBuilder
}

interface SupabaseInsertBuilder extends PromiseLike<SupabaseResultLike<unknown>> {
  select(columns?: string): SupabaseInsertBuilder
}

interface SupabaseTableLike {
  select(
    columns: string,
    options?: { count?: 'exact'; head?: boolean }
  ): SupabaseSelectBuilder
  insert(values: object): SupabaseInsertBuilder
}

/** Structural subset of the Supabase client used by the adapter. */
export interface SupabaseLike {
  from(table: string): SupabaseTableLike
}

/**
 * Adapts a Supabase client (server or service-role — the Studio
 * video-sources write path) to the `IngestDbClient` port.
 */
export function createSupabaseIngestDbClient(client: SupabaseLike): IngestDbClient {
  return {
    async loadEpisodeState(episodeId: number) {
      try {
        const result = await client
          .from('video_sources')
          .select('url', { count: 'exact' })
          .eq('episode_id', episodeId)

        if (result.error) {
          return {
            data: null,
            error: dbError('count existing video_sources', result.error),
          }
        }

        const rows = Array.isArray(result.data) ? result.data : []
        const urls = rows
          .map(row => (row && typeof row.url === 'string' ? row.url : null))
          .filter((url): url is string => url !== null)
        const count =
          typeof result.count === 'number' && result.count >= 0 ? result.count : urls.length

        return { data: { urls, count }, error: null }
      } catch {
        return {
          data: null,
          error: { status: 500, message: 'video_sources read failed during ingestion' },
        }
      }
    },

    async insertVideoSource(row: IngestVideoSourceRow) {
      try {
        const result = await client.from('video_sources').insert(row).select('id')
        if (result.error) {
          // UNIQUE(episode_id, url) backstop: a concurrent duplicate insert
          // is a skip, never a run failure (Req 19.6).
          if (isDuplicateKeyError(result.error)) return { duplicate: true, error: null }
          return {
            duplicate: false,
            error: dbError('insert video_sources', result.error),
          }
        }
        return { duplicate: false, error: null }
      } catch {
        return {
          duplicate: false,
          error: { status: 500, message: 'video_sources insert failed during ingestion' },
        }
      }
    },
  }
}

/** Lazily resolves the write-path Supabase client (never at import time). */
async function resolveDefaultDbClient(): Promise<IngestDbClient | null> {
  const serverModule = await import('../supabase/server')
  try {
    return createSupabaseIngestDbClient(
      serverModule.createServiceRoleClient() as unknown as SupabaseLike
    )
  } catch {
    // Scheduled jobs have no cookie session; admin-triggered Studio syncs do.
    try {
      return createSupabaseIngestDbClient(
        serverModule.createServerClient() as unknown as SupabaseLike
      )
    } catch {
      return null
    }
  }
}

// --- Pure helpers (exported for unit tests) ---------------------------------

/**
 * One normalised insert candidate, before priority assignment.
 * Carries everything needed to build the `video_sources` row.
 */
export interface IngestCandidate {
  url: string
  sourceType: IngestSourceType
  language: ProviderLanguage
  iframeAuthorised: boolean
  needsProxy: boolean
}

/**
 * Selects the insert candidates of one batch, honouring
 * `VF_INGESTION_MODE` (Req 19.4/19.6):
 *
 * - `iframe` mode (default): embed rows only when servers were
 *   supplied; direct stream rows are used only when the batch
 *   carries no embed server — exactly the documented fallback
 *   (no usable embed, failed embed collection).
 * - `streams` mode: stream rows only when streams were supplied;
 *   embed rows are used only when the batch carries no stream.
 *
 * Embed URLs become `source_type='iframe'` with
 * `iframe_authorised=true` / `needs_proxy=false`; stream entries
 * keep their derived `source_type` (`mp4` | `hls`) and set
 * `needs_proxy` strictly from the Provider-reported
 * Referer/User-Agent/CORS flag. Entries without a usable absolute
 * http(s) URL are dropped — no fabricated rows (Req 19.6).
 */
export function selectIngestCandidates(
  batch: IngestEpisodeBatch,
  mode: VfIngestionMode
): IngestCandidate[] {
  const servers = Array.isArray(batch.servers) ? batch.servers : []
  const streams = Array.isArray(batch.streams) ? batch.streams : []

  const useServers =
    servers.length > 0 && (mode === 'iframe' || streams.length === 0)
  const useStreams = !useServers && streams.length > 0

  const candidates: IngestCandidate[] = []

  if (useServers) {
    for (const server of servers) {
      const url = normaliseUrl(server.url)
      if (!url) continue
      candidates.push({
        url,
        sourceType: 'iframe',
        language: server.language,
        iframeAuthorised: true,
        needsProxy: false,
      })
    }
  }

  if (useStreams) {
    for (const stream of streams) {
      const url = normaliseUrl(stream.url)
      if (!url) continue
      candidates.push({
        url,
        sourceType: stream.sourceType,
        language: batch.language,
        iframeAuthorised: false,
        needsProxy: stream.needsProxy === true,
      })
    }
  }

  return candidates
}

/**
 * Deterministic priority spread from the configured language
 * preference (Req 19.5):
 *
 * - first preferred-language candidate → `primary`
 * - remaining preferred-language candidates → `secondary`
 * - first other-language candidate → `external`
 * - remaining other-language candidates → `fallback`
 *
 * `primary` > `secondary` > `external` > `fallback` in player
 * fallback order, so every preferred-language row of an episode
 * outranks every other-language row of that episode. The input
 * order is preserved (candidates are pre-sorted preferred-first),
 * making the spread reproducible across runs.
 */
export function assignIngestPriorities(
  candidates: IngestCandidate[],
  preference: VfLanguagePreference
): IngestPriority[] {
  let preferredSeen = 0
  let otherSeen = 0

  return candidates.map(candidate => {
    if (candidate.language === preference) {
      preferredSeen += 1
      return preferredSeen === 1 ? 'primary' : 'secondary'
    }
    otherSeen += 1
    return otherSeen === 1 ? 'external' : 'fallback'
  })
}

// --- Entry point -------------------------------------------------------------

/** Optional overrides keeping the entry point pure/testable. */
export interface IngestOptions {
  dbClient?: IngestDbClient
  mode?: VfIngestionMode
  languagePreference?: VfLanguagePreference
}

/**
 * Ingests a resolved sync batch into `video_sources`.
 *
 * For every episode group the function writes at most the rows the
 * episode can still accept: existing `(episode_id, url)` pairs are
 * skipped (idempotent sync), the episode stops receiving rows once
 * it holds 4 across the mixed iframe/mp4/hls set, preferred-language
 * rows are inserted before other-language rows so cap truncation
 * never demotes the preferred language, and episodes without a
 * resolved URL produce no row at all. Database failures surface as
 * per-episode structured errors; nothing is ever thrown to the
 * caller (Req 19.4, 19.5, 19.6, 13.2).
 */
export async function ingestVideoSources(
  batches: IngestEpisodeBatch[],
  options: IngestOptions = {}
): Promise<IngestSummary> {
  const summary: IngestSummary = {
    inserted: 0,
    skippedDuplicates: 0,
    skippedCap: 0,
    episodesTouched: 0,
    fatal: null,
    errors: [],
  }

  const mode = options.mode ?? getIngestionMode()
  const preference = options.languagePreference ?? getLanguagePreference()

  const dbClient = options.dbClient ?? (await resolveDefaultDbClient())
  if (!dbClient) {
    summary.fatal = {
      status: 503,
      message: 'No usable Supabase client for VF source ingestion',
    }
    return summary
  }

  // Per-episode run state: dedupe set + live row count across batches.
  const episodeStates = new Map<
    number,
    { seenUrls: Set<string>; rowCount: number; touched: boolean }
  >()

  for (const batch of Array.isArray(batches) ? batches : []) {
    if (
      !batch ||
      !Number.isInteger(batch.episodeId) ||
      batch.episodeId <= 0 ||
      !isKnownProvider(batch.provider) ||
      (batch.language !== 'vf' && batch.language !== 'vostfr')
    ) {
      summary.errors.push({
        episodeId: Number.isInteger(batch?.episodeId) ? batch.episodeId : 0,
        status: 422,
        message: 'ingestVideoSources: invalid episode identifier, provider, or language',
      })
      continue
    }

    const candidates = selectIngestCandidates(batch, mode)
    const inputCount =
      (Array.isArray(batch.servers) ? batch.servers.length : 0) +
      (Array.isArray(batch.streams) ? batch.streams.length : 0)
    const droppedInvalid = inputCount - candidates.length
    if (droppedInvalid > 0) {
      summary.errors.push({
        episodeId: batch.episodeId,
        status: 422,
        message: `ingestVideoSources: dropped ${droppedInvalid} entries without a usable http(s) URL`,
      })
    }

    // Nothing resolved → no fabricated rows (Req 19.6).
    if (candidates.length === 0) continue

    let state = episodeStates.get(batch.episodeId)
    if (!state) {
      const loaded = await dbClient.loadEpisodeState(batch.episodeId)
      if (loaded.error) {
        summary.errors.push({ episodeId: batch.episodeId, ...loaded.error })
        continue
      }
      state = {
        seenUrls: new Set(loaded.data.urls),
        rowCount: loaded.data.count,
        touched: false,
      }
      episodeStates.set(batch.episodeId, state)
    }

    // Preferred language first: cap truncation can only cut rows the
    // player would try last (Req 19.5). Stable sort keeps input order.
    const ordered = [...candidates].sort(
      (a, b) => Number(a.language !== preference) - Number(b.language !== preference)
    )
    const priorities = assignIngestPriorities(ordered, preference)

    for (let index = 0; index < ordered.length; index += 1) {
      const candidate = ordered[index]

      if (state.seenUrls.has(candidate.url)) {
        summary.skippedDuplicates += 1
        continue
      }

      if (state.rowCount >= MAX_SOURCES_PER_EPISODE) {
        summary.skippedCap += 1
        continue
      }

      const row: IngestVideoSourceRow = {
        episode_id: batch.episodeId,
        provider: batch.provider,
        source_type: candidate.sourceType,
        url: candidate.url,
        language: candidate.language,
        priority: priorities[index],
        active: true,
        iframe_authorised: candidate.iframeAuthorised,
        needs_proxy: candidate.needsProxy,
      }

      const inserted = await dbClient.insertVideoSource(row)
      state.seenUrls.add(candidate.url)

      if (inserted.error) {
        summary.errors.push({ episodeId: batch.episodeId, ...inserted.error })
        continue
      }
      if (inserted.duplicate) {
        summary.skippedDuplicates += 1
        continue
      }

      summary.inserted += 1
      state.rowCount += 1
      state.touched = true
    }
  }

  summary.episodesTouched = Array.from(episodeStates.values()).filter(
    state => state.touched
  ).length

  return summary
}

// --- Internal helpers --------------------------------------------------------

/** Documented cap shared with the Studio video-sources route (Req 13.2). */
const MAX_SOURCES_PER_EPISODE = 4

function isKnownProvider(provider: unknown): provider is IngestProviderName {
  return provider === ZERO_MAPPER_PROVIDER || provider === ANIMESAMA_API_PROVIDER
}

/** Keeps only absolute http(s) URLs; everything else is unusable. */
function normaliseUrl(raw: string): string | null {
  const trimmed = typeof raw === 'string' ? raw.trim() : ''
  if (trimmed === '') return null
  try {
    const url = new URL(trimmed)
    if (url.protocol !== 'http:' && url.protocol !== 'https:') return null
    return trimmed
  } catch {
    return null
  }
}

/** Shapes a Supabase error into the structured Provider contract. */
function dbError(context: string, error: SupabaseErrorLike): ProviderError {
  const message =
    typeof error.message === 'string' && error.message.trim() !== ''
      ? error.message
      : `Supabase ${context} failed during VF ingestion`
  return { status: 500, message }
}

/** Detects a UNIQUE(episode_id, url) violation (PostgREST/Postgres shapes). */
function isDuplicateKeyError(error: SupabaseErrorLike): boolean {
  const haystack = [error.message, error.details, error.hint, error.code]
    .filter((field): field is string => typeof field === 'string')
    .join(' ')
    .toLowerCase()

  return (
    haystack.includes('unique_episode_url') ||
    haystack.includes('duplicate key') ||
    haystack.includes('violates unique constraint') ||
    error.code === '23505'
  )
}
