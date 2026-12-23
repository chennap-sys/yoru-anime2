// Feature: yoru-anime-platform, Property 5
// Feature: yoru-anime-platform, Property 6
// Tasks 7.2, 7.4 — Upsert semantics property tests
// Property 5: Watch-history upsert idempotence — Validates: Requirements 6.1, 6.3, 6.4
// Property 6: Watchlist status uniqueness — Validates: Requirements 9.2, 9.3

import { describe, it, expect } from 'vitest'
import * as fc from 'fast-check'
import { MemoryTable } from '../helpers/memory-upsert'
import {
  applyStatus,
  WATCHLIST_STATUSES,
  type WatchlistRow,
  type WatchlistStatus,
} from '@/lib/library/status'

// --- Row shapes -------------------------------------------------------------

type WatchHistoryRow = {
  id: number
  user_id: string
  anime_id: number
  season_id: number | null
  episode_id: number
  timestamp_sec: number
  updated_at: string
}

// --- Property 5: watch-history upsert idempotence ------------------------------

describe('Property 5: Watch-history upsert idempotence', () => {
  it('a sequence of upserts on the same (user_id, episode_id) leaves exactly one row holding the last timestamp', () => {
    fc.assert(
      fc.property(
        fc.uuid(),
        fc.integer({ min: 1, max: 500000 }),
        fc.integer({ min: 1, max: 200 }),
        fc.array(fc.integer({ min: 0, max: 100000 }), {
          minLength: 1,
          maxLength: 10,
        }),
        (userId, animeId, episodeNumber, timestamps) => {
          const table = new MemoryTable<WatchHistoryRow>()
          const episodeId = animeId * 1000 + episodeNumber

          let lastTimestamp = timestamps[0]
          timestamps.forEach((timestamp, index) => {
            lastTimestamp = timestamp
            table.upsert(
              {
                id: index + 1,
                user_id: userId,
                anime_id: animeId,
                season_id: null,
                episode_id: episodeId,
                timestamp_sec: timestamp,
                updated_at: new Date(1_700_000_000_000 + timestamp * 1000).toISOString(),
              },
              ['user_id', 'episode_id']
            )
          })

          const rows = table.all()
          expect(rows).toHaveLength(1)

          const row = rows[0]
          expect(row.user_id).toBe(userId)
          expect(row.episode_id).toBe(episodeId)
          expect(row.timestamp_sec).toBe(lastTimestamp)
        }
      ),
      { numRuns: 100 }
    )
  })
})

// --- Property 6: watchlist status uniqueness -----------------------------------

describe('Property 6: Watchlist status uniqueness', () => {
  it('a sequence of status updates on the same (user_id, anime_id) leaves exactly one row holding the last status', () => {
    fc.assert(
      fc.property(
        fc.uuid(),
        fc.integer({ min: 1, max: 500000 }),
        fc.array(
          fc.constantFrom(...WATCHLIST_STATUSES) as fc.Arbitrary<WatchlistStatus>,
          { minLength: 1, maxLength: 10 }
        ),
        fc.array(fc.integer({ min: 0, max: 10_000_000 }), {
          minLength: 1,
          maxLength: 10,
        }),
        (userId, animeId, statuses, offsets) => {
          const table = new MemoryTable<WatchlistRow>()
          const base = 1_700_000_000_000

          const isoAt = (index: number) =>
            new Date(base + offsets[index % offsets.length]).toISOString()

          let row: WatchlistRow = {
            user_id: userId,
            anime_id: animeId,
            status: statuses[0],
            completed_at: statuses[0] === 'completed' ? isoAt(0) : null,
            updated_at: isoAt(0),
          }
          table.upsert(row, ['user_id', 'anime_id'])

          statuses.forEach((status, index) => {
            row = applyStatus(row, status, isoAt(index))
            table.upsert(row, ['user_id', 'anime_id'])
          })

          const rows = table.all()
          expect(rows).toHaveLength(1)

          const stored = rows[0]
          const lastStatus = statuses[statuses.length - 1]
          expect(stored.user_id).toBe(userId)
          expect(stored.anime_id).toBe(animeId)
          expect(stored.status).toBe(lastStatus)

          // completed_at is set exactly when the resulting status is 'completed'
          if (lastStatus === 'completed') {
            expect(stored.completed_at).not.toBeNull()
          } else {
            expect(stored.completed_at).toBeNull()
          }

          // Last write wins on updated_at
          expect(stored.updated_at).toBe(
            isoAt(statuses.length - 1)
          )
        }
      ),
      { numRuns: 100 }
    )
  })
})
