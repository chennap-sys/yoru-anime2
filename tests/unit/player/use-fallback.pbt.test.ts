// @vitest-environment happy-dom
// Feature: yoru-anime-platform, Property 7
// Task 10.5 — Video source priority order property test
// Property 7: Video source priority order preserved — Validates: Requirements 5.9, 13.4
// Also covers the useFallback hook behaviour: advance on error, exhaustion,
// and reset (task 10.5 unit coverage).

import { describe, it, expect } from 'vitest'
import { renderHook, act } from '@testing-library/react'
import * as fc from 'fast-check'
import { orderSources, PRIORITY_INDEX } from '@/lib/player/source-order'
import { useFallback } from '@/lib/player/useFallback'
import type { VideoSource } from '@/lib/tenrai/types'

// --- Helpers ------------------------------------------------------------------

const PRIORITIES = ['primary', 'secondary', 'external', 'fallback'] as const

let sourceSeq = 0
function makeSource(overrides: Partial<VideoSource> = {}): VideoSource {
  sourceSeq++
  return {
    id: `src-${sourceSeq}`,
    type: 'mp4',
    url: `https://example.com/v/${sourceSeq}.mp4`,
    language: 'fr',
    priority: 'primary',
    active: true,
    provider: 'TestP',
    ...overrides,
  }
}

/** Deterministic Fisher–Yates shuffle driven by an integer seed. */
function seededShuffle<T>(items: T[], seed: number): T[] {
  const out = items.slice()
  let state = seed >>> 0 || 1
  const next = () => {
    state ^= state << 13
    state ^= state >>> 17
    state ^= state << 5
    state >>>= 0
    return state
  }
  for (let i = out.length - 1; i > 0; i--) {
    const j = next() % (i + 1)
    ;[out[i], out[j]] = [out[j], out[i]]
  }
  return out
}

// --- Property 7: source priority ordering -------------------------------------

describe('Property 7: Video source priority order preserved', () => {
  it('for any set of N active sources (any priorities, duplicates allowed) plus M inactive sources, orderSources returns exactly the active sources in non-decreasing priority order', async () => {
    await fc.assert(
      fc.asyncProperty(
        fc.integer({ min: 1, max: 6 }),
        fc.integer({ min: 0, max: 6 }),
        fc.array(fc.constantFrom(...PRIORITIES), { minLength: 1, maxLength: 6 }),
        fc.array(fc.constantFrom(...PRIORITIES), { minLength: 0, maxLength: 6 }),
        fc.integer({ min: 1, max: 1_000_000 }),
        fc.integer({ min: 0, max: 5 }),
        (activeCount, inactiveCount, activePriorities, inactivePriorities, seed, extraActiveCount) => {
          // Active sources: at least one per drawn priority list, plus duplicates
          const activePrioritiesList = activePriorities.slice(0, activeCount)
          while (activePrioritiesList.length < activeCount) {
            activePrioritiesList.push(activePriorities[0])
          }
          const duplicatedActive = activePrioritiesList.concat(
            Array.from({ length: extraActiveCount }, (_, i) => activePrioritiesList[i % activePrioritiesList.length])
          )

          const activeSources = duplicatedActive.map(priority =>
            makeSource({ priority, active: true })
          )
          const inactiveSources = inactivePriorities
            .slice(0, inactiveCount)
            .map(priority => makeSource({ priority, active: false }))

          const all = seededShuffle(activeSources.concat(inactiveSources), seed)
          const ordered = orderSources(all)

          // Soundness: only active sources are returned, priorities are non-decreasing
          expect(ordered.every(source => source.active)).toBe(true)
          const indexes = ordered.map(source => PRIORITY_INDEX[source.priority])
          for (let j = 1; j < indexes.length; j++) {
            expect(indexes[j]).toBeGreaterThanOrEqual(indexes[j - 1])
          }

          // Exhaustiveness: exactly the active sources are returned, none skipped
          expect(ordered).toHaveLength(activeSources.length)
          expect(new Set(ordered.map(source => source.id)).size).toBe(activeSources.length)
          for (const source of activeSources) {
            expect(ordered.find(candidate => candidate.id === source.id)).toBeDefined()
          }
          for (const source of inactiveSources) {
            expect(ordered.find(candidate => candidate.id === source.id)).toBeUndefined()
          }

          // Stability: equal priorities keep their original relative order
          const activeInInputOrder = all.filter(source => source.active)
          for (let a = 0; a < ordered.length; a++) {
            for (let b = a + 1; b < ordered.length; b++) {
              if (ordered[a].priority === ordered[b].priority) {
                const posA = activeInInputOrder.findIndex(source => source.id === ordered[a].id)
                const posB = activeInInputOrder.findIndex(source => source.id === ordered[b].id)
                expect(posA).toBeLessThan(posB)
              }
            }
          }
        }
      ),
      { numRuns: 100 }
    )
  })
})

