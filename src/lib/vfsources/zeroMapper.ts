// ============================================================
// YORU — Zero Mapper adapter (server-side only)
//
// Primary VF/VOSTFR Provider adapter. Calls the self-hosted Zero
// Mapper instance configured through `getProviderBaseUrl()` via the
// shared `vfsources/client.ts` (fully decoupled from the Tenrai
// client). Every call returns the structured `ProviderResult<T>`
// union — adapters never throw raw stack traces (Req 19.9).
//
// Endpoints used:
//   GET  /map                                           → anime mapping
//   GET  /animesama/map/:id                              → seasons/categories
//   GET  /animesama/servers/:id/:episode?season=&category= → embed servers
//        (PRIMARY iframe ingestion input)
//   GET  /animesama/hls/:id/:episode?season=             → direct streams
//        (FALLBACK extraction only)
//
// Payload parsing is tolerant: unknown fields are ignored, missing
// optional fields default (null / empty / derived), and each endpoint
// has an explicit TypeScript interface in `types.ts`.
//
// Requirements: 19.1, 19.9
// ============================================================

import { getProviderBaseUrl } from './config'
import { getProviderClient } from './client'
import type {
  ProviderAnimeMapping,
  ProviderCategoryParam,
  ProviderLanguage,
  ProviderResult,
  ProviderSeasonInfo,
  ProviderServer,
  ProviderStream,
  ProviderStreamHeaders,
  ZeroMapPayload,
  ZeroSeasonsPayload,
  ZeroServersPayload,
  ZeroStreamsPayload,
} from './types'

/** Provider name recorded on `provider_mappings.provider`. */
export const ZERO_MAPPER_PROVIDER = 'zero-mapper-animesama' as const

// --- Category mapping (centralised, documented) ----------------------------

/**
 * Maps a YORU language label to the servers-endpoint `category` param.
 *
 * `vostfr` (original audio + French subs) is served by the Provider under
 * the `sub` (subtitled) category, and `vf` (French dub) under `dub`
 * (dubbed). This helper is the single place that translation lives —
 * sync/ingest code must always go through it instead of inlining its
 * own `sub`/`dub` logic.
 */
export function languageToCategoryParam(language: ProviderLanguage): ProviderCategoryParam {
  return language === 'vf' ? 'dub' : 'sub'
}

/**
 * Inverse of {@link languageToCategoryParam}: maps a servers-endpoint
 * `category` param back to the YORU language label. Unknown values
 * resolve to `vostfr`, the documented default language preference.
 */
export function categoryParamToLanguage(category: string): ProviderLanguage {
  const normalised = category.trim().toLowerCase()
  if (normalised === 'dub' || normalised === 'vf') return 'vf'
  return 'vostfr'
}

// --- Shared plumbing --------------------------------------------------------

/** Isolated Zero Mapper client, resolved lazily per call (never at import). */
function resolveClient():
  | { ok: true; get: ReturnType<typeof getProviderClient>['get'] }
  | { ok: false; error: { status: number; message: string } } {
  const baseUrl = getProviderBaseUrl()
  if (!baseUrl) {
    return {
      ok: false,
      error: {
        status: 503,
        message: 'Zero Mapper base URL is not configured (VF_PROVIDER_BASE_URL)',
      },
    }
  }
  return { ok: true, get: getProviderClient(baseUrl).get }
}

// --- Normalisation helpers (tolerant payload parsing) ----------------------

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

/** Extracts the first present string among candidate field names. */
function pickString(source: Record<string, unknown>, keys: string[]): string | null {
  for (const key of keys) {
    const value = source[key]
    if (typeof value === 'string' && value.trim() !== '') return value.trim()
  }
  return null
}

/** Extracts the first present positive integer among candidate fields. */
function pickCount(source: Record<string, unknown>, keys: string[]): number | null {
  for (const key of keys) {
    const value = source[key]
    if (typeof value === 'number' && Number.isInteger(value) && value >= 0) {
      return value
    }
  }
  return null
}

