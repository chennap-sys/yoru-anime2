// ============================================================
// YORU — AnimeSamaApi fallback provider adapter (server-side only)
//
// FALLBACK CONTRACT (applied by the sync pipeline, never here):
// this adapter is consulted ONLY when the Zero Mapper primary
// Provider errors or returns an empty VF/VOSTFR result. Its own
// failures surface as structured `{ status, message }` errors and
// ingest nothing — no fabricated rows are ever produced, and on a
// double failure (Zero Mapper + AnimeSamaApi) the pipeline records
// `status='error'` on the mapping.
//
// The AnimeSamaApi instance is a self-hosted Flask wrapper whose
// endpoints are reverse-engineered and shape-unstable. Every payload
// is therefore parsed tolerantly: unknown fields are ignored,
// optional fields default (null / empty / derived), each endpoint has
// an explicit TypeScript interface in `types.ts`, and an unexpected
// payload shape resolves to a structured error rather than a throw.
// Every call returns the structured `ProviderResult<T>` union — the
// adapter never leaks raw stack traces (Req 19.9).
//
// Callable surface (mirrors the Zero Mapper adapter so the sync
// pipeline can treat Providers polymorphically):
//   searchAnime(title)                                  → fuzzy catalogue
//        candidates (title, alternate titles, slug/link)
//   resolveAnimeByTitle(title)                          → provider mapping
//   getAnimeInfo(slug) / getSeasons(slug)               → series seasons
//        AND films/OAV season-less entries
//   getEpisodes(slug, seasonSlug?)                      → per-season/film
//        episode lists
//   getEpisodeServers(slug, seasonSlug|null, ep, lang)  → embeddable player
//        URLs for Sibnet/Vidmoly/SmoothPre/SendVid hosts — the
//        PREFERRED path feeding iframe ingestion
//   getEpisodeStreams(slug, seasonSlug|null, ep, lang?) → direct Mp4/M3U8
//        resolution — stream-extraction FALLBACK only
//
// All returned entries carry native VF/VOSTFR language labels.
// Server-side only; the HTTP client is resolved lazily per call, so
// no network call happens at import time.
//
// Requirements: 19.1, 19.9
// ============================================================

import { getFallbackBaseUrl } from './config'
import { getProviderClient, type ProviderClient } from './client'
import type {
  ProviderAnimeMapping,
  ProviderEpisodeInfo,
  ProviderError,
  ProviderLanguage,
  ProviderResult,
  ProviderSearchCandidate,
  ProviderSeasonInfo,
  ProviderServer,
  ProviderStream,
  ProviderStreamHeaders,
  SamaEpisodesPayload,
  SamaInfoPayload,
  SamaSearchPayload,
  SamaServersPayload,
  SamaStreamsPayload,
} from './types'

/** Provider name recorded on `provider_mappings.provider`. */
export const ANIMESAMA_API_PROVIDER = 'animesama-api' as const

/** Catalogue entry flavour: a series season, a film, or an OAV. */
export type AnimeSamaEntryKind = 'season' | 'film' | 'oav'

/**
 * One catalogue entry of an AnimeSamaApi anime: a series season, a
 * film, or an OAV. Films/OAVs are the season-less entries — their
 * `seasonSlug` is the film/OAV slug used by the episodes/servers
 * endpoints, so downstream code treats them like seasons.
 */
export interface AnimeSamaCatalogEntry extends ProviderSeasonInfo {
  kind: AnimeSamaEntryKind
  title: string | null
}

/** Anime-level info resolved from the AnimeSamaApi catalogue. */
export interface AnimeSamaAnimeInfo {
  slug: string
  title: string | null
  alternateTitles: string[]
  entries: AnimeSamaCatalogEntry[]
}

// --- Shared plumbing --------------------------------------------------------

/** Isolated AnimeSamaApi client, resolved lazily per call (never at import). */
function resolveClient():
  | { ok: true; client: ProviderClient }
  | { ok: false; error: ProviderError } {
  const baseUrl = getFallbackBaseUrl()
  if (!baseUrl) {
    return {
      ok: false,
      error: {
        status: 503,
        message:
          'AnimeSamaApi fallback base URL is not configured (VF_PROVIDER_FALLBACK_BASE_URL)',
      },
    }
  }
  return { ok: true, client: getProviderClient(baseUrl) }
}

