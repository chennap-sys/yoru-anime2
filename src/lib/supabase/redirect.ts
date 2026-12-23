// ============================================================
// YORU — Auth redirect helper
// Requirements: 7.6
// ============================================================

/**
 * Builds the login redirect target for an unauthenticated request to a
 * protected path, preserving the original path in the `redirect` param.
 */
export function buildLoginRedirect(path: string): string {
  return `/login?redirect=${encodeURIComponent(path)}`
}