/** Unwraps `{ data: … }` shells into the candidate payload value. */
function unwrapPayload(payload: unknown, keys: string[]): unknown[] {
  let current: unknown = payload
  for (let depth = 0; depth < 4; depth += 1) {
    if (!isRecord(current)) break
    const node: Record<string, unknown> = current
    const container = keys.find(key => Array.isArray(node[key]))
    if (container !== undefined) return node[container] as unknown[]
    const nested = node.data
    if (nested === undefined) break
    current = nested
  }
  return Array.isArray(current) ? current : []
}

function coerceLanguage(value: unknown): ProviderLanguage | null {
  if (typeof value !== 'string') return null
  const normalised = value.trim().toLowerCase()
  if (normalised === 'vf' || normalised === 'dub' || normalised === 'fr') return 'vf'
  if (
    normalised === 'vostfr' ||
    normalised === 'vost' ||
    normalised === 'sub' ||
    normalised === 'subbed'
  ) {
    return 'vostfr'
  }
  return null
}

/** Collects language categories advertised for one season entry. */
function readLanguageCategories(entry: Record<string, unknown>): ProviderLanguage[] {
  const languages = new Set<ProviderLanguage>()

  const categories = entry.languageCategories ?? entry.language_categories
  if (Array.isArray(categories)) {
    for (const category of categories) {
      const language = coerceLanguage(category)
      if (language) languages.add(language)
    }
  } else if (typeof categories === 'string') {
    const language = coerceLanguage(categories)
    if (language) languages.add(language)
  }

  const languagesField = entry.languages ?? entry.categories ?? entry.langs
  if (Array.isArray(languagesField)) {
    for (const item of languagesField) {
      const language = coerceLanguage(item)
      if (language) languages.add(language)
    }
  }

  // Boolean flags such as `{ vf: true, vostfr: false }`.
  if (entry.vf === true) languages.add('vf')
  if (entry.vostfr === true || entry.vost === true) languages.add('vostfr')

  return Array.from(languages)
}

// --- Endpoint adapters -------------------------------------------------------

/**
 * Resolves the AnimeSama provider slug for an Anime.
 *
 * Calls `/map`, passing the Anime's `tenrai_id` as the MAL identifier
 * (`type=mal&id=<tenraiId>`). Returns the resolved slug wrapped in a
 * `ProviderAnimeMapping` carrying the Zero Mapper provider name, or a
 * structured error when the Provider fails or reports no mapping.
 */
export async function mapAnime(
  tenraiId: number | string
): Promise<ProviderResult<ProviderAnimeMapping>> {
  const client = resolveClient()
  if (!client.ok) return { data: null, error: client.error }

  const id = typeof tenraiId === 'number' ? String(Math.trunc(tenraiId)) : tenraiId.trim()
  if (id === '') {
    return {
      data: null,
      error: { status: 400, message: 'mapAnime: missing tenrai_id identifier' },
    }
  }

  const result = await client.get<ZeroMapPayload>('/map', {
    type: 'mal',
    id,
  })
  if (result.error) return { data: null, error: result.error }

  const payload = result.data
  const slug =
    pickString(payload, [
      'slug',
      'animesamaSlug',
      'animesama_slug',
      'providerAnimeSlug',
      'provider_anime_slug',
    ]) ??
    (isRecord(payload.data)
      ? pickString(payload.data, ['slug', 'animesamaSlug', 'animesama_slug'])
      : null) ??
    (Array.isArray(payload.mappings)
      ? payload.mappings
          .filter(isRecord)
          .map<string | null>(entry =>
            pickString(entry, ['slug', 'providerAnimeSlug', 'provider_anime_slug'])
          )
          .find(slugCandidate => slugCandidate !== null) ?? null
      : null)

  if (!slug) {
    return {
      data: null,
      error: {
        status: 404,
        message: 'Zero Mapper returned no AnimeSama slug for this anime',
      },
    }
  }

  return {
    data: { provider: ZERO_MAPPER_PROVIDER, providerAnimeSlug: slug },
    error: null,
  }
}