/** Structured error shorthand (never a raw throw). */
function err(status: number, message: string): ProviderError {
  return { status, message }
}

/**
 * Tries candidate endpoint paths in order and returns the first
 * non-error response. Reverse-engineered endpoints move around, so a
 * bounded retry across alias paths keeps the adapter tolerant.
 */
async function getFirstOk<T>(
  client: ProviderClient,
  paths: string[],
  params?: Record<string, string>
): Promise<ProviderResult<T>> {
  let lastError: ProviderError | null = null
  for (const path of paths) {
    const result = await client.get<T>(path, params)
    if (!result.error) return result
    lastError = result.error
  }
  return {
    data: null,
    error: lastError ?? err(502, 'AnimeSamaApi fallback request failed'),
  }
}

// --- Normalisation helpers (tolerant payload parsing) ----------------------

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

/** Extracts the first present non-empty string among candidate fields. */
function pickString(source: Record<string, unknown>, keys: string[]): string | null {
  for (const key of keys) {
    const value = source[key]
    if (typeof value === 'string' && value.trim() !== '') return value.trim()
  }
  return null
}

/** Extracts the first present non-negative integer among candidate fields. */
function pickCount(source: Record<string, unknown>, keys: string[]): number | null {
  for (const key of keys) {
    const value = source[key]
    if (typeof value === 'number' && Number.isInteger(value) && value >= 0) return value
    // An `episodes` field may carry the episode list itself.
    if (Array.isArray(value)) return value.length
  }
  return null
}

/** Collects string items from array-of-strings or single-string fields. */
function collectStringList(
  source: Record<string, unknown>,
  arrayKeys: string[],
  stringKeys: string[]
): string[] {
  const out: string[] = []
  for (const key of arrayKeys) {
    const value = source[key]
    if (Array.isArray(value)) {
      for (const item of value) if (typeof item === 'string' && item.trim() !== '') out.push(item.trim())
    }
  }
  for (const key of stringKeys) {
    const single = pickString(source, [key])
    if (single) out.push(single)
  }
  return out
}

/** Shallow-merges the entry with its first nested record shell (`value`, `anime`, …). */
function mergeNestedRecords(
  entry: Record<string, unknown>,
  nestedKeys: string[]
): Record<string, unknown> {
  const merged: Record<string, unknown> = { ...entry }
  for (const key of nestedKeys) {
    const nested = entry[key]
    if (isRecord(nested)) Object.assign(merged, nested)
  }
  return merged
}

/**
 * Collects every array found under the given container keys, walking up
 * to four `{ data: … }` shells deep — tolerant to wrapper nesting.
 */
