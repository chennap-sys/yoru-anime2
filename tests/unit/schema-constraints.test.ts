// Feature: yoru-anime-platform
// Task 2.3 — Schema constraint tests (static analysis of SQL migrations)
// Validates: Requirements 13.2, 6.4, 9.3

import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { canAddVideoSource } from '@/lib/studio/video-source-limit'

const schemaSql = readFileSync(
  join(process.cwd(), 'supabase', 'migrations', '001_initial_schema.sql'),
  'utf-8'
)
const rlsSql = readFileSync(
  join(process.cwd(), 'supabase', 'migrations', '002_rls_policies.sql'),
  'utf-8'
)

describe('schema constraints (001_initial_schema.sql)', () => {
  it('enforces one season number per anime', () => {
    expect(schemaSql).toContain('UNIQUE(anime_id, season_number)')
  })

  it('enforces one episode number per season', () => {
    expect(schemaSql).toContain('UNIQUE(season_id, episode_number)')
  })

  it('enforces one watch_history row per (user_id, episode_id)', () => {
    expect(schemaSql).toContain('UNIQUE(user_id, episode_id)')
  })

  it('enforces one watchlist row per (user_id, anime_id)', () => {
    expect(schemaSql).toContain('UNIQUE(user_id, anime_id)')
  })

  it('documents the 4-sources-per-episode limit on video_sources', () => {
    // The applicative comment block sits above the CREATE TABLE statement,
    // so slice from the section header rather than the CREATE TABLE line.
    const section = schemaSql.slice(
      schemaSql.indexOf('-- 5. video_sources'),
      schemaSql.indexOf('-- 6. watch_history')
    )
    expect(section).toMatch(/4 sources per episode/i)
  })
})

describe('RLS policies (002_rls_policies.sql)', () => {
  it('enables row level security on exactly the nine tables', () => {
    const occurrences = rlsSql.match(/ENABLE ROW LEVEL SECURITY/g) ?? []
    expect(occurrences).toHaveLength(9)
  })

  it('uses the admin role check for admin-only policies', () => {
    expect(rlsSql).toContain(
      "(SELECT role FROM profiles WHERE id = auth.uid()) = 'admin'"
    )
    // Admin check guards every write policy on catalogue tables
    const adminChecks = rlsSql.match(/\(SELECT role FROM profiles WHERE id = auth\.uid\(\)\) = 'admin'/g) ?? []
    expect(adminChecks.length).toBeGreaterThanOrEqual(6)
  })
})

describe('video source limit (application layer)', () => {
  it('allows adding a source to an episode with none', () => {
    expect(canAddVideoSource(0)).toBe(true)
  })

  it('allows adding a source to an episode with three sources', () => {
    expect(canAddVideoSource(3)).toBe(true)
  })

  it('rejects the 5th source on an episode already holding four', () => {
    expect(canAddVideoSource(4)).toBe(false)
  })
})