/**
 * Lists the seasons available for a mapped AnimeSama slug.
 *
 * Calls `/animesama/map/:id`; returns season slugs together with the
 * VOSTFR/VF language categories and episode counts advertised by the
 * Provider for each season.
 */
export async function getSeasons(
  providerAnimeSlug: string
): Promise<ProviderResult<ProviderSeasonInfo[]>> {
  const client = resolveClient()
  if (!client.ok) return { data: null, error: client.error }

  const slug = providerAnimeSlug.trim()
  if (slug === '') {
    return {
      data: null,
      error: { status: 400, message: 'getSeasons: missing provider anime slug' },
    }
  }

  const result = await client.get<ZeroSeasonsPayload>(
    `/animesama/map/${encodeURIComponent(slug)}`
  )
  if (result.error) return { data: null, error: result.error }

  const entries = unwrapPayload(result.data, ['seasons'])

  const seasons: ProviderSeasonInfo[] = []
  for (const entry of entries) {
    if (!isRecord(entry)) continue
    const seasonSlug =
      pickString(entry, ['seasonSlug', 'season_slug', 'slug', 'season', 'id']) ??
      pickString(entry, ['name', 'title'])
    if (!seasonSlug) continue

    seasons.push({
      seasonSlug,
      languageCategories: readLanguageCategories(entry),
      episodeCount: pickCount(entry, ['episodes', 'episodeCount', 'episode_count', 'count']),
    })
  }

  return { data: seasons, error: null }
}

/**
 * Collects the embeddable servers available for one episode.
 *
 * Calls `/animesama/servers/:id/:episode?season=<seasonSlug>&category=<sub|dub>`,
 * translating the requested `language` label into the endpoint's
 * `category` param through the centralised mapping helpers. This is the
 * PRIMARY ingestion input: each returned server carries its `serverType`
 * (sibnet, vidmoly, sendvid, smoothpre, …) and an embeddable player URL,
 * normalised into the shared `ProviderServer` type.
 */
export async function getEpisodeServers(
  providerAnimeSlug: string,
  seasonSlug: string,
  episode: number | string,
  language: ProviderLanguage
): Promise<ProviderResult<ProviderServer[]>> {
  const client = resolveClient()
  if (!client.ok) return { data: null, error: client.error }

  const slug = providerAnimeSlug.trim()
  const season = seasonSlug.trim()
  const episodeParam =
    typeof episode === 'number' ? String(Math.trunc(episode)) : episode.trim()
  if (slug === '' || season === '' || episodeParam === '') {
    return {
      data: null,
      error: {
        status: 400,
        message: 'getEpisodeServers: missing slug, season, or episode',
      },
    }
  }

  const params: Record<string, string> = {
    season,
    category: languageToCategoryParam(language),
  }

  const result = await client.get<ZeroServersPayload>(
    `/animesama/servers/${encodeURIComponent(slug)}/${encodeURIComponent(episodeParam)}`,
    params
  )
  if (result.error) return { data: null, error: result.error }

  const entries = unwrapPayload(result.data, ['servers', 'sources'])

  const servers: ProviderServer[] = []
  for (const entry of entries) {
    if (!isRecord(entry)) continue
    const url = pickString(entry, [
      'url',
      'embedUrl',
      'embed_url',
      'playerUrl',
      'player_url',
      'link',
      'iframe',
    ])
    if (!url) continue

    const serverType =
      pickString(entry, ['serverType', 'server_type', 'type', 'host', 'provider', 'name']) ??
      deriveServerTypeFromUrl(url) ??
      'unknown'

    const entryLanguage =
      coerceLanguage(entry.language) ??
      coerceLanguage(entry.lang) ??
      coerceLanguage(entry.category) ??
      language

    servers.push({ serverType, url, language: entryLanguage })
  }

  return { data: servers, error: null }
}