function collectArrays(root: unknown, containerKeys: string[]): unknown[][] {
  const found: unknown[][] = []
  let current: unknown = root
  for (let depth = 0; depth < 4; depth += 1) {
    if (Array.isArray(current)) {
      found.push(current)
      return found
    }
    if (!isRecord(current)) break
    const node: Record<string, unknown> = current
    for (const key of containerKeys) {
      if (Array.isArray(node[key])) found.push(node[key] as unknown[])
    }
    const nested = node.data ?? node.result
    if (nested === undefined) break
    current = nested
  }
  return found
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

/** Collects VF/VOSTFR language categories advertised on one entry. */
function readLanguageCategories(entry: Record<string, unknown>): ProviderLanguage[] {
  const languages = new Set<ProviderLanguage>()

  const categories = entry.languageCategories ?? entry.language_categories ?? entry.languages
  if (Array.isArray(categories)) {
    for (const category of categories) {
      const language = coerceLanguage(category)
      if (language) languages.add(language)
    }
  } else if (typeof categories === 'string') {
    const language = coerceLanguage(categories)
    if (language) languages.add(language)
  }

  if (Array.isArray(entry.langs)) {
    for (const item of entry.langs) {
      const language = coerceLanguage(item)
      if (language) languages.add(language)
    }
  }

  if (entry.vf === true) languages.add('vf')
  if (entry.vostfr === true || entry.vost === true) languages.add('vostfr')

  return Array.from(languages)
}

/** Reduces a slug-like reference (possibly a full URL) to its catalogue slug. */
function slugFromReference(value: string): string | null {
  const withoutQuery = value.split('?')[0].split('#')[0]
  const segments = withoutQuery.split('/').filter(segment => segment.trim() !== '')
  const raw = segments.length > 0 ? segments[segments.length - 1] : withoutQuery
  const slug = raw.trim().replace(/^[-_]+|[-_]+$/g, '')
  return slug === '' ? null : slug
}

/** Derives a readable title from a catalogue slug when none is reported. */
function titleFromSlug(slug: string): string | null {
  const title = slug.replace(/[-_]+/g, ' ').trim()
  return title === '' ? null : title
}

/** Lower-cased, accent-stripped comparison form for fuzzy title matching. */
function normaliseText(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
}

/**
 * Fuzzy relevance score between a normalised query and a normalised
 * candidate title. Null means "no match". Exact equality ranks highest,
 * containment next, then multi-token overlap.
 */
function fuzzyScore(query: string, candidate: string): number | null {
  if (query === '' || candidate === '') return null
  if (candidate === query) return 100
  if (candidate.includes(query) || query.includes(candidate)) return 70
  const queryTokens = query.split(' ')
  const candidateTokens = candidate.split(' ')
  const hits = queryTokens.filter(
    token => token.length > 1 && candidateTokens.includes(token)
  ).length
  if (hits === 0) return null
  const ratio = hits / queryTokens.length
  return ratio >= 0.5 ? 30 + Math.round(ratio * 30) : null
}

// --- Search -----------------------------------------------------------------

/** Flattens a search payload (array, result containers, or catalogue map). */
function collectSearchEntries(root: unknown): unknown[] {
  if (Array.isArray(root)) return root

  const entries: unknown[] = []
  if (!isRecord(root)) return entries

  for (const array of collectArrays(root, [
    'results',
    'animes',
    'items',
    'list',
    'search',
    'data',
    'catalogue',
  ])) {
    entries.push(...array)
  }

  // Slug-keyed catalogue map: `{ "<slug>": { …fields } }`.
  const catalogue = root.catalogue ?? root.animesMap ?? root.animes_map
  if (isRecord(catalogue)) {
    for (const [key, value] of Object.entries(catalogue)) {
      entries.push(isRecord(value) ? { ...value, slug: value.slug ?? key } : { slug: key })
    }
  } else if (Array.isArray(catalogue)) {
    entries.push(...catalogue)
  }

  return entries
}

/** Normalises one raw search entry into a `ProviderSearchCandidate`. */
function parseSearchCandidate(entry: unknown): ProviderSearchCandidate | null {
  if (typeof entry === 'string' || typeof entry === 'number') {
    const reference = String(entry)
    const slug = slugFromReference(reference)
    if (!slug) return null
    return {
      slug,
      title: titleFromSlug(slug),
      alternateTitles: [],
      url: /^https?:\/\//i.test(reference) ? reference : null,
      languages: [],
    }
  }

  if (Array.isArray(entry)) {
    for (const item of entry) {
      const parsed = parseSearchCandidate(item)
      if (parsed) return parsed
    }
    return null
  }

  if (!isRecord(entry)) return null

  const base = mergeNestedRecords(entry, ['value', 'anime', 'item', 'node', 'data'])
  const rawReference = pickString(base, [
    'slug',
    'id',
    'animesamaSlug',
    'animesama_slug',
    'url',
    'link',
    'href',
    'path',
  ])
  const slug = rawReference ? slugFromReference(rawReference) : null
  if (!slug) return null

  const title =
    pickString(base, [
      'title',
      'titre',
      'name',
      'nom',
      'label',
      'displayName',
      'displayTitle',
      'display_title',
    ]) ?? titleFromSlug(slug)

  const alternateTitles = collectStringList(
    base,
    [
      'altTitles',
      'alt_titles',
      'alternateTitles',
      'alternate_titles',
      'synonyms',
      'synonymes',
      'aliases',
      'otherTitles',
      'other_titles',
      'titles',
    ],
    ['altTitle', 'alt_title', 'otherTitle', 'other_title']
  )

  const url = pickString(base, ['url', 'link', 'href'])

  return {
    slug,
    title,
    alternateTitles,
    url,
    languages: readLanguageCategories(base),
  }
}

/**
 * Fuzzy title search against the AnimeSamaApi catalogue.
 *
 * Calls the search endpoint with the raw title; candidates returned by
 * the Provider (or derived from a slug-keyed catalogue map) are ranked
 * by fuzzy relevance against the requested title across the main and
 * alternate titles. Non-matching candidates are dropped — the sync
 * pipeline receives only plausible matches, never the raw catalogue.
 * An empty result is returned as data (no structured error), matching
 * the "empty result" fallback semantics.
 */
export async function searchAnime(
  title: string
): Promise<ProviderResult<ProviderSearchCandidate[]>> {
  const client = resolveClient()
  if (!client.ok) return { data: null, error: client.error }

  const query = title.trim()
  if (query === '') {
    return {
      data: null,
      error: err(400, 'searchAnime: missing search title'),
    }
  }

  const result = await getFirstOk<SamaSearchPayload>(
    client.client,
    ['/search', '/animes/search', '/catalogue/search'],
    { q: query, title: query }
  )
  if (result.error) return { data: null, error: result.error }

  const root: unknown = result.data
  if (root === null || root === undefined || (!Array.isArray(root) && !isRecord(root))) {
    return {
      data: null,
      error: err(502, 'AnimeSamaApi returned an unexpected search payload shape'),
    }
  }

  const normalisedQuery = normaliseText(query)
  const seenSlugs = new Set<string>()
  const ranked: Array<{ candidate: ProviderSearchCandidate; score: number }> = []

  for (const raw of collectSearchEntries(root)) {
    const candidate = parseSearchCandidate(raw)
    if (!candidate || seenSlugs.has(candidate.slug)) continue
    seenSlugs.add(candidate.slug)

    const titleFields = [candidate.title, ...candidate.alternateTitles].filter(
      (field): field is string => typeof field === 'string'
    )
    let best: number | null = null
    for (const field of titleFields) {
      const score = fuzzyScore(normalisedQuery, normaliseText(field))
      if (score !== null && (best === null || score > best)) best = score
    }
    if (best !== null) ranked.push({ candidate, score: best })
  }

  ranked.sort((a, b) => b.score - a.score)

  return { data: ranked.map(entry => entry.candidate), error: null }
}

/**
 * Resolves an Anime into an AnimeSamaApi provider mapping by fuzzy
 * title search. This is the AnimeSamaApi analogue of the Zero Mapper
 * `mapAnime` call — kept as a separate export because the fallback
 * Provider resolves by title, not by MAL/tenrai identifier. Returns a
 * `ProviderAnimeMapping` for the best-ranked candidate, or a
 * structured 404 when no candidate matches the title.
 */
export async function resolveAnimeByTitle(
  title: string
): Promise<ProviderResult<ProviderAnimeMapping>> {
  const search = await searchAnime(title)
  if (search.error) return { data: null, error: search.error }

  const best = search.data[0]
  if (!best) {
    return {
      data: null,
      error: err(404, 'AnimeSamaApi returned no catalogue match for this title'),
    }
  }

  return {
    data: { provider: ANIMESAMA_API_PROVIDER, providerAnimeSlug: best.slug },
    error: null,
  }
}

// --- Anime info / seasons (series seasons AND films/OAVs) -------------------

/** Coerces a raw kind hint into a catalogue entry flavour. */
function coerceEntryKind(value: unknown): AnimeSamaEntryKind | null {
  if (typeof value !== 'string') return null
  const normalised = value.trim().toLowerCase()
  if (normalised.includes('film') || normalised.includes('movie')) return 'film'
  if (normalised.includes('oav') || normalised.includes('special')) return 'oav'
  if (normalised.includes('season') || normalised.includes('saison')) return 'season'
  return null
}

/** Normalises one raw catalogue entry into an `AnimeSamaCatalogEntry`. */
function parseCatalogEntry(raw: unknown, fallbackKind: AnimeSamaEntryKind): AnimeSamaCatalogEntry | null {
  if (!isRecord(raw)) return null

  const base = mergeNestedRecords(raw, ['value', 'season', 'data'])
  const rawReference = pickString(base, [
    'seasonSlug',
    'season_slug',
    'slug',
    'season',
    'id',
    'name',
    'title',
    'url',
    'link',
  ])
  const seasonSlug = rawReference ? slugFromReference(rawReference) : null
  if (!seasonSlug) return null

  const kind =
    coerceEntryKind(base.kind) ??
    coerceEntryKind(base.type) ??
    coerceEntryKind(base.category) ??
    fallbackKind

  const title =
    pickString(base, ['title', 'titre', 'name', 'nom', 'label']) ?? titleFromSlug(seasonSlug)

  return {
    seasonSlug,
    kind,
    title,
    languageCategories: readLanguageCategories(base),
    episodeCount: pickCount(base, [
      'episodeCount',
      'episode_count',
      'episodes',
      'count',
      'total',
      'nbEpisodes',
      'nb_episodes',
    ]),
  }
}

/**
 * Loads anime-level info from the AnimeSamaApi catalogue.
 *
 * Covers BOTH series seasons and season-less films/OAVs: films and
 * OAVs are returned as catalogue entries with `kind` `'film'` /
 * `'oav'`, their `seasonSlug` being the film/OAV slug used by the
 * episodes and servers endpoints.
 */
export async function getAnimeInfo(
  providerAnimeSlug: string
): Promise<ProviderResult<AnimeSamaAnimeInfo>> {
  const client = resolveClient()
  if (!client.ok) return { data: null, error: client.error }

  const slug = providerAnimeSlug.trim()
  if (slug === '') {
    return {
      data: null,
      error: err(400, 'getAnimeInfo: missing provider anime slug'),
    }
  }

  const encoded = encodeURIComponent(slug)
  const result = await getFirstOk<SamaInfoPayload>(client.client, [
    `/anime/${encoded}`,
    `/catalogue/${encoded}`,
    `/animes/${encoded}`,
  ])
  if (result.error) return { data: null, error: result.error }

  const root: unknown = result.data
  if (!Array.isArray(root) && !isRecord(root)) {
    return {
      data: null,
      error: err(502, 'AnimeSamaApi returned an unexpected anime-info payload shape'),
    }
  }

  const base = mergeNestedRecords(isRecord(root) ? root : {}, ['data', 'anime', 'value'])
  const title =
    pickString(base, [
      'title',
      'titre',
      'name',
      'nom',
      'displayName',
      'display_title',
      'displayTitle',
    ]) ?? titleFromSlug(slug)
  const alternateTitles = collectStringList(
    base,
    [
      'altTitles',
      'alt_titles',
      'alternateTitles',
      'alternate_titles',
      'synonyms',
      'synonymes',
      'aliases',
      'otherTitles',
      'other_titles',
      'titles',
    ],
    ['altTitle', 'alt_title', 'otherTitle', 'other_title']
  )

  const entries: AnimeSamaCatalogEntry[] = []
  const seen = new Set<string>()

  const pushEntries = (arrays: unknown[][], kind: AnimeSamaEntryKind) => {
    for (const array of arrays) {
      for (const raw of array) {
        const entry = parseCatalogEntry(raw, kind)
        if (!entry) continue
        const key = `${entry.kind}:${entry.seasonSlug}`
        if (seen.has(key)) continue
        seen.add(key)
        entries.push(entry)
      }
    }
  }

  if (isRecord(root)) {
    pushEntries(collectArrays(root, ['seasons', 'seasonList', 'saisons']), 'season')
    pushEntries(collectArrays(root, ['films', 'film', 'movies']), 'film')
    pushEntries(collectArrays(root, ['oav', 'oavs', 'oavList', 'specials']), 'oav')
    // Unified lists carry their own kind hint per entry.
    pushEntries(collectArrays(root, ['entries', 'contents', 'catalogue']), 'season')
  } else if (Array.isArray(root)) {
    pushEntries([root], 'season')
  }

  return { data: { slug, title, alternateTitles, entries }, error: null }
}

/**
 * Lists the catalogue entries available for a mapped AnimeSamaApi slug.
 *
 * Returns series seasons AND films/OAVs (season-less entries), each as
 * a `ProviderSeasonInfo`-compatible entry carrying its season/film
 * slug, VF/VOSTFR language categories, and advertised episode count —
 * so the sync pipeline treats seasons and films uniformly.
 */
export async function getSeasons(
  providerAnimeSlug: string
): Promise<ProviderResult<AnimeSamaCatalogEntry[]>> {
  const info = await getAnimeInfo(providerAnimeSlug)
  if (info.error) return { data: null, error: info.error }
  return { data: info.data.entries, error: null }
}

// --- Episode lists ----------------------------------------------------------

/** Normalises one raw episode-list entry into a `ProviderEpisodeInfo`. */
function parseEpisodeEntry(raw: unknown): ProviderEpisodeInfo | null {
  if (typeof raw === 'number') {
    return { episode: String(Math.trunc(raw)), title: null }
  }
  if (typeof raw === 'string') {
    const slug = slugFromReference(raw) ?? raw.trim()
    if (slug === '') return null
    return { episode: slug, title: null }
  }
  if (Array.isArray(raw)) {
    // AnimeSama episode tuples: `[<episode>, <langs/title>, …]`.
    for (const item of raw) {
      if (typeof item === 'number' || typeof item === 'string') {
        const parsed = parseEpisodeEntry(item)
        if (parsed) return parsed
      }
    }
    return null
  }
  if (!isRecord(raw)) return null

  const base = mergeNestedRecords(raw, ['value', 'data'])
  const rawEpisode =
    pickString(base, [
      'episode',
      'ep',
      'number',
      'num',
      'no',
      'id',
      'index',
      'episodeNumber',
      'episode_number',
    ]) ?? null
  const episode =
    rawEpisode !== null
      ? rawEpisode
      : typeof base.episode === 'number'
        ? String(Math.trunc(base.episode))
        : null
  if (episode === null || episode.trim() === '') return null

  const title = pickString(base, ['title', 'titre', 'name', 'nom', 'label'])
  return { episode: episode.trim(), title }
}

/** Flattens episode-list arrays plus a slug/number-keyed episode map. */
function collectEpisodeEntries(root: unknown): unknown[] {
  const entries: unknown[] = []
  const arrays = collectArrays(root, [
    'episodes',
    'eps',
    'episodeList',
    'episode_list',
    'list',
    'data',
  ])
  for (const array of arrays) entries.push(...array)

  if (isRecord(root)) {
    for (const mapKey of ['episodes', 'episodeList', 'episode_list']) {
      const map = root[mapKey]
      if (isRecord(map)) {
        for (const [key, value] of Object.entries(map)) {
          entries.push({ episode: key, ...(isRecord(value) ? value : { title: value }) })
        }
      }
    }
  }

  return entries
}

/**
 * Lists the episodes of one catalogue entry.
 *
 * `seasonSlug` selects a series season; when omitted or null the
 * Provider resolves the anime's film/OAV (season-less) episode list.
 */
export async function getEpisodes(
  providerAnimeSlug: string,
  seasonSlug?: string | null
): Promise<ProviderResult<ProviderEpisodeInfo[]>> {
  const client = resolveClient()
  if (!client.ok) return { data: null, error: client.error }

  const slug = providerAnimeSlug.trim()
  const season = seasonSlug?.trim() ?? ''
  if (slug === '') {
    return {
      data: null,
      error: err(400, 'getEpisodes: missing provider anime slug'),
    }
  }

  const encoded = encodeURIComponent(slug)
  const params: Record<string, string> = season === '' ? {} : { season }
  const result = await getFirstOk<SamaEpisodesPayload>(client.client, [
    `/anime/${encoded}/episodes`,
    `/catalogue/${encoded}/episodes`,
    `/animes/${encoded}/episodes`,
  ], params)
  if (result.error) return { data: null, error: result.error }

  const root: unknown = result.data
  if (!Array.isArray(root) && !isRecord(root)) {
    return {
      data: null,
      error: err(502, 'AnimeSamaApi returned an unexpected episode-list payload shape'),
    }
  }

  const episodes: ProviderEpisodeInfo[] = []
  const seen = new Set<string>()
  for (const raw of collectEpisodeEntries(root)) {
    const episode = parseEpisodeEntry(raw)
    if (!episode || seen.has(episode.episode)) continue
    seen.add(episode.episode)
    episodes.push(episode)
  }

  return { data: episodes, error: null }
}

// --- Servers (PRIMARY iframe ingestion input) -------------------------------

/**
 * Collects the embeddable player servers for one episode.
 *
 * This is the PREFERRED path feeding iframe ingestion: each returned
 * entry is normalised into the shared `ProviderServer` type carrying
 * its `serverType` (sibnet, vidmoly, smoothpre, sendvid, …) and
 * embeddable player URL, plus the native VF/VOSTFR language label.
 * `seasonSlug` may be null for film/OAV episodes; the requested
 * `language` is forwarded as the endpoint's native `vf`/`vostfr`
 * param and used as the default label on returned entries.
 */
export async function getEpisodeServers(
  providerAnimeSlug: string,
  seasonSlug: string | null,
  episode: number | string,
  language: ProviderLanguage
): Promise<ProviderResult<ProviderServer[]>> {
  const client = resolveClient()
  if (!client.ok) return { data: null, error: client.error }

  const slug = providerAnimeSlug.trim()
  const season = seasonSlug?.trim() ?? ''
  const episodeParam =
    typeof episode === 'number' ? String(Math.trunc(episode)) : episode.trim()
  if (slug === '' || episodeParam === '') {
    return {
      data: null,
      error: err(400, 'getEpisodeServers: missing slug or episode'),
    }
  }

  const encodedSlug = encodeURIComponent(slug)
  const encodedEpisode = encodeURIComponent(episodeParam)
  const params: Record<string, string> = {
    lang: language,
    language,
    ...(season === '' ? {} : { season }),
  }

  const result = await getFirstOk<SamaServersPayload>(client.client, [
    `/anime/${encodedSlug}/servers/${encodedEpisode}`,
    `/catalogue/${encodedSlug}/servers/${encodedEpisode}`,
    `/anime/${encodedSlug}/players/${encodedEpisode}`,
  ], params)
  if (result.error) return { data: null, error: result.error }

  const root: unknown = result.data
  if (!Array.isArray(root) && !isRecord(root)) {
    return {
      data: null,
      error: err(502, 'AnimeSamaApi returned an unexpected servers payload shape'),
    }
  }

  const servers: ProviderServer[] = []
  const seen = new Set<string>()
  for (const array of collectArrays(root, [
    'servers',
    'players',
    'embeds',
    'sources',
    'data',
  ])) {
    for (const raw of array) {
      const record = isRecord(raw)
        ? mergeNestedRecords(raw, ['value', 'player', 'data'])
        : { url: raw }
      const url = pickString(record, [
        'url',
        'embedUrl',
        'embed_url',
        'playerUrl',
        'player_url',
        'link',
        'iframe',
        'src',
      ])
      if (!url) continue
      if (seen.has(url)) continue
      seen.add(url)

      const serverType =
        pickString(record, [
          'serverType',
          'server_type',
          'type',
          'host',
          'player',
          'provider',
          'name',
        ]) ??
        deriveServerTypeFromUrl(url) ??
        'unknown'

      const entryLanguage =
        coerceLanguage(record.language) ??
        coerceLanguage(record.lang) ??
        coerceLanguage(record.category) ??
        language

      servers.push({ serverType, url, language: entryLanguage })
    }
  }

  return { data: servers, error: null }
}

// --- Streams (FALLBACK extraction only) ------------------------------------

/** Reads upstream Referer/User-Agent requirements from a stream entry. */
function readStreamHeaders(record: Record<string, unknown>): ProviderStreamHeaders {
  const headers: ProviderStreamHeaders = {}

  const nested = isRecord(record.headers) ? record.headers : undefined
  const referer =
    pickString(record, ['referer', 'Referer', 'referee']) ??
    (nested ? pickString(nested, ['Referer', 'referer']) : null)
  const userAgent =
    pickString(record, ['userAgent', 'user_agent', 'ua']) ??
    (nested ? pickString(nested, ['User-Agent', 'user-agent', 'userAgent']) : null)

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
    const known = ['sibnet', 'vidmoly', 'smoothpre', 'sendvid']
    const match = known.find(candidate => host.includes(candidate))
    return match ?? host.split('.')[0] ?? null
  } catch {
    return null
  }
}

