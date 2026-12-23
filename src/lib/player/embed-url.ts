// ============================================================
// YORU — Embed URL Generator
//
// Builds an iframe embed URL from a configurable pattern stored
// in NEXT_PUBLIC_VIDEO_PROVIDER_PATTERN.
//
// Supported placeholders (case-sensitive):
//   {id}      → anime MAL ID from Tenrai (mal_id)
//   {title}   → URL-encoded primary title from Tenrai
//   {episode} → episode number (integer)
//
// Switching video provider = changing one env variable.
// No code change required.
//
// Example patterns:
//   YouTube   : https://www.youtube.com/embed/{id}
//   MegaPlay  : https://megaplay.buzz/stream/mal/{id}/{episode}/sub
// ============================================================

/** Fallback: YouTube embed used to validate the generation logic. */
const DEFAULT_PATTERN = 'https://www.youtube.com/embed/{id}'

/**
 * Returns the configured embed URL pattern.
 * Falls back to the YouTube embed pattern when the env variable is absent.
 */
export function getProviderPattern(): string {
  return (
    process.env.NEXT_PUBLIC_VIDEO_PROVIDER_PATTERN?.trim() || DEFAULT_PATTERN
  )
}

export interface GenerateEmbedUrlOptions {
  /** Anime MAL identifier from Tenrai (mal_id). */
  id: number | string
  /** Primary title of the anime (used as a slug by some providers). */
  title?: string | null
  /** Episode number — required when the pattern contains {episode}. */
  episode?: number | null
  /**
   * Override the pattern at call-site (useful for per-source providers).
   * Defaults to NEXT_PUBLIC_VIDEO_PROVIDER_PATTERN.
   */
  pattern?: string
}

export interface GenerateEmbedUrlResult {
  url: string | null
  /** Human-readable reason when url is null. */
  error?: string
}

/**
 * Returns all configured provider patterns as an array.
 * Patterns are separated by | in NEXT_PUBLIC_VIDEO_PROVIDER_PATTERN.
 * Example: "https://megaplay.buzz/stream/mal/{id}/{episode}/sub|https://vidcloud.sbs/embed/ani/{id}/{episode}"
 */
export function getAllProviderPatterns(): string[] {
  const raw = process.env.NEXT_PUBLIC_VIDEO_PROVIDER_PATTERN?.trim() || DEFAULT_PATTERN
  return raw.split('|').map(p => p.trim()).filter(Boolean)
}

/**
 * Generates embed URLs for all configured providers.
 * Returns an array of { url, providerName } for each valid provider.
 */
export function generateAllEmbedUrls(options: Omit<GenerateEmbedUrlOptions, 'pattern'>): Array<{ url: string; provider: string }> {
  const patterns = getAllProviderPatterns()
  const results: Array<{ url: string; provider: string }> = []

  for (const pattern of patterns) {
    const { url } = generateEmbedUrl({ ...options, pattern })
    if (url) {
      // Extract provider name from URL hostname
      try {
        const hostname = new URL(pattern.replace('{id}', '1').replace('{episode}', '1').replace('{title}', 'test')).hostname
        results.push({ url, provider: hostname })
      } catch {
        results.push({ url, provider: `provider-${results.length + 1}` })
      }
    }
  }

  return results
}

/**
 * Replaces `{id}`, `{title}`, and `{episode}` placeholders in the provider
 * pattern with the supplied values.
 *
 * Returns `{ url: null, error }` when required data is missing or the
 * resulting URL would be invalid.
 *
 * @example
 * // With NEXT_PUBLIC_VIDEO_PROVIDER_PATTERN="https://megaplay.buzz/stream/mal/{id}/{episode}/sub"
 * generateEmbedUrl({ id: 21, episode: 1 })
 * // → { url: "https://megaplay.buzz/stream/mal/21/1/sub" }
 *
 * @example
 * // With NEXT_PUBLIC_VIDEO_PROVIDER_PATTERN="https://www.youtube.com/embed/{id}"
 * generateEmbedUrl({ id: 'dQw4w9WgXcQ' })
 * // → { url: "https://www.youtube.com/embed/dQw4w9WgXcQ" }
 */
export function generateEmbedUrl({
  id,
  title,
  episode,
  pattern,
}: GenerateEmbedUrlOptions): GenerateEmbedUrlResult {
  const resolvedPattern = pattern?.trim() || getProviderPattern()

  const idStr = String(id ?? '').trim()
  if (!idStr) {
    return { url: null, error: 'Missing content ID — cannot generate embed URL.' }
  }

  const needsTitle = resolvedPattern.includes('{title}')
  if (needsTitle && !title?.trim()) {
    return {
      url: null,
      error: 'Provider pattern requires {title} but no title was supplied.',
    }
  }

  const needsEpisode = resolvedPattern.includes('{episode}')
  if (needsEpisode && (episode == null || !Number.isFinite(episode))) {
    return {
      url: null,
      error: 'Provider pattern requires {episode} but no episode number was supplied.',
    }
  }

  const url = resolvedPattern
    .replace('{id}', encodeURIComponent(idStr))
    .replace('{title}', encodeURIComponent(title?.trim() ?? ''))
    .replace('{episode}', episode != null ? String(episode) : '')

  // Sanity check: unresolved placeholders indicate a misconfigured pattern.
  if (url.includes('{') || url.includes('}')) {
    return {
      url: null,
      error: `Provider pattern contains unresolved placeholders: "${url}". ` +
        'Only {id}, {title} and {episode} are supported.',
    }
  }

  return { url }
}