// --- Unit cases for orderSources ------------------------------------------------

describe('orderSources — unit cases', () => {
  it('excludes inactive sources', () => {
    const sources = [
      makeSource({ priority: 'secondary', active: false }),
      makeSource({ priority: 'fallback' }),
      makeSource({ priority: 'primary', active: false }),
    ]
    const ordered = orderSources(sources)
    expect(ordered).toHaveLength(1)
    expect(ordered[0].priority).toBe('fallback')
  })

  it('sorts by ascending priority index (primary, secondary, external, fallback)', () => {
    const sources = [
      makeSource({ priority: 'fallback' }),
      makeSource({ priority: 'external' }),
      makeSource({ priority: 'secondary' }),
      makeSource({ priority: 'primary' }),
    ]
    expect(orderSources(sources).map(source => source.priority)).toEqual([
      'primary',
      'secondary',
      'external',
      'fallback',
    ])
  })

  it('keeps original relative order for duplicate priorities (stable sort)', () => {
    const first = makeSource({ priority: 'secondary', url: 'https://example.com/a.mp4' })
    const zeroth = makeSource({ priority: 'primary' })
    const second = makeSource({ priority: 'secondary', url: 'https://example.com/b.mp4' })
    const ordered = orderSources([first, zeroth, second])
    expect(ordered.map(source => source.url)).toEqual([
      zeroth.url,
      first.url,
      second.url,
    ])
  })
})

// --- useFallback hook behaviour -------------------------------------------------

describe('useFallback — hook behaviour', () => {
  it('starts at the first (highest priority) source and advances one source per onSourceError call', () => {
    const sources = [
      makeSource({ priority: 'primary', type: 'iframe' }),
      makeSource({ priority: 'secondary', type: 'iframe' }),
      makeSource({ priority: 'external', type: 'iframe' }),
    ]
    const rendered = renderHook(() => useFallback({ sources }))
    const result = rendered.result.current

    expect(result.currentSource?.id).toBe(sources[0].id)
    expect(result.allSourcesFailed).toBe(false)

    act(() => result.onSourceError())
    expect(rendered.result.current.currentSource?.id).toBe(sources[1].id)

    act(() => rendered.result.current.onSourceError())
    expect(rendered.result.current.currentSource?.id).toBe(sources[2].id)

    rendered.unmount()
  })

  it('sets allSourcesFailed true and currentSource null when every source errored', () => {
    const sources = [
      makeSource({ priority: 'primary', type: 'iframe' }),
      makeSource({ priority: 'secondary', type: 'iframe' }),
    ]
    const rendered = renderHook(() => useFallback({ sources }))

    act(() => rendered.result.current.onSourceError())
    act(() => rendered.result.current.onSourceError())
    // Extra errors after exhaustion must not break the hook
    act(() => rendered.result.current.onSourceError())

    const result = rendered.result.current
    expect(result.allSourcesFailed).toBe(true)
    expect(result.currentSource).toBeNull()

    rendered.unmount()
  })

  it('resetSources restarts from the first source', () => {
    const sources = [
      makeSource({ priority: 'primary', type: 'iframe' }),
      makeSource({ priority: 'secondary', type: 'iframe' }),
      makeSource({ priority: 'external', type: 'iframe' }),
    ]
    const rendered = renderHook(() => useFallback({ sources }))

    act(() => rendered.result.current.onSourceError())
    act(() => rendered.result.current.onSourceError())
    expect(rendered.result.current.currentSource?.id).toBe(sources[2].id)

    act(() => rendered.result.current.resetSources())
    expect(rendered.result.current.currentSource?.id).toBe(sources[0].id)
    expect(rendered.result.current.allSourcesFailed).toBe(false)

    rendered.unmount()
  })
})
