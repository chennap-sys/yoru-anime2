// Feature: yoru-anime-platform, Property 14: VF source ingestion preserves schema invariants
// Task 18.12 — property test for VF/VOSTFR `video_sources` ingestion
// Validates: Requirements 19.4, 19.5, 19.6, 13.2

import { describe, it, expect } from 'vitest'
import * as fc from 'fast-check'
import {
  ingestVideoSources,
  type IngestDbClient,
  type IngestEpisodeBatch,
  type IngestVideoSourceRow,
  type IngestPriority,
} from '@/lib/vfsources/ingest'
import { ZERO_MAPPER_PROVIDER } from '@/lib/vfsources/zeroMapper'
import { ANIMESAMA_API_PROVIDER } from '@/lib/vfsources/animesamaApi'
import type { VfIngestionMode, VfLanguagePreference } from '@/lib/vfsources/config'
import type { ProviderLanguage, ProviderServer, ProviderStream } from '@/lib/vfsources/types'

// --- Shared fixtures ---------------------------------------------------------

/** Player fallback ranking: preferred-language rows must outrank others. */
const PRIORITY_RANK: Record<IngestPriority, number> = {
  primary: 3,
  secondary: 2,
  external: 1,
  fallback: 0,
}

const PROVIDERS = [ZERO_MAPPER_PROVIDER, ANIMESAMA_API_PROVIDER] as const

/**
 * In-memory fake of the `IngestDbClient` port: tracks the stored
 * `video_sources` rows, enforces the UNIQUE(episode_id, url) backstop on
 * insert, and records every row the pipeline actually wrote.
 */
function createFakeDbClient(initialRows: IngestVideoSourceRow[]) {
  const rowsByEpisode = new Map<number, IngestVideoSourceRow[]>()
  const urlsByEpisode = new Map<number, Set<string>>()
  const inserted: IngestVideoSourceRow[] = []

  const store = (row: IngestVideoSourceRow) => {
    let rows = rowsByEpisode.get(row.episode_id)
    let urls = urlsByEpisode.get(row.episode_id)
    if (!rows || !urls) {
      rows = []
      urls = new Set<string>()
      rowsByEpisode.set(row.episode_id, rows)
      urlsByEpisode.set(row.episode_id, urls)
    }
    rows.push(row)
    urls.add(row.url)
  }

  // Seed with a duplicate-free, cap-respecting initial table state.
  for (const row of initialRows) {
    const urls = urlsByEpisode.get(row.episode_id)
    if (urls?.has(row.url)) continue
    if ((rowsByEpisode.get(row.episode_id)?.length ?? 0) >= 4) continue
    store(row)
  }

  const client: IngestDbClient = {
    async loadEpisodeState(episodeId: number) {
      const rows = rowsByEpisode.get(episodeId) ?? []
      return { data: { urls: rows.map(row => row.url), count: rows.length }, error: null }
    },
    async insertVideoSource(row: IngestVideoSourceRow) {
      const urls = urlsByEpisode.get(row.episode_id)
      if (urls?.has(row.url)) return { duplicate: true, error: null }
      store(row)
      inserted.push(row)
      return { duplicate: false, error: null }
    },
  }

  return {
    client,
    inserted,
    allRows: () => Array.from(rowsByEpisode.values()).flat(),
    rowCount: (episodeId: number) => rowsByEpisode.get(episodeId)?.length ?? 0,
  }
}

// --- Arbitrary generators ---------------------------------------------------

const languageArb = fc.constantFrom<ProviderLanguage>('vf', 'vostfr')
const modeArb = fc.constantFrom<VfIngestionMode>('iframe', 'streams')
const preferenceArb = fc.constantFrom<VfLanguagePreference>('vf', 'vostfr')
const providerArb = fc.constantFrom(...PROVIDERS)

const SERVER_TYPES = ['sibnet', 'vidmoly', 'sendvid', 'smoothpre', 'unknown'] as const
const INVALID_URLS = ['', 'not-a-url', 'ftp://host/file', 'javascript:alert(1)', '/relative/path']

const serverUrlArb = fc
  .integer({ min: 0, max: 499 })
  .map(n => `https://embed.example/player/${n}`)

const invalidUrlArb = fc.constantFrom(...INVALID_URLS)

const serverArb: fc.Arbitrary<ProviderServer> = fc
  .record({
    serverType: fc.constantFrom(...SERVER_TYPES),
    url: fc.oneof(serverUrlArb, invalidUrlArb),
    language: languageArb,
  })
  .map(({ serverType, url, language }) => ({ serverType, url, language }))

