// ============================================================
// YORU — VF/VOSTFR source configuration (server-side only)
//
// Environment-driven feature flag + Provider endpoints +
// language preference + ingestion mode for the VF source
// pipeline (Requirement 19).
//
// Reads process.env at CALL TIME (never captured at module
// load) so Vercel environment changes apply without a rebuild.
//
// No NEXT_PUBLIC_ prefix: these variables must never reach the
// browser bundle. This module is imported exclusively from
// server contexts (API routes / Studio sync services).
//
// Requirements: 19.1, 19.2, 19.12
// ============================================================

/** Language labels used by the ingestion pipeline. */
export type VfLanguagePreference = 'vf' | 'vostfr'

/** Ingestion path selector: iframe embeds (default) or direct streams. */
export type VfIngestionMode = 'iframe' | 'streams'

/** Documented default language preference when unset/invalid. */
export const DEFAULT_VF_LANGUAGE_PREFERENCE: VfLanguagePreference = 'vostfr'

/** Documented default ingestion mode when unset/invalid. */
export const DEFAULT_VF_INGESTION_MODE: VfIngestionMode = 'iframe'

const TRUTHY_FLAG_VALUES = new Set(['true', '1', 'yes', 'on'])

/**
 * Feature flag for the whole VF/VOSTFR source pipeline.
 *
 * Parses `VF_SOURCES_ENABLED` case-insensitively; anything other than an
 * explicit truthy value (including unset, empty, or garbage) resolves to
 * `false`, so the flag fails closed (Requirement 19.2).
 */
export function isVfSourcesEnabled(): boolean {
  const raw = process.env.VF_SOURCES_ENABLED?.trim().toLowerCase()
  return raw != null && TRUTHY_FLAG_VALUES.has(raw)
}

/**
 * Base URL of the self-hosted Zero Mapper instance
 * (`VF_PROVIDER_BASE_URL`).
 *
 * Returns the trimmed URL only when it is an absolute http(s) URL —
 * required whenever the feature is enabled (Requirement 19.1). Unset or
 * invalid values resolve to `null` so callers treat the Provider as
 * unreachable instead of calling a malformed endpoint.
 */
export function getProviderBaseUrl(): string | null {
  return parseAbsoluteHttpBaseUrl(process.env.VF_PROVIDER_BASE_URL)
}

/**
 * Base URL of the self-hosted AnimeSamaApi fallback instance
 * (`VF_PROVIDER_FALLBACK_BASE_URL`).
 *
 * Same absolute http(s) validation as the primary Provider URL; `null`
 * when unset or invalid.
 */
export function getFallbackBaseUrl(): string | null {
  return parseAbsoluteHttpBaseUrl(process.env.VF_PROVIDER_FALLBACK_BASE_URL)
}

/**
 * Preferred ingestion language (`VF_LANGUAGE_PREFERENCE`).
 *
 * Restricted to `vf` | `vostfr`; unset or invalid values resolve to the
 * documented default (`vostfr`), never to an arbitrary label.
 */
export function getLanguagePreference(): VfLanguagePreference {
  const raw = process.env.VF_LANGUAGE_PREFERENCE?.trim().toLowerCase()
  return raw === 'vf' || raw === 'vostfr' ? raw : DEFAULT_VF_LANGUAGE_PREFERENCE
}

/**
 * Ingestion path selector (`VF_INGESTION_MODE`).
 *
 * Restricted to `iframe` | `streams`; unset or invalid values resolve to
 * the documented default (`iframe`) — embed-player ingestion stays the
 * primary path.
 */
export function getIngestionMode(): VfIngestionMode {
  const raw = process.env.VF_INGESTION_MODE?.trim().toLowerCase()
  return raw === 'iframe' || raw === 'streams' ? raw : DEFAULT_VF_INGESTION_MODE
}

// --- Internal helpers -------------------------------------------------------

/** Accepts only absolute http/https URLs; rejects everything else. */
function parseAbsoluteHttpBaseUrl(raw: string | undefined): string | null {
  const trimmed = raw?.trim()
  if (!trimmed) return null

  try {
    const url = new URL(trimmed)
    if (url.protocol !== 'http:' && url.protocol !== 'https:') return null
    return trimmed
  } catch {
    return null
  }
}
