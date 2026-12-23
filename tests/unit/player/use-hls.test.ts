// @vitest-environment happy-dom
// Feature: yoru-anime-platform, Property 11
// Tasks 10.2, 10.3 — HLS lifecycle hook tests
// Property 11: HLS instance destroyed on unmount — Validates: Requirements 5.11, 16.2
// Unit coverage (10.3): loadSource/attachMedia wiring, fatal error propagation,
// native HLS path, teardown behaviour.

import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { renderHook, act } from '@testing-library/react'
import type { RefObject } from 'react'
import * as fc from 'fast-check'
import { useHls } from '@/lib/player/useHls'

// --- Fake hls.js -------------------------------------------------------------

type HlsErrorData = { fatal?: boolean }
type HlsCallback = (event: unknown, data?: HlsErrorData) => void

const FakeHls = vi.hoisted(() => {
  class FakeHls {
    static supported = true
    static Events = { MANIFEST_PARSED: 'mp', ERROR: 'err' } as const
    static instances: FakeHls[] = []

    loadSource = vi.fn()
    attachMedia = vi.fn()
    destroy = vi.fn()
    listeners = new Map<string, HlsCallback[]>()

    constructor() {
      FakeHls.instances.push(this)
    }

    static isSupported(): boolean {
      return FakeHls.supported
    }

    on(event: string, callback: HlsCallback): void {
      const list = this.listeners.get(event) ?? []
      list.push(callback)
      this.listeners.set(event, list)
    }

    emit(event: string, data?: HlsErrorData): void {
      for (const callback of this.listeners.get(event) ?? []) callback(event, data)
    }
  }
  return FakeHls
})

vi.mock('hls.js', () => ({ default: FakeHls }))

// --- Test harness ------------------------------------------------------------

interface VideoCounters {
  added: number
  removed: number
}

function createFakeVideo(): { video: HTMLVideoElement; ref: RefObject<HTMLVideoElement>; counters: VideoCounters } {
  const video = document.createElement('video')
  const counters: VideoCounters = { added: 0, removed: 0 }
  const originalAdd = video.addEventListener.bind(video)
  const originalRemove = video.removeEventListener.bind(video)
  video.addEventListener = ((type: string, listener: EventListenerOrEventListenerObject, options?: unknown) => {
    counters.added++
    return originalAdd(type, listener, options as boolean | AddEventListenerOptions | undefined)
  }) as typeof video.addEventListener
  video.removeEventListener = ((type: string, listener: EventListenerOrEventListenerObject, options?: unknown) => {
    counters.removed++
    return originalRemove(type, listener, options as boolean | EventListenerOptions | undefined)
  }) as typeof video.removeEventListener
  // Guard against happy-dom not implementing media element load()
  video.load = vi.fn()
  return { video, ref: { current: video }, counters }
}

async function flushSetup() {
  await act(async () => {
    await Promise.resolve()
    await Promise.resolve()
    await new Promise(resolve => setTimeout(resolve, 0))
  })
}

beforeEach(() => {
  FakeHls.supported = true
  FakeHls.instances = []
})

afterEach(() => {
  vi.restoreAllMocks()
})

// --- Unit tests (task 10.3) ---------------------------------------------------

describe('useHls — unit behaviour (task 10.3)', () => {
  it('constructs Hls and calls loadSource(url) then attachMedia(video) when supported', async () => {
    const { video, ref } = createFakeVideo()
    const url = 'https://cdn.example.com/episode.m3u8'

    const rendered = renderHook(() => useHls({ url, videoRef: ref }))
    await flushSetup()

    expect(FakeHls.instances).toHaveLength(1)
    const instance = FakeHls.instances[0]
    expect(instance.loadSource).toHaveBeenCalledWith(url)
    expect(instance.attachMedia).toHaveBeenCalledWith(video)

    rendered.unmount()
  })

  it('invokes onError(true) when the instance emits a fatal error', async () => {
    const { ref } = createFakeVideo()
    const onError = vi.fn()

    const rendered = renderHook(() => useHls({ url: 'https://cdn.example.com/e.m3u8', videoRef: ref, onError }))
    await flushSetup()

    expect(FakeHls.instances).toHaveLength(1)
    FakeHls.instances[0].emit(FakeHls.Events.ERROR, { fatal: true })
    expect(onError).toHaveBeenCalledWith(true)

    FakeHls.instances[0].emit(FakeHls.Events.ERROR, { fatal: false })
    expect(onError).toHaveBeenCalledTimes(2)
    expect(onError).toHaveBeenLastCalledWith(false)

    rendered.unmount()
  })

  it('invokes onReady when MANIFEST_PARSED fires', async () => {
    const { ref } = createFakeVideo()
    const onReady = vi.fn()

    const rendered = renderHook(() => useHls({ url: 'https://cdn.example.com/e.m3u8', videoRef: ref, onReady }))
    await flushSetup()

    FakeHls.instances[0].emit(FakeHls.Events.MANIFEST_PARSED)
    expect(onReady).toHaveBeenCalledTimes(1)

    rendered.unmount()
  })

  it('calls destroy() exactly once and clears video.src on unmount', async () => {
    const { video, ref } = createFakeVideo()

    const rendered = renderHook(() => useHls({ url: 'https://cdn.example.com/e.m3u8', videoRef: ref }))
    await flushSetup()

    const instance = FakeHls.instances[0]
    expect(instance.destroy).not.toHaveBeenCalled()

    rendered.unmount()

    expect(instance.destroy).toHaveBeenCalledTimes(1)
    expect(video.getAttribute('src')).toBe('')
  })

  it('native path: no Hls instance is constructed and video.src is set to the url', async () => {
    FakeHls.supported = false
    const { video, ref } = createFakeVideo()
    const url = 'https://cdn.example.com/native.m3u8'
    video.canPlayType = vi.fn(() => 'maybe') as unknown as typeof video.canPlayType

    const rendered = renderHook(() => useHls({ url, videoRef: ref }))
    await flushSetup()

    expect(FakeHls.instances).toHaveLength(0)
    expect(video.getAttribute('src')).toBe(url)

    rendered.unmount()
    expect(video.getAttribute('src')).toBe('')
  })
})

// --- Property 11 (task 10.2) --------------------------------------------------

describe('Property 11: HLS instance destroyed on unmount', () => {
  it('for any number of mount/unmount cycles with the same URL, destroy() is called exactly once per mount and no listener leaks remain on the <video> element', async () => {
    await fc.assert(
      fc.asyncProperty(fc.integer({ min: 1, max: 10 }), async k => {
        // Fresh fake registry per property run
        FakeHls.instances = []
        const { ref, counters } = createFakeVideo()
        const url = 'https://cdn.example.com/episode.m3u8'

        for (let i = 0; i < k; i++) {
          const rendered = renderHook(() => useHls({ url, videoRef: ref }))
          await flushSetup()
          rendered.unmount()
        }

        const totalDestroyCalls = FakeHls.instances.reduce(
          (sum, instance) => sum + instance.destroy.mock.calls.length,
          0
        )
        expect(totalDestroyCalls).toBe(k)
        expect(FakeHls.instances).toHaveLength(k)

        // No residual event listeners on the <video> element
        expect(counters.added).toBe(counters.removed)
      }),
      { numRuns: 100 }
    )
  }, 60_000)
})