/** Flattens stream arrays plus quality-keyed stream maps. */
function collectStreamEntries(root: unknown): unknown[] {
  const entries: unknown[] = []
  const arrays = collectArrays(root, [
    'streams',
    'sources',
    'mp4',
    'm3u8',
    'hls',
    'files',
    'data',
  ])
  for (const array of arrays) entries.push(...array)

  if (isRecord(root)) {
    for (const mapKey of ['mp4', 'm3u8', 'hls', 'streams', 'sources', 'files']) {
      const map = root[mapKey]
      if (!isRecord(map)) continue
      for (const [quality, value] of Object.entries(map)) {
        if (typeof value === 'string') entries.push({ url: value, quality })
        else if (isRecord(value)) entries.push({ quality, ...value })
      }
    }
  }

  return entries
}

/**
 * Extracts direct stream URLs for one episode — FALLBACK path only.
 *
 * Resolves direct Mp4/M3U8 URLs and normalises them into the shared
 * `ProviderStream` type: quality when reported, `sourceType` derived
 * from the URL extension, and the upstream Referer/User-Agent headers
 * the Provider declares — `needsProxy` is true only when such header
 * requirements are reported. `seasonSlug` may be null for film/OAV
 * episodes; an optional `language` narrows the Provider-side lookup.
 */
