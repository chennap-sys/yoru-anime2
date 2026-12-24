// ============================================================
// YORU — Integration tests: Studio CRUD (task 15.6)
// Requirements: 11.1, 11.5, 10.3, 10.5, 18.4
//
// HOW TO RUN THE LIVE SUITE
// -------------------------
// Point the integration variables at a throwaway Supabase test project
// (with the migrations applied), then run:
//
//   SUPABASE_INTEGRATION_URL=https://<test-project>.supabase.co \
//   SUPABASE_INTEGRATION_ANON_KEY=<anon-key> \
//   SUPABASE_INTEGRATION_SERVICE_ROLE_KEY=<service-role-key> \
//   npm test
//
// Without these variables, only the always-active static suite runs and the
// live suite is skipped (not failed).
// ============================================================

import { describe, it, expect, beforeAll, afterAll } from 'vitest'
import { readFileSync, readdirSync, statSync } from 'node:fs'
import { join, extname, relative, sep } from 'node:path'
import { fileURLToPath } from 'node:url'
import { createClient } from '@supabase/supabase-js'

const TEST_ROOT = fileURLToPath(new URL('../../', import.meta.url))

const liveReady =
  Boolean(process.env.SUPABASE_INTEGRATION_URL && process.env.SUPABASE_INTEGRATION_SERVICE_ROLE_KEY) &&
  !String(process.env.SUPABASE_INTEGRATION_URL).includes('your-') &&
  !String(process.env.SUPABASE_INTEGRATION_SERVICE_ROLE_KEY).includes('your-')

const maybe = liveReady ? describe : describe.skip

function collectFiles(dir: string, predicate: (name: string) => boolean, acc: string[] = []): string[] {
  let entries: string[]
  try {
    entries = readdirSync(dir)
  } catch {
    return acc
  }
  for (const entry of entries) {
    const full = join(dir, entry)
    try {
      if (statSync(full).isDirectory()) {
        collectFiles(full, predicate, acc)
      } else if (predicate(entry)) {
        acc.push(full)
      }
    } catch {
      // unreadable entry — ignore
    }
  }
  return acc
}

// --- Static suite (always active) ----------------------------------------------