const streamArb: fc.Arbitrary<ProviderStream> = fc
  .record({
    kind: fc.constantFrom<'mp4' | 'hls'>('mp4', 'hls'),
    n: fc.integer({ min: 500, max: 999 }),
    needsProxy: fc.boolean(),
  })
  .map(({ kind, n, needsProxy }) => ({
    url: `https://cdn.example/stream/${n}.${kind === 'mp4' ? 'mp4' : 'm3u8'}`,
    quality: null,
    sourceType: kind,
    headers: {},
    needsProxy,
  }))

const batchArb: fc.Arbitrary<IngestEpisodeBatch> = fc.record({
  episodeId: fc.integer({ min: 1, max: 5 }),
  provider: providerArb,
  language: languageArb,
  servers: fc.array(serverArb, { maxLength: 6 }),
  streams: fc.array(streamArb, { maxLength: 6 }),
})

/** Pre-existing table rows: distinct (episode_id, url) pairs, ≤ 4 per episode. */
const initialRowArb: fc.Arbitrary<IngestVideoSourceRow> = fc
  .record({
    episodeId: fc.integer({ min: 1, max: 5 }),
    n: fc.integer({ min: 1000, max: 1499 }),
    language: languageArb,
  })
  .map(({ episodeId, n, language }) => ({
    episode_id: episodeId,
    provider: ZERO_MAPPER_PROVIDER,
    source_type: 'iframe',
    url: `https://preexisting.example/${n}`,
    language,
    priority: 'fallback',
    active: true,
    iframe_authorised: true,
    needs_proxy: false,
  }))

// --- Property 14 ------------------------------------------------------------

describe('Property 14: VF source ingestion preserves schema invariants', () => {
  it('holds across arbitrary batches, modes, and language preferences', async () => {
    await fc.assert(
      fc.asyncProperty(
        fc.array(batchArb, { maxLength: 6 }),
        fc.array(initialRowArb, { maxLength: 8 }),
        modeArb,
        preferenceArb,
        async (batches, initialRows, mode, preference) => {
          const db = createFakeDbClient(initialRows)

          // Stream URLs may repeat across batches with differing proxy
          // flags; record which flags were ever reported per URL so the
          // written needs_proxy value can be validated without bias.
          const flaggedTrue = new Set<string>()
          const flaggedFalse = new Set<string>()
          for (const batch of batches) {
            for (const stream of batch.streams ?? []) {
              if (stream.needsProxy) flaggedTrue.add(stream.url)
              else flaggedFalse.add(stream.url)
            }
          }

          const summary = await ingestVideoSources(batches, {
            dbClient: db.client,
            mode,
            languagePreference: preference,
          })

          const inserted = db.inserted
          const stored = db.allRows()

          // The summary counts exactly the rows the fake client accepted.
          // Dropped unusable entries surface as structured per-episode
          // errors — never a throw — so only their shape is asserted.
          expect(summary.inserted).toBe(inserted.length)
          expect(summary.fatal).toBeNull()
          for (const error of summary.errors) {
            expect(typeof error.status).toBe('number')
            expect(error.message.length).toBeGreaterThan(0)
          }

          // (a) Cap: never more than 4 rows per episode across the
          // mixed iframe/mp4/hls set (Req 19.6, 13.2).
          const perEpisode = new Map<number, number>()
          for (const row of stored) {
            perEpisode.set(row.episode_id, (perEpisode.get(row.episode_id) ?? 0) + 1)
          }
          perEpisode.forEach((count, episodeId) => {
            expect(count).toBeLessThanOrEqual(4)
            expect(db.rowCount(episodeId)).toBe(count)
          })

          // (b) Idempotence: no duplicate (episode_id, url) pair survives
          // (DB duplicates and intra-batch duplicates are skipped).
          const seenPairs = new Set<string>()
          for (const row of stored) {
            const key = `${row.episode_id}::${row.url}`
            expect(seenPairs.has(key)).toBe(false)
            seenPairs.add(key)
          }

          // (c) Schema: language is exactly 'vf' | 'vostfr'.
          for (const row of stored) {
            expect(row.language === 'vf' || row.language === 'vostfr').toBe(true)
          }

          // (d) Preference spread: every preferred-language row this run
          // wrote for an episode outranks every other-language row this
          // run wrote for that episode (Req 19.5), symmetrically for
          // both preference values.
          const writtenByEpisode = new Map<number, IngestVideoSourceRow[]>()
          for (const row of inserted) {
            const list = writtenByEpisode.get(row.episode_id) ?? []
            list.push(row)
            writtenByEpisode.set(row.episode_id, list)
          }
          writtenByEpisode.forEach((rows: IngestVideoSourceRow[]) => {
            for (const preferred of rows.filter(row => row.language === preference)) {
              for (const other of rows.filter(row => row.language !== preference)) {
                expect(PRIORITY_RANK[preferred.priority]).toBeGreaterThan(
                  PRIORITY_RANK[other.priority]
                )
              }
            }
          })

          // (e) Source typing: iframe rows are authorised and unproxied;
          // mp4/hls rows proxy only when the source stream flagged it.
          for (const row of inserted) {
            expect(PROVIDERS).toContain(row.provider)
            expect(row.active).toBe(true)
            if (row.source_type === 'iframe') {
              expect(row.iframe_authorised).toBe(true)
              expect(row.needs_proxy).toBe(false)
            } else {
              expect(row.source_type === 'mp4' || row.source_type === 'hls').toBe(true)
              expect(row.iframe_authorised).toBe(false)
              if (row.needs_proxy) expect(flaggedTrue.has(row.url)).toBe(true)
              else expect(flaggedFalse.has(row.url)).toBe(true)
            }
          }

          // No fabricated rows: only URLs present in the generated
          // batches (servers or streams) are ever written.
          const offeredUrls = new Set<string>()
          for (const batch of batches) {
            for (const server of batch.servers ?? []) offeredUrls.add(server.url)
            for (const stream of batch.streams ?? []) offeredUrls.add(stream.url)
          }
          for (const row of inserted) {
            expect(offeredUrls.has(row.url)).toBe(true)
          }
        }
      ),
      { numRuns: 100 }
    )
  })
})

