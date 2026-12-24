// ============================================================
// YORU — VF/VOSTFR Provider shared types (server-side only)
//
// Dependency-free type contracts shared by every VF Provider
// adapter (Zero Mapper primary, AnimeSamaApi fallback) and by
// the sync/ingestion pipeline. Endpoint payload interfaces are
// intentionally tolerant: unknown fields are ignored and
// optional fields are defaulted during normalisation in the
// adapters, never here.
//
// Requirements: 19.1, 19.9
// ============================================================

/** Language labels carried by ingested `video_sources.language`. */
export type ProviderLanguage = 'vf' | 'vostfr'

/** Query-param category used by the servers endpoint (`sub` | `dub`). */
export type ProviderCategoryParam = 'sub' | 'dub'

/** Source types produced by Provider extraction. */
export type ProviderSourceType = 'mp4' | 'hls' | 'iframe'

/** Structured error shape — mirrors the Tenrai client contract. */
export interface ProviderError {
  status: number
  message: string
}

/**
 * Discriminated result union returned by every adapter call.
 * Adapters never throw raw stack traces to their callers.
 */
export type ProviderResult<T> =
  | { data: T; error: null }
  | { data: null; error: ProviderError }

// --- Mapping info ----------------------------------------------------------

/** Anime-level mapping resolved from `/map` (tenrai_id → provider slug). */
export interface ProviderAnimeMapping {
  provider: 'zero-mapper-animesama' | 'animesama-api'
  providerAnimeSlug: string
}

/** Season-level mapping resolved from `/animesama/map/:id`. */
export interface ProviderSeasonInfo {
  seasonSlug: string
  languageCategories: ProviderLanguage[]
  episodeCount: number | null
}

// --- Server entries (primary iframe ingestion input) -----------------------

/**
 * One embeddable player URL returned by the servers endpoint.
 * `serverType` is the video host family (sibnet, vidmoly,
 * sendvid, smoothpre, …); `url` is the embeddable iframe player
 * URL; `language` is the VF/VOSTFR category the server serves.
 */
export interface ProviderServer {
  serverType: string
  url: string
  language: ProviderLanguage
}

// --- Stream entries (fallback extraction only) -----------------------------

/** Upstream headers required to fetch the stream URL. */
export interface ProviderStreamHeaders {
  Referer?: string
  'User-Agent'?: string
  [header: string]: string | undefined
}

/**
 * One direct `.m3u8`/`.mp4` URL returned by the hls endpoint.
 * `quality` is null when the Provider reports none;
 * `sourceType` derives from the URL extension;
 * `needsProxy` is true only when the Provider reports required
 * Referer/User-Agent headers or CORS restrictions.
 */
export interface ProviderStream {
  url: string
  quality: string | null
  sourceType: Exclude<ProviderSourceType, 'iframe'>
  headers: ProviderStreamHeaders
  needsProxy: boolean
}

// --- Raw endpoint payload contracts (tolerant) ------------------------------

/** Raw `/map` payload — only the AnimeSama slug is consumed. */
export interface ZeroMapPayload {
  slug?: string
  animesamaSlug?: string
  animesama_slug?: string
  providerAnimeSlug?: string
  provider_anime_slug?: string
  data?: { slug?: string } | ZeroMapPayload | null
  mappings?: Array<{ provider?: string; slug?: string }>
  [field: string]: unknown
}

/** Raw `/animesama/map/:id` payload — seasons with language categories. */
export interface ZeroSeasonsPayload {
  seasons?: unknown[]
  data?: unknown[] | ZeroSeasonsPayload | null
  [field: string]: unknown
}

/** Raw `/animesama/servers/:id/:episode` payload — embeddable servers. */
export interface ZeroServersPayload {
  servers?: unknown[]
  data?: unknown[] | ZeroServersPayload | null
  [field: string]: unknown
}

/** Raw `/animesama/hls/:id/:episode` payload — direct stream URLs. */
export interface ZeroStreamsPayload {
  streams?: unknown[]
  sources?: unknown[]
  hls?: unknown[]
  data?: unknown[] | ZeroStreamsPayload | null
  [field: string]: unknown
}

// --- AnimeSamaApi fallback provider shared contracts -----------------------

/**
 * One catalogue search candidate returned by the AnimeSamaApi fallback
 * adapter: the entry's display title, its alternate/synonym titles, and
 * the Provider-side catalogue slug (plus optional catalogue link) used
 * by later info/season/episode/server calls.
 */
export interface ProviderSearchCandidate {
  slug: string
  title: string | null
  alternateTitles: string[]
  url: string | null
  languages: ProviderLanguage[]
}

/** One episode entry of a per-season / per-film episode list. */
export interface ProviderEpisodeInfo {
  episode: string
  title: string | null
}

// --- AnimeSamaApi raw payload contracts (tolerant) --------------------------

/** Raw search payload — result arrays or a slug-keyed catalogue map. */
export interface SamaSearchPayload {
  results?: unknown[]
  animes?: unknown[]
  items?: unknown[]
  list?: unknown[]
  catalogue?: Record<string, unknown> | unknown[]
  data?: unknown[] | SamaSearchPayload | null
  [field: string]: unknown
}

/** Raw anime-info payload — seasons plus films/OAV (season-less) entries. */
export interface SamaInfoPayload {
  seasons?: unknown[]
  films?: unknown[]
  oav?: unknown[]
  oavs?: unknown[]
  entries?: unknown[]
  data?: SamaInfoPayload | null
  [field: string]: unknown
}

/** Raw episode-list payload — season/film episode identifiers. */
export interface SamaEpisodesPayload {
  episodes?: unknown[] | Record<string, unknown>
  eps?: unknown[]
  episodeList?: unknown[]
  data?: unknown[] | SamaEpisodesPayload | null
  [field: string]: unknown
}

/** Raw servers payload — embeddable player URLs per host. */
export interface SamaServersPayload {
  servers?: unknown[]
  players?: unknown[]
  embeds?: unknown[]
  sources?: unknown[]
  data?: unknown[] | SamaServersPayload | null
  [field: string]: unknown
}

/** Raw streams payload — direct Mp4/M3U8 URLs (arrays or quality maps). */
export interface SamaStreamsPayload {
  streams?: unknown[] | Record<string, unknown>
  sources?: unknown[]
  mp4?: unknown[] | Record<string, unknown>
  m3u8?: unknown[] | Record<string, unknown>
  hls?: unknown[] | Record<string, unknown>
  files?: unknown[]
  data?: unknown[] | SamaStreamsPayload | null
  [field: string]: unknown
}