describe('Studio CRUD — static assertions (task 15.6)', () => {
  it('every Studio API route guards its handlers with requireAdmin', () => {
    const studioDir = join(TEST_ROOT, 'src/app/api/studio')
    const routeFiles = collectFiles(studioDir, name => name === 'route.ts')
    expect(routeFiles.length).toBeGreaterThan(0)
    for (const file of routeFiles) {
      const source = readFileSync(file, 'utf8')
      expect(source.includes('requireAdmin'), `${file} must reference requireAdmin`).toBe(true)
    }
  })

  it('every Studio POST and PATCH handler that consumes a body validates it with parseBody', () => {
    const studioDir = join(TEST_ROOT, 'src/app/api/studio')
    const routeFiles = collectFiles(studioDir, name => name === 'route.ts')
    for (const file of routeFiles) {
      const source = readFileSync(file, 'utf8')

      // Body-less POST exemption: routes whose POST handler consumes no JSON
      // body legitimately skip parseBody — there is no request body to
      // validate. The VF source sync trigger (Req 19.10,
      // anime/[id]/sync/route.ts) is exactly such a body-less POST: it takes
      // its target from the route parameter and passes no body downstream.
      // Two narrow signals identify it, so every body-consuming POST stays
      // covered: the route file is the sync trigger itself, or its POST
      // handler binds the request under an intentionally-unused name
      // (leading underscore), the codebase convention for body-less handlers.
      const relPath = relative(studioDir, file).split(sep).join('/')
      const isBodyLessPostRoute =
        relPath === 'anime/[id]/sync/route.ts' ||
        /export async function POST\s*\(\s*_/.test(source)

      if (source.includes('export async function POST') && !isBodyLessPostRoute) {
        expect(source.includes('parseBody'), `${file} POST must call parseBody`).toBe(true)
      }
      if (source.includes('export async function PATCH')) {
        expect(source.includes('parseBody'), `${file} PATCH must call parseBody`).toBe(true)
      }
    }
  })

  it('migrations define audit_logs and ON DELETE CASCADE constraints for seasons, episodes and video_sources', () => {
    const migrationsDir = join(TEST_ROOT, 'supabase/migrations')
    const migrationFiles = collectFiles(migrationsDir, name => extname(name) === '.sql')
    expect(migrationFiles.length).toBeGreaterThan(0)
    const sql = migrationFiles.map(file => readFileSync(file, 'utf8')).join('\n')

    // Audit log table exists
    expect(sql.includes('CREATE TABLE audit_logs')).toBe(true)

    // Cascade constraints: anime -> seasons -> episodes -> video_sources
    expect(sql.includes('REFERENCES anime(id) ON DELETE CASCADE')).toBe(true)
    expect(sql.includes('REFERENCES seasons(id) ON DELETE CASCADE')).toBe(true)
    expect(sql.includes('REFERENCES episodes(id) ON DELETE CASCADE')).toBe(true)
  })
})

// --- Conditional live suite (service-role client) -------------------------------

maybe('Studio CRUD — live Supabase integration (task 15.6)', () => {
  const url = String(process.env.SUPABASE_INTEGRATION_URL)
  const serviceKey = String(process.env.SUPABASE_INTEGRATION_SERVICE_ROLE_KEY)

  // The test project has no generated Database typing; use an untyped client.
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  let client: any

  beforeAll(() => {
    client = createClient(url, serviceKey, { auth: { persistSession: false } })
  })

  afterAll(async () => {
    // Best-effort cleanup — silently swallow failures.
    try {
      await client.from('anime').delete().like('title_fr', 'yoru-test-%')
    } catch {
      // ignore
    }
  })

  it('creates, reads, updates and cascade-deletes a full anime → season → episode → video-source chain', async () => {
    const titleFr = `yoru-test-${Date.now()}`

    // CREATE anime
    const { data: animeRow, error: animeError } = await client
      .from('anime')
      .insert({
        title_fr: titleFr,
        cover_url: 'https://example.com/a.jpg',
        poster_url: 'https://example.com/a.jpg',
        studio: 'YoruTest',
        release_year: 2024,
        status: 'finished',
        genres: ['Test'],
        synopsis: 'Initial synopsis',
      })
      .select('id, title_fr, synopsis')
      .single()
    expect(animeError ?? null).toBeNull()
    const anime = animeRow as { id: number; title_fr: string }
    expect(anime.title_fr).toBe(titleFr)

    // READ
    const { data: fetched } = await client.from('anime').select('id, title_fr').eq('id', anime.id).single()
    expect((fetched as { id: number }).id).toBe(anime.id)

    // UPDATE synopsis
    const { error: updateError } = await client
      .from('anime')
      .update({ synopsis: 'Updated synopsis' })
      .eq('id', anime.id)
    expect(updateError ?? null).toBeNull()
    const { data: updated } = await client.from('anime').select('synopsis').eq('id', anime.id).single()
    expect((updated as { synopsis: string }).synopsis).toBe('Updated synopsis')

    // CREATE season
    const { data: seasonRow, error: seasonError } = await client
      .from('seasons')
      .insert({ anime_id: anime.id, season_number: 99, title: 'YoruTest S1' })
      .select('id')
      .single()
    expect(seasonError ?? null).toBeNull()
    const season = seasonRow as { id: number }

    // CREATE episode
    const { data: episodeRow, error: episodeError } = await client
      .from('episodes')
      .insert({ season_id: season.id, episode_number: 1, title: 'T', air_date: '2024-01-01' })
      .select('id')
      .single()
    expect(episodeError ?? null).toBeNull()
    const episode = episodeRow as { id: number }

    // CREATE video source
    const { data: sourceRow, error: sourceError } = await client
      .from('video_sources')
      .insert({
        episode_id: episode.id,
        provider: 'TestP',
        source_type: 'mp4',
        url: 'https://example.com/v.mp4',
        language: 'fr',
        priority: 'primary',
        active: true,
        iframe_authorised: false,
      })
      .select('id')
      .single()
    expect(sourceError ?? null).toBeNull()
    const source = sourceRow as { id: number }

    // DELETE anime — cascade must remove seasons, episodes and video sources
    const { error: deleteError } = await client.from('anime').delete().eq('id', anime.id)
    expect(deleteError ?? null).toBeNull()

    const { data: seasonAfter } = await client.from('seasons').select('id').eq('id', season.id).maybeSingle()
    expect(seasonAfter ?? null).toBeNull()

    const { data: episodeAfter } = await client.from('episodes').select('id').eq('id', episode.id).maybeSingle()
    expect(episodeAfter ?? null).toBeNull()

    const { data: sourceAfter } = await client.from('video_sources').select('id').eq('id', source.id).maybeSingle()
    expect(sourceAfter ?? null).toBeNull()
  })
})
