// @vitest-environment happy-dom
// Feature: yoru-anime-platform, Property 12
// Task 10.7 — Watch-progress autosave interval property test
// Property 12: Watch-progress autosave fires at correct intervals — Validates: Requirements 6.1, 6.3
// Also covers the useProgress hook against a fake <video> element: autosave
// POST payloads, retry-on-failure behaviour, and playback continuity.

import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { renderHook, act } from '@testing-library/react'
import type { RefObject } from 'react'
import * as fc from 'fast-check'
import { shouldSave, callsForDuration, SAVE_INTERVAL_SEC } from '@/lib/player/progress-saver'
import { useProgress } from '@/lib/player/useProgress'

// --- Property 12: pure autosave decision --------------------------------------

describe('Property 12: Watch-progress autosave fires at correct intervals', () => {
  it('for any episode duration D, the number of autosave calls equals floor(D / 15)', async () => {
    await fc.assert(
      fc.asyncProperty(fc.integer({ min: 0, max: 10_000 }), durationSec => {
        expect(callsForDuration(durationSec)).toBe(Math.floor(durationSec / SAVE_INTERVAL_SEC))
      }),
      { numRuns: 100 }
    )
  })

  it('for any playback position and last-saved timestamp, shouldSave is true exactly when the advance is at least 15 seconds', async () => {
    await fc.assert(
      fc.asyncProperty(
        fc.integer({ min: 0, max: 10_000 }),
        fc.integer({ min: -1, max: 10_000 }),
        (current, lastSaved) => {
          expect(shouldSave(current, lastSaved)).toBe(current - lastSaved >= 15)
        }
      ),
      { numRuns: 100 }
    )
  })

  it('boundary cases: exactly 14 seconds of advance does not save, exactly 15 does', () => {
    expect(shouldSave(15, 1)).toBe(false)
    expect(shouldSave(15, 0)).toBe(true)
    expect(callsForDuration(0)).toBe(0)
    expect(callsForDuration(14)).toBe(0)
    expect(callsForDuration(15)).toBe(1)
    expect(callsForDuration(10_000)).toBe(666)
  })
})

// --- useProgress hook against a fake <video> -----------------------------------

interface FetchCall {
  url: string
  init: { method: string; body: string }
}

function createFakeVideo(): { video: HTMLVideoElement; ref: RefObject<HTMLVideoElement> } {
  const video = document.createElement('video')
  video.load = vi.fn()
  return { video, ref: { current: video } }
}

function dispatchTimeUpdate(video: HTMLVideoElement) {
  video.dispatchEvent(new Event('timeupdate'))
}

async function flushMicrotasks() {
  await act(async () => {
    await Promise.resolve()
    await Promise.resolve()
  })
}

describe('useProgress — autosave hook behaviour', () => {
  let fetchMock: ReturnType<typeof vi.fn>
  const fetchCalls = (): FetchCall[] =>
    fetchMock.mock.calls.map(([url, init]) => ({
      url: url as string,
      init: init as FetchCall['init'],
    }))
  const savedPayloads = () => fetchCalls().map(call => JSON.parse(call.init.body))

  beforeEach(() => {
    vi.useFakeTimers()
    fetchMock = vi.fn().mockResolvedValue({ ok: true })
    vi.stubGlobal('fetch', fetchMock)
  })

  afterEach(() => {
    vi.unstubAllGlobals()
    vi.useRealTimers()
  })

  it('fires exactly three POST /api/watch-progress calls at the 15s, 30s and 60s thresholds with the expected payload', async () => {
    const { video, ref } = createFakeVideo()

    const rendered = renderHook(() =>
      useProgress({ videoRef: ref, episodeId: 42, animeId: 7, seasonId: 3, enabled: true })
    )

    for (const currentTime of [0, 7, 15, 30, 44, 60]) {
      video.currentTime = currentTime
      await act(async () => {
        dispatchTimeUpdate(video)
      })
      await flushMicrotasks()
    }

    expect(fetchMock).toHaveBeenCalledTimes(3)
    const calls = fetchCalls()
    for (const call of calls) {
      expect(call.url).toBe('/api/watch-progress')
      expect(call.init.method).toBe('POST')
    }
    expect(savedPayloads()).toEqual([
      { episode_id: 42, anime_id: 7, season_id: 3, timestamp_sec: 15 },
      { episode_id: 42, anime_id: 7, season_id: 3, timestamp_sec: 30 },
      { episode_id: 42, anime_id: 7, season_id: 3, timestamp_sec: 60 },
    ])

    rendered.unmount()
  })

  it('does not save anything when disabled', async () => {
    const { video, ref } = createFakeVideo()

    const rendered = renderHook(() =>
      useProgress({ videoRef: ref, episodeId: 42, animeId: 7, enabled: false })
    )

    video.currentTime = 100
    await act(async () => {
      dispatchTimeUpdate(video)
    })
    await flushMicrotasks()

    expect(fetchMock).not.toHaveBeenCalled()

    rendered.unmount()
  })

  it('a failing POST does not interrupt playback and schedules exactly one retry that resends the same payload', async () => {
    const { video, ref } = createFakeVideo()
    fetchMock.mockReset()
    fetchMock.mockRejectedValueOnce(new Error('network down'))
    fetchMock.mockResolvedValue({ ok: true })

    const rendered = renderHook(() =>
      useProgress({ videoRef: ref, episodeId: 9, animeId: 4, seasonId: null, enabled: true })
    )

    video.currentTime = 15
    await act(async () => {
      dispatchTimeUpdate(video)
    })
    await flushMicrotasks()

    // Initial attempt failed; exactly one retry is scheduled 5 s later
    expect(fetchMock).toHaveBeenCalledTimes(1)
    await act(async () => {
      await vi.advanceTimersByTimeAsync(5_000)
    })
    await flushMicrotasks()
    expect(fetchMock).toHaveBeenCalledTimes(2)
    expect(savedPayloads()).toEqual([
      { episode_id: 9, anime_id: 4, season_id: null, timestamp_sec: 15 },
      { episode_id: 9, anime_id: 4, season_id: null, timestamp_sec: 15 },
    ])

    // No further retries once the retry succeeds
    await act(async () => {
      await vi.advanceTimersByTimeAsync(30_000)
    })
    await flushMicrotasks()
    expect(fetchMock).toHaveBeenCalledTimes(2)

    // Playback continues: the timeupdate listener is still attached and saves again
    video.currentTime = 75
    await act(async () => {
      dispatchTimeUpdate(video)
    })
    await flushMicrotasks()
    expect(fetchMock).toHaveBeenCalledTimes(3)
    expect(savedPayloads()[2].timestamp_sec).toBe(75)

    rendered.unmount()
  })
})