// --- Concrete unit cases -----------------------------------------------------

describe('VF ingestion — concrete cap and duplicate cases', () => {
  it('inserts nothing further for an episode already holding 4 rows', async () => {
    const episodeId = 42
    const db = createFakeDbClient(
      [0, 1, 2, 3].map(n => ({
        episode_id: episodeId,
        provider: ZERO_MAPPER_PROVIDER,
        source_type: 'iframe',
        url: `https://preexisting.example/ep${episodeId}/${n}`,
        language: 'vostfr',
        priority: 'fallback',
        active: true,
        iframe_authorised: true,
        needs_proxy: false,
      }))
    )

    const batch: IngestEpisodeBatch = {
      episodeId,
      provider: ANIMESAMA_API_PROVIDER,
      language: 'vf',
      servers: [
        { serverType: 'sibnet', url: 'https://embed.example/player/new1', language: 'vf' },
        { serverType: 'vidmoly', url: 'https://embed.example/player/new2', language: 'vf' },
      ],
      streams: [
        {
          url: 'https://cdn.example/stream/new1.mp4',
          quality: null,
          sourceType: 'mp4',
          headers: {},
          needsProxy: true,
        },
      ],
    }

    const summary = await ingestVideoSources([batch], {
      dbClient: db.client,
      mode: 'iframe',
      languagePreference: 'vf',
    })

    expect(summary.inserted).toBe(0)
    expect(db.inserted).toEqual([])
    expect(db.rowCount(episodeId)).toBe(4)
    expect(summary.skippedCap).toBeGreaterThanOrEqual(1)
  })

  it('skips a candidate whose (episode_id, url) already exists', async () => {
    const episodeId = 7
    const existingUrl = 'https://embed.example/player/known'
    const db = createFakeDbClient([
      {
        episode_id: episodeId,
        provider: ZERO_MAPPER_PROVIDER,
        source_type: 'iframe',
        url: existingUrl,
        language: 'vf',
        priority: 'primary',
        active: true,
        iframe_authorised: true,
        needs_proxy: false,
      },
    ])

    const batch: IngestEpisodeBatch = {
      episodeId,
      provider: ZERO_MAPPER_PROVIDER,
      language: 'vf',
      servers: [
        { serverType: 'sibnet', url: existingUrl, language: 'vf' },
        { serverType: 'sendvid', url: 'https://embed.example/player/fresh', language: 'vf' },
      ],
    }

    const summary = await ingestVideoSources([batch], {
      dbClient: db.client,
      mode: 'iframe',
      languagePreference: 'vf',
    })

    expect(summary.inserted).toBe(1)
    expect(summary.skippedDuplicates).toBe(1)
    expect(db.rowCount(episodeId)).toBe(2)
    const urls = db.allRows().map(row => row.url)
    expect(urls.filter(url => url === existingUrl)).toHaveLength(1)
    // The duplicate candidate occupies the `primary` slot before being
    // skipped, so the surviving preferred-language row lands on
    // `secondary` — both outrank every other-language priority.
    expect(['primary', 'secondary']).toContain(db.inserted[0].priority)
    expect(db.inserted[0].iframe_authorised).toBe(true)
    expect(db.inserted[0].needs_proxy).toBe(false)
  })
})
