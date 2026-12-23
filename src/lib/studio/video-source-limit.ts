// ============================================================
// YORU — Video source limit helper
// The ≤ 4 sources-per-episode rule cannot be a reliable CHECK
// constraint in PostgreSQL (per-row evaluation), so it is enforced
// at the application layer in the Studio API route.
// Requirements: 13.2
// ============================================================

export const MAX_VIDEO_SOURCES_PER_EPISODE = 4

/**
 * Returns true when one more video source may be added to an episode
 * that already holds `existingCount` sources.
 */
export function canAddVideoSource(existingCount: number): boolean {
  return existingCount < MAX_VIDEO_SOURCES_PER_EPISODE
}