export async function getEpisodeStreams(
  providerAnimeSlug: string,
  seasonSlug: string | null,
  episode: number | string,
  language?: ProviderLanguage
): Promise<ProviderResult<ProviderStream[]>> {
  const client = resolveClient()
  if (!client.ok) return { data: null, error: client.error }

  const slug = providerAnimeSlug.trim()
  const season = seasonSlug?.trim() ?? ''
  const episodeParam =
    typeof episode === 'number' ? String(Math.trunc(episode)) : episode.trim()
  if (slug === '' || episodeParam === '') {
    return {
      data: null,
      error: err(400, 'getEpisodeStreams: missing slug or episode'),
    }
  }

  const encodedSlug = encodeURIComponent(slug)
  const encodedEpisode = encodeURIComponent(episodeParam)
  const params: Record<string, string> = {
    ...(season === '' ? {} : { season }),
    ...(language ? { lang: language } : {}),
  }

  const result = await getFirstOk<SamaStreamsPayload>(client.client, [
    `/anime/${encodedSlug}/streams/${encodedEpisode}`,
    `/anime/${encodedSlug}/hls/${encodedEpisode}`,
    `/catalogue/${encodedSlug}/streams/${encodedEpisode}`,
  ], params)
  if (result.error) return { data: null, error: result.error }

  const root: unknown = result.data
  if (!Array.isArray(root) && !isRecord(root)) {
    return {
      data: null,
      error: err(502, 'AnimeSamaApi returned an unexpected streams payload shape'),
    }
  }

  const streams: ProviderStream[] = []
  const seen = new Set<string>()
  for (const raw of collectStreamEntries(root)) {
    const record = isRecord(raw)
      ? mergeNestedRecords(raw, ['value', 'data'])
      : { url: raw }
    const url = pickString(record, ['url', 'link', 'src', 'file', 'stream'])
    if (!url || seen.has(url)) continue
    seen.add(url)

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