/**
 * Extracts direct stream URLs for one episode — FALLBACK path only.
 *
 * Calls `/animesama/hls/:id/:episode?season=<seasonSlug>`; normalises
 * the direct `.m3u8`/`.mp4` URLs into the shared `ProviderStream`
 * type, carrying quality info when reported and the Referer/User-Agent
 * headers the upstream host requires (`needsProxy` true only when such
 * requirements are reported).
 */
export async function getEpisodeStreams(
  providerAnimeSlug: string,
  seasonSlug: string,
  episode: number | string
): Promise<ProviderResult<ProviderStream[]>> {
  const client = resolveClient()
  if (!client.ok) return { data: null, error: client.error }

  const slug = providerAnimeSlug.trim()
  const season = seasonSlug.trim()
  const episodeParam =
    typeof episode === 'number' ? String(Math.trunc(episode)) : episode.trim()
  if (slug === '' || season === '' || episodeParam === '') {
    return {
      data: null,
      error: {
        status: 400,
        message: 'getEpisodeStreams: missing slug, season, or episode',
      },
    }
  }

  const result = await client.get<ZeroStreamsPayload>(
    `/animesama/hls/${encodeURIComponent(slug)}/${encodeURIComponent(episodeParam)}`,
    { season }
  )
  if (result.error) return { data: null, error: result.error }

  const entries = unwrapPayload(result.data, ['streams', 'sources', 'hls'])

  const streams: ProviderStream[] = []
  for (const entry of entries) {
    const record = isRecord(entry) ? entry : { url: entry }
    const url = pickString(record, ['url', 'link', 'src', 'file', 'stream'])
    if (!url) continue

    const quality = pickString(record, ['quality', 'label', 'resolution', 'height'])

    const headers = readStreamHeaders(record)

    const needsProxyFlag = record.needsProxy ?? record.needs_proxy ?? record.proxy
    const needsProxy =
      needsProxyFlag === true ||
      needsProxyFlag === 'true' ||
      Object.keys(headers).length > 0

    streams.push({
      url,
      quality,
      sourceType: deriveSourceTypeFromUrl(url),
      headers,
      needsProxy,
    })
  }

  return { data: streams, error: null }
}

// --- Internal helpers --------------------------------------------------------

/** Reads upstream Referer/User-Agent requirements from a stream entry. */
function readStreamHeaders(record: Record<string, unknown>): ProviderStreamHeaders {
  const headers: ProviderStreamHeaders = {}

  const referer =
    pickString(record, ['referer', 'Referer', 'referee']) ??
    (isRecord(record.headers)
      ? pickString(record.headers as Record<string, unknown>, [
          'Referer',
          'referer',
        ])
      : null)
  const userAgent =
    pickString(record, ['userAgent', 'user_agent', 'ua']) ??
    (isRecord(record.headers)
      ? pickString(record.headers as Record<string, unknown>, [
          'User-Agent',
          'user-agent',
          'userAgent',
        ])
      : null)

  if (referer) headers.Referer = referer
  if (userAgent) headers['User-Agent'] = userAgent

  return headers
}

/** Derives the source type from the stream URL extension (default hls). */
function deriveSourceTypeFromUrl(url: string): 'mp4' | 'hls' {
  const path = url.split(/[?#]/)[0]
  if (path.toLowerCase().endsWith('.mp4')) return 'mp4'
  return 'hls'
}

/** Best-effort serverType guess from an embed URL host. */
function deriveServerTypeFromUrl(url: string): string | null {
  try {
    const host = new URL(url).hostname.replace(/^www\./, '')
    const known = ['sibnet', 'vidmoly', 'sendvid', 'smoothpre']
    const match = known.find(candidate => host.includes(candidate))
    return match ?? host.split('.')[0] ?? null
  } catch {
    return null
  }
}
