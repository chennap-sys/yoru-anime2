// ============================================================
// YORU — Video source ordering (pure logic)
// Requirements: 5.9, 13.4
// Extracted from the watch page so the priority ordering is
// unit-testable in isolation (Property 7).
// ============================================================

import type { VideoSource } from '@/lib/tenrai/types'

/** Index of each priority rank; lower = tried first by the player. */
export const PRIORITY_INDEX: Record<VideoSource['priority'], number> = {
  primary: 0,
  secondary: 1,
  external: 2,
  fallback: 3,
}

function priorityIndex(priority: VideoSource['priority']): number {
  return PRIORITY_INDEX[priority] ?? 99
}

/**
 * Returns only the active sources, sorted by ascending priority index
 * (primary → secondary → external → fallback). The sort is stable: sources
 * sharing the same priority keep their original relative order.
 */
export function orderSources(sources: VideoSource[]): VideoSource[] {
  return sources
    .filter(source => source.active)
    .slice()
    .sort((a, b) => priorityIndex(a.priority) - priorityIndex(b.priority))
}
