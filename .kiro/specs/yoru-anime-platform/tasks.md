# Implementation Plan: YORU Anime Platform

## Overview

Implement YORU — a full-stack anime streaming platform — using Next.js 14 (App Router), TypeScript, Tailwind CSS, Framer Motion, Supabase (PostgreSQL + Auth), and the Tenrai API. Tasks are ordered foundation-first: project scaffold → database → service layer → UI components → YORU Player → auth → user features → YORU Studio → testing → VF/VOSTFR provider sources (feature-flagged section 18).

---

## Tasks

- [x] 1. Project scaffold and configuration
  - [x] 1.1 Initialise Next.js 14 project with TypeScript, Tailwind CSS, and Framer Motion
    - Run `create-next-app` with the App Router, TypeScript, and Tailwind flags
    - Add Framer Motion, hls.js, @supabase/ssr, @supabase/supabase-js, zod, and fast-check as dependencies
    - Configure `tsconfig.json`, `tailwind.config.ts`, and `next.config.ts` (ISR, image domains)
    - Create the full directory scaffold: `app/(public)`, `app/(auth)`, `app/(user)`, `app/studio`, `app/api`, `lib/tenrai`, `lib/supabase`, `lib/player`, `lib/studio`, `components/ui`, `components/catalogue`, `components/player`, `components/library`, `components/studio`, `tests/integration`
    - _Requirements: 15.1, 16.5_

  - [x] 1.2 Set up environment variables and Supabase project references
    - Define `.env.local` schema: `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`, `TENRAI_BASE_URL`
    - Add `.env.example` with placeholder values and add `.env.local` to `.gitignore`
    - _Requirements: 7.8, 10.4_

- [x] 2. Database schema and RLS policies
  - [x] 2.1 Write SQL migration for all nine tables
    - Create `profiles`, `anime`, `seasons`, `episodes`, `video_sources`, `watch_history`, `watchlist`, `relations`, and `audit_logs` tables exactly as specified in the design schema
    - Add all constraints: `UNIQUE(anime_id, season_number)`, `UNIQUE(season_id, episode_number)`, `UNIQUE(user_id, episode_id)`, `UNIQUE(user_id, anime_id)`, `max_sources_per_episode` CHECK (≤ 4 sources)
    - _Requirements: 10.1, 10.2, 10.3, 11.5, 12.5_

  - [x] 2.2 Write SQL migration for all RLS policies
    - Enable RLS on every table
    - `anime`, `seasons`, `episodes`, `video_sources`, `relations`: public SELECT, admin-only INSERT/UPDATE/DELETE
    - `profiles`: SELECT and UPDATE restricted to `auth.uid() = id`; admin full access
    - `watch_history`, `watchlist`: SELECT/INSERT/UPDATE/DELETE restricted to `auth.uid() = user_id`
    - `audit_logs`: admin SELECT only, no direct client write
    - Admin check: `(SELECT role FROM profiles WHERE id = auth.uid()) = 'admin'`
    - _Requirements: 10.1, 10.2, 10.3, 10.6_

  - [x]* 2.3 Write unit tests for schema constraints
    - Test `max_sources_per_episode` CHECK rejects a 5th source
    - Test `UNIQUE(user_id, episode_id)` on `watch_history` enforces one row per pair
    - Test `UNIQUE(user_id, anime_id)` on `watchlist` enforces one row per pair
    - _Requirements: 13.2, 6.4, 9.3_

- [x] 3. Supabase client utilities
  - [x] 3.1 Implement `lib/supabase/server.ts` — server-side Supabase client
    - Export `createServerClient()` using `@supabase/ssr`, injecting cookies from Next.js `headers()`
    - Expose a separate `createServiceRoleClient()` for admin-only server operations, ensuring the service-role key is never bundled into client code
    - _Requirements: 7.8, 10.4_

  - [x] 3.2 Implement `lib/supabase/browser.ts` — browser-side Supabase client
    - Export a singleton `createBrowserClient()` using the anon key only
    - _Requirements: 7.8, 10.4_

  - [x] 3.3 Implement `lib/supabase/middleware.ts` — session refresh middleware
    - Create Next.js `middleware.ts` at the project root that calls `supabase.auth.getSession()` on every request to refresh the session cookie
    - Redirect unauthenticated requests to `(user)` and `studio` routes to `/login?redirect=<path>`
    - _Requirements: 7.6_

- [x] 4. Checkpoint — Foundation complete
  - Confirm environment variables resolve, Supabase tables and RLS policies exist, and middleware compiles without errors. Ask the user if anything needs adjustment before proceeding.

- [x] 5. Tenrai API service layer
  - [x] 5.1 Implement `lib/tenrai/types.ts` — Tenrai type definitions
    - Define `TenraiAnime`, `TenraiSeason`, `TenraiEpisode`, `TenraiRelation`, and all supporting interfaces matching the Jikan v4 response shape
    - _Requirements: 1.1, 18.6_

  - [x] 5.2 Implement `lib/tenrai/client.ts` — API_Client with token-bucket rate limiter
    - Implement `ApiClient` class with `get<T>(path, params)` method
    - Maintain a module-level sliding-window counter capped at 60 requests per minute; delay the 61st+ request until a new token is available (no silent drops)
    - Maintain an in-flight map keyed by URL+params; concurrent identical requests return the same Promise
    - Apply `revalidate: 300` to all `fetch` calls for Next.js cache integration
    - _Requirements: 1.2, 1.3, 1.4, 1.5_

  - [x]* 5.3 Write property test for API_Client — rate limiter (Property 9)
    - **Property 9: Rate-limiter delays the 61st request**
    - **Validates: Requirements 1.5**
    - Fire 61+ requests in a single window; assert no request is dropped and the 61st is delayed
    - Tag: `// Feature: yoru-anime-platform, Property 9: Rate-limiter delays the 61st request`

  - [x]* 5.4 Write property test for API_Client — request deduplication (Property 10)
    - **Property 10: Concurrent identical requests deduplicate to one outbound call**
    - **Validates: Requirements 1.4**
    - Fire N ≥ 2 concurrent requests for the same URL; assert exactly one outbound `fetch` call
    - Tag: `// Feature: yoru-anime-platform, Property 10: Concurrent identical requests deduplicate to one outbound call`

  - [x]* 5.5 Write unit tests for API_Client
    - Successful response returns parsed JSON
    - 429/503 from Tenrai returns structured error object (status + message, no stack trace)
    - Network failure returns structured error object
    - _Requirements: 1.3, 18.1_

  - [x]* 5.6 Write property test for Tenrai serialisation round-trip (Property 1)
    - **Property 1: Anime serialisation round-trip**
    - **Validates: Requirements 18.6**
    - Generate arbitrary valid `TenraiAnime` objects; assert `JSON.parse(JSON.stringify(parsed))` deeply equals first parse
    - Tag: `// Feature: yoru-anime-platform, Property 1: Anime serialisation round-trip`

  - [x] 5.7 Implement `lib/tenrai/catalogue.ts` — Catalog_Service
    - Implement `CatalogueService` with: `listAnime(query)`, `getAnimeById(id)`, `getAnimeSeasons(id)`, `getSeasonEpisodes(animeId, seasonNum, page?)`, `searchAnime(q)`
    - Apply default page size of 24 for catalogue and 50 for episode lists
    - Return structured error objects on Tenrai 4xx/5xx; never expose stack traces
    - _Requirements: 1.1, 1.2, 1.3, 1.6, 4.2_

  - [x] 5.8 Implement `lib/tenrai/search.ts` — Search_Service
    - Match queries (≥ 2 chars) against French, English, and Japanese title fields (case-insensitive)
    - Return empty array when no titles match; do not fabricate results
    - _Requirements: 2.1, 2.2, 2.3_

  - [x]* 5.9 Write property test for Search_Service — results contain query term (Property 2)
    - **Property 2: Search results contain the query term**
    - **Validates: Requirements 2.1, 2.2**
    - For any non-empty query ≥ 2 chars, every returned item matches in at least one title field
    - Tag: `// Feature: yoru-anime-platform, Property 2: Search results contain the query term`

  - [x] 5.10 Implement `lib/tenrai/filters.ts` — Filter_Service
    - Support filtering by genre, release year, and airing status (`ongoing`, `finished`, `upcoming`)
    - Support sorting by `title` (alphabetical), `popularity`, and `rating`
    - Apply AND semantics when multiple filters are active
    - Resetting all filters returns the full unfiltered dataset
    - _Requirements: 2.4, 2.5, 2.6, 2.7_

  - [x]* 5.11 Write property test for Filter_Service — AND semantics (Property 3)
    - **Property 3: Filter AND semantics**
    - **Validates: Requirements 2.4, 2.6**
    - For any combination of genre + year + status filters, every returned item satisfies all active filters
    - Tag: `// Feature: yoru-anime-platform, Property 3: Filter AND semantics`

  - [x]* 5.12 Write property test for Filter_Service — reset restores full catalogue (Property 8)
    - **Property 8: Filter reset restores full catalogue**
    - **Validates: Requirements 2.7**
    - After resetting all filters, the result set is a superset of any previously filtered set
    - Tag: `// Feature: yoru-anime-platform, Property 8: Filter reset restores full catalogue`

  - [x]* 5.13 Write unit tests for Filter_Service and Search_Service
    - Filtering by genre, year, and status each return only matching items
    - Combining two filters applies AND semantics (concrete examples)
    - Sorting by `title`, `popularity`, and `rating` produces the correct order
    - Query matching no entries returns empty array
    - _Requirements: 2.1, 2.2, 2.4, 2.5, 18.2_

  - [x] 5.14 Implement `lib/tenrai/catalogue.ts` — Pagination_Service (extend Catalog_Service)
    - Add `Pagination_Service` logic: compute `totalPages = ⌈total / pageSize⌉`, expose `page`, `pageSize`, `totalPages` in `CataloguePage`
    - _Requirements: 1.6, 1.7_

  - [x]* 5.15 Write property test for pagination coverage (Property 4)
    - **Property 4: Pagination coverage**
    - **Validates: Requirements 1.6, 1.7**
    - For arbitrary N and P, iterating all pages yields exactly N distinct items — no duplicates, no omissions
    - Tag: `// Feature: yoru-anime-platform, Property 4: Pagination coverage`

- [x] 6. Next.js API routes — catalogue proxy
  - [x] 6.1 Implement `app/api/catalogue/route.ts`
    - GET handler: forward query params to `Catalog_Service.listAnime()` and return paginated JSON
    - Apply `Cache-Control: s-maxage=300` on the response
    - _Requirements: 1.1, 1.2, 1.6_

  - [x] 6.2 Implement `app/api/catalogue/search/route.ts`
    - GET handler: require `q` param ≥ 2 chars; call `Search_Service`; return suggestions within 300 ms
    - Return structured error if `q` is missing or too short
    - _Requirements: 2.1_

  - [x] 6.3 Implement `app/api/anime/[id]/route.ts` and seasons/episodes sub-routes
    - `GET /api/anime/[id]` — full detail + relations via `Catalog_Service.getAnimeById()`
    - `GET /api/anime/[id]/seasons` — seasons list
    - `GET /api/anime/[id]/seasons/[sid]/episodes` — paginated episodes (50/page)
    - _Requirements: 3.1, 3.3, 3.4, 4.1, 4.2_

- [x] 7. Next.js API routes — user data
  - [x] 7.1 Implement `app/api/watch-progress/route.ts`
    - POST handler: verify authenticated session; upsert `watch_history` row `(user_id, episode_id)` with `timestamp_sec` and `updated_at = now()`
    - Return 401 if no session
    - _Requirements: 6.1, 6.3, 6.4_

  - [x]* 7.2 Write property test for watch-history upsert idempotence (Property 5)
    - **Property 5: Watch-history upsert idempotence**
    - **Validates: Requirements 6.1, 6.3, 6.4**
    - Calling the upsert twice with the same `(user_id, episode_id, timestamp_sec)` results in exactly one row holding the latest timestamp
    - Tag: `// Feature: yoru-anime-platform, Property 5: Watch-history upsert idempotence`

  - [x] 7.3 Implement `app/api/library/route.ts`
    - GET: return user's watchlist rows
    - POST: insert or upsert a watchlist entry with status
    - PATCH: update `status` (and `completed_at` when status = `completed`) on existing row
    - DELETE: remove watchlist row
    - All handlers verify session; return 401 otherwise
    - _Requirements: 9.1, 9.2, 9.3, 9.4, 9.6_

  - [x]* 7.4 Write property test for watchlist status uniqueness (Property 6)
    - **Property 6: Watchlist status uniqueness**
    - **Validates: Requirements 9.2, 9.3**
    - Any sequence of status updates on the same `(user_id, anime_id)` pair results in exactly one row holding the last-applied status
    - Tag: `// Feature: yoru-anime-platform, Property 6: Watchlist status uniqueness`

  - [x] 7.5 Implement `app/api/profile/route.ts`
    - GET: return own `profiles` row (no password hash)
    - PATCH: validate username (3–30 alphanumeric/_), check uniqueness, persist to `profiles`
    - Return 409 on username conflict; preserve form state via field-level error response
    - _Requirements: 8.1, 8.2, 8.3, 8.4_

- [x] 8. Checkpoint — API routes complete
  - Ensure all API routes compile, return correct HTTP status codes, and reject unauthenticated requests where required. Ask the user if any route behaviour needs adjustment.

- [x] 9. YORU Studio API routes
  - [x] 9.1 Implement admin role guard helper
    - Write `requireAdmin(request)` helper: reads server session, checks `profiles.role = 'admin'`, returns 403 if not admin
    - Used by all Studio routes
    - _Requirements: 10.3, 11.6, 14.5_

  - [x] 9.2 Implement `app/api/studio/anime/route.ts` and `[id]/route.ts`
    - GET `/api/studio/anime`: paginated anime list (admin view)
    - POST `/api/studio/anime`: validate with Zod schema, insert into `anime`, write `audit_logs` entry
    - PATCH `/api/studio/anime/[id]`: validate, update, write `audit_logs`
    - DELETE `/api/studio/anime/[id]`: cascade-delete within transaction, write `audit_logs`
    - _Requirements: 11.1, 11.2, 11.3, 11.5, 11.6_

  - [x] 9.3 Implement `app/api/studio/seasons/route.ts` and `[sid]/route.ts`
    - POST: create season (unique season number per anime), write `audit_logs`
    - PATCH: update season fields or reorder (`order` field batch-update in single transaction)
    - DELETE: cascade-delete episodes and video sources, write `audit_logs`
    - _Requirements: 12.1, 12.2, 12.5_

  - [x] 9.4 Implement `app/api/studio/episodes/route.ts` and `[eid]/route.ts`
    - POST: create episode; validate episode number unique within season
    - PATCH: validate episode number uniqueness before saving
    - DELETE: cascade-delete video sources, write `audit_logs`
    - _Requirements: 12.3, 12.4, 12.5_

  - [x] 9.5 Implement `app/api/studio/video-sources/route.ts` and `[vid]/route.ts`
    - POST: validate provider, type, URL, language, `iframe_authorised` (required true when type = iframe); enforce ≤ 4 sources per episode
    - PATCH: on URL update of active source, write `audit_logs`; on deactivation, set `active = false`
    - DELETE: soft-delete (set `active = false`) or hard-delete per design
    - _Requirements: 13.1, 13.2, 13.3, 13.4, 13.5_

  - [x] 9.6 Implement `app/api/studio/users/route.ts` and `[uid]/route.ts`
    - GET: paginated user list (username, email, role, created_at, is_active)
    - PATCH: update `role` or `is_active`; write `audit_logs` for role changes; block sign-in without deleting data when deactivated
    - _Requirements: 14.1, 14.2, 14.3, 14.5_

  - [x] 9.7 Implement `lib/studio/validation.ts` — Zod schemas
    - Define and export Zod schemas for: `AnimeCreate`, `AnimeUpdate`, `SeasonCreate`, `SeasonUpdate`, `EpisodeCreate`, `EpisodeUpdate`, `VideoSourceCreate`, `VideoSourceUpdate`, `UserUpdate`
    - Return 422 with field-level errors on validation failure
    - _Requirements: 11.3, 11.6, 13.1_

  - [x] 9.8 Implement `lib/studio/audit.ts` — audit log writer
    - Export `writeAuditLog({ adminId, tableName, action, rowId, payload })` using the service-role client
    - Redact sensitive fields (passwords, tokens) from payload before storing
    - _Requirements: 10.5, 13.5, 14.2_

- [x] 10. YORU Player — hooks and component
  - [x] 10.1 Implement `lib/player/useHls.ts` — HLS lifecycle hook
    - On mount: check `Hls.isSupported()`; if true, instantiate `new Hls()`, call `loadSource(url)` and `attachMedia(videoRef.current)`; if false and native HLS, set `video.src = url` directly (Safari)
    - Register `MANIFEST_PARSED` and `ERROR` listeners
    - On unmount or source change: call `hls.destroy()`, set `video.src = ''`, call `video.load()`
    - _Requirements: 5.2, 5.3, 5.11, 16.2_

  - [x]* 10.2 Write property test for HLS instance destroyed on unmount (Property 11)
    - **Property 11: HLS instance destroyed on unmount**
    - **Validates: Requirements 5.11, 16.2**
    - For any HLS source mounted in the player, navigating away calls `hls.destroy()` exactly once and leaves no residual event listeners on the `<video>` element
    - Tag: `// Feature: yoru-anime-platform, Property 11: HLS instance destroyed on unmount`

  - [x]* 10.3 Write unit tests for useHls
    - `hls.destroy()` called on unmount (spy verification)
    - Fallback source switch fires within 10 s of a fatal HLS error
    - Native HLS path sets `video.src` directly without constructing an `Hls` instance
    - _Requirements: 5.2, 5.3, 5.11, 18.5_

  - [x] 10.4 Implement `lib/player/useFallback.ts` — source fallback hook
    - On `Hls.Events.ERROR` with `fatal: true` or on a 10-second `loadeddata` timeout, increment `sourceIndex`
    - Stop incrementing at the last source; expose `currentSource` derived from `sources[sourceIndex]`
    - When all sources are exhausted, set an `allSourcesFailed` flag
    - _Requirements: 5.9, 5.10_

  - [x]* 10.5 Write property test for video source priority order (Property 7)
    - **Property 7: Video source priority order preserved**
    - **Validates: Requirements 5.9, 13.4**
    - For any episode with N active sources, the player attempts them in ascending priority order and never skips an active source that hasn't been tried
    - Tag: `// Feature: yoru-anime-platform, Property 7: Video source priority order preserved`

  - [x] 10.6 Implement `lib/player/useProgress.ts` — watch-progress autosave hook
    - Register a `timeupdate` listener on the `<video>` element using `useRef` to track last-saved timestamp
    - Fire a debounced POST to `/api/watch-progress` every 15 seconds of real playback
    - On POST failure: queue one retry after 5 seconds; log error without pausing playback
    - _Requirements: 6.1, 6.5_

  - [x]* 10.7 Write property test for watch-progress autosave interval (Property 12)
    - **Property 12: Watch-progress autosave fires at correct intervals**
    - **Validates: Requirements 6.1, 6.3**
    - For episode of duration D played continuously, exactly ⌊D / 15⌋ POST calls fire, each carrying episode ID, season ID, anime ID, and current timestamp
    - Tag: `// Feature: yoru-anime-platform, Property 12: Watch-progress autosave fires at correct intervals`

  - [x] 10.8 Implement `lib/player/YoruPlayer.tsx` — YORU Player component
    - Accept `PlayerProps`: `sources`, `episodeId`, `savedTimestamp`, `subtitleTracks`, `audioTracks`, `onProgress`, `onEnded`
    - Wire `useHls`, `useFallback`, and `useProgress` hooks
    - Render: `<video>` element (or sandboxed `<iframe>` for iframe sources), `PlayerControls`, `SubtitleSelector`, `QualitySelector`
    - Offer "resume from saved position" prompt when `savedTimestamp` is provided
    - Display "content unavailable" message when `allSourcesFailed` is true
    - _Requirements: 5.1, 5.4, 5.5, 5.6, 5.7, 5.8, 5.10, 6.2_

  - [x] 10.9 Implement `components/player/PlayerControls.tsx`, `SubtitleSelector.tsx`, `QualitySelector.tsx`
    - `PlayerControls`: play/pause, seek bar with current time/duration, volume + mute, fullscreen toggle
    - `SubtitleSelector`: list and toggle subtitle tracks (hide when no tracks)
    - `QualitySelector`: list quality levels from hls.js, manual selection (hide for MP4/iframe)
    - All controls reachable via keyboard navigation
    - _Requirements: 5.4, 5.5, 5.6, 5.7, 15.6_

- [x] 11. Checkpoint — Player complete
  - Confirm the YORU Player renders, plays MP4 and HLS sources, falls back correctly, and autosaves progress. Ask the user if playback behaviour needs adjustment.

- [x] 12. Auth pages and flows
  - [x] 12.1 Implement `app/(auth)/login/page.tsx`
    - Form: email + password; call `supabase.auth.signInWithPassword()`
    - On success: redirect to `redirect` query param or `/`
    - On failure: display error without exposing technical details
    - _Requirements: 7.3, 7.6, 15.4_

  - [x] 12.2 Implement `app/(auth)/register/page.tsx`
    - Form: email + password (≥ 8 chars); call `supabase.auth.signUp()`
    - On duplicate email: display "email already in use" error
    - On success: insert `profiles` row (username derived from email prefix, role = 'user')
    - _Requirements: 7.1, 7.2_

  - [x] 12.3 Implement `app/(auth)/reset-password/page.tsx`
    - Form: email; call `supabase.auth.resetPasswordForEmail()`
    - Confirm reset link sent; handle timeout/error display
    - _Requirements: 7.4_

  - [x]* 12.4 Write integration tests for auth flows
    - Registration with new email creates a `profiles` row
    - Registration with duplicate email returns error
    - Sign-in with valid credentials returns session
    - Password reset sends email within timeout
    - Sign-out invalidates session
    - Expired session redirects to login with `redirect` parameter
    - _Requirements: 7.1, 7.2, 7.3, 7.4, 7.5, 7.6, 18.3_

- [x] 13. Public pages — catalogue and anime detail
  - [x] 13.1 Implement shared UI components (`components/ui/`)
    - `Button`, `Card`, `Modal`, `Badge`, `Spinner`, `EmptyState`, `ErrorMessage`, `ImageWithFallback`
    - Dark theme with pink/violet accents; WCAG 2.1 AA colour contrast (≥ 4.5:1 for body text)
    - All interactive elements keyboard-navigable
    - `ImageWithFallback`: on `onError`, replace `src` with styled SVG placeholder
    - _Requirements: 15.1, 15.5, 15.6, 15.7, 15.8, 15.9, 3.5_

  - [x] 13.2 Implement catalogue components (`components/catalogue/`)
    - `AnimeCard`: cover image with lazy loading + progressive placeholder, title, rating, status badge
    - `CatalogueGrid`: responsive grid, renders `AnimeCard` list
    - `FilterBar`: genre, year, status dropdowns + sort control + reset button
    - `SearchBar`: debounced input (≥ 2 chars), calls `/api/catalogue/search`, renders suggestions
    - _Requirements: 1.6, 2.1, 2.3, 2.4, 2.5, 2.7, 15.2, 15.3_

  - [x] 13.3 Implement `app/(public)/page.tsx` — Home page
    - Server Component: fetch top anime via `Catalog_Service` with `generateStaticParams` for ISR
    - Display featured section with Framer Motion entrance animation (≤ 300 ms)
    - Show loading skeleton while fetching; styled error message on failure
    - _Requirements: 15.2, 15.3, 15.4, 15.10_

  - [x] 13.4 Implement `app/(public)/catalogue/page.tsx` — Catalogue page
    - Server Component: fetch paginated list; pass `FilterBar`, `SearchBar`, `CatalogueGrid` as Client Components
    - Display 24 animes per page; pagination controls for navigation
    - Empty-state illustration when no results match filters
    - _Requirements: 1.6, 1.7, 2.6, 2.7, 15.9_

  - [x] 13.5 Implement `app/(public)/anime/[id]/page.tsx` — Anime detail page
    - Fetch cover image, poster, synopsis, genres, year, studio, status, rating, trailer URL, seasons, relations
    - Render embedded trailer player when trailer URL present
    - Display seasons/films/OVAs/ONAs/specials in chronological order
    - Display each relation with type and link to related anime detail page
    - Wrap each section in a React Error Boundary
    - _Requirements: 3.1, 3.2, 3.3, 3.4, 3.5, 3.6, 16.3_

  - [x] 13.6 Implement `app/(public)/anime/[id]/season/[sid]/episode/[eid]/page.tsx` — Watch page
    - Fetch episode video sources from Supabase, `savedTimestamp` from `watch_history`
    - Render `YoruPlayer` with sources, `savedTimestamp`, and episode navigation
    - Visually mark watched episodes in episode list (authenticated users)
    - Wrap player and episode list in separate Error Boundaries
    - _Requirements: 4.1, 4.3, 4.5, 5.1–5.11, 6.2, 16.3_

- [x] 14. User pages — profile, library, history
  - [x] 14.1 Implement `components/library/` — LibraryList, StatusBadge
    - `LibraryList`: filterable and sortable list grouped by status; each entry shows anime info + status badge + action buttons
    - `StatusBadge`: colour-coded badge for `watching`, `completed`, `plan_to_watch`, `on_hold`, `dropped`
    - _Requirements: 9.1, 9.5_

  - [x] 14.2 Implement `app/(user)/library/page.tsx` — Library page
    - Fetch user's watchlist from `/api/library`; render `LibraryList`
    - Add/change status via PATCH; remove via DELETE; completion date recorded on `completed`
    - _Requirements: 9.2, 9.3, 9.4, 9.6_

  - [x] 14.3 Implement `app/(user)/history/page.tsx` — Watch history page
    - Fetch `watch_history` rows ordered by `updated_at DESC`
    - Display anime title, episode, timestamp, and date; link to resume watching
    - _Requirements: 6.1, 6.3_

  - [x] 14.4 Implement `app/(user)/profile/page.tsx` — Profile page
    - Display username, avatar, account creation date, total watch time
    - Inline edit form for username with validation (3–30 alphanumeric/_); 409 conflict error preserved in form
    - _Requirements: 8.1, 8.2, 8.3, 8.4_

- [x] 15. YORU Studio — admin interface
  - [x] 15.1 Implement `components/studio/` — DataTable, ConfirmModal, VideoSourceForm
    - `DataTable`: sortable, paginated table for anime/user listings
    - `ConfirmModal`: requires explicit user confirmation before destructive actions
    - `VideoSourceForm`: form with provider, type, URL, language, active, `iframe_authorised` fields; Zod-validated
    - _Requirements: 11.4, 13.1, 13.3_

  - [x] 15.2 Implement `app/studio/page.tsx` — Studio dashboard
    - Admin-only: verify role server-side, redirect to `/` if not admin
    - Display summary counts: animes, episodes, users
    - _Requirements: 10.3_

  - [x] 15.3 Implement `app/studio/anime/page.tsx` and `anime/[id]/edit/page.tsx` — Anime management
    - List page: `DataTable` with search and pagination; "Create" button opens create form
    - Edit page: pre-populated form; "Delete" triggers `ConfirmModal` before DELETE request
    - Forms validate all required fields before submitting to Studio API routes
    - _Requirements: 11.1, 11.2, 11.3, 11.4, 11.6_

  - [x] 15.4 Implement `app/studio/seasons/[sid]/episodes/page.tsx` — Season and episode management
    - Drag-to-reorder seasons (batch-update `order` in one transaction)
    - Episode table per season; add/edit/delete episode forms
    - Video source management per episode via `VideoSourceForm`
    - _Requirements: 12.1, 12.2, 12.3, 12.4, 12.5, 13.1, 13.2, 13.3, 13.4, 13.5_

  - [x] 15.5 Implement `app/studio/users/page.tsx` — User management
    - Paginated user list: username, email, role, created_at, is_active
    - Role change and deactivation via PATCH; both write to `audit_logs`
    - Display watch history and library statistics for selected user (no password hash)
    - _Requirements: 14.1, 14.2, 14.3, 14.4, 14.5_

  - [ ]* 15.6 Write integration tests for YORU Studio CRUD
    - Admin can create, read, update, and delete an anime
    - Deleting an anime cascades to seasons, episodes, video sources
    - Non-admin request to Studio routes returns 403
    - All mutations produce an `audit_logs` row
    - _Requirements: 11.1, 11.5, 10.3, 10.5, 18.4_

- [x] 16. Error handling and observability
  - [x] 16.1 Implement global error boundary and client-side error logger
    - Create `app/error.tsx` and `app/global-error.tsx` as Next.js error boundaries
    - Add `window.onerror` + `window.addEventListener('unhandledrejection')` handler in a Client Component that sends errors to a centralised logger; never display raw stack traces to users
    - _Requirements: 15.4, 16.3, 16.4_

  - [x] 16.2 Add per-section React Error Boundaries to all major page sections
    - Wrap player, episode list, related works, library, and catalogue grid each in their own `<ErrorBoundary>` component with a fallback UI
    - _Requirements: 16.3_

- [x] 17. Final checkpoint — Full integration
  - Run `tsc --noEmit` to confirm no TypeScript errors. Run the full test suite (`jest --runInBand` or `vitest run`). Ensure all 12 property tests pass with ≥ 100 iterations each. Ask the user if any final adjustments are needed before shipping.

- [ ] 18. VF/VOSTFR sources — Provider integration (feature-flagged)
  - [ ] 18.1 Add VF source configuration and feature flag
    - Add env vars to `.env.example` / `.env.local`: `VF_SOURCES_ENABLED` (default `false`), `VF_PROVIDER_BASE_URL` (self-hosted Zero Mapper), `VF_PROVIDER_FALLBACK_BASE_URL` (self-hosted AnimeSamaApi), `VF_LANGUAGE_PREFERENCE` (`vf` | `vostfr`), `VF_INGESTION_MODE` (`iframe` default | `streams`)
    - Implement `lib/vfsources/config.ts` reading these vars server-side only; export `isVfSourcesEnabled()`, `getProviderBaseUrl()`, `getFallbackBaseUrl()`, `getLanguagePreference()`, `getIngestionMode()`
    - _Requirements: 19.1, 19.2, 19.12_

  - [ ] 18.2 Write migration for `provider_mappings` and `video_sources` additions
    - Create `provider_mappings` (anime_id, season_id, provider, provider_anime_slug, season_slug, language_categories, last_synced_at, status, timestamps) with `UNIQUE(anime_id, season_id, provider)` and cascade deletes
    - Add `video_sources.needs_proxy boolean NOT NULL DEFAULT false`, `video_sources.iframe_authorised boolean NOT NULL DEFAULT false`, and `UNIQUE(episode_id, url)` constraint
    - RLS: public SELECT, admin-only INSERT/UPDATE/DELETE on `provider_mappings`
    - _Requirements: 19.3, 19.6_

  - [ ] 18.3 Implement `lib/vfsources/client.ts` and `zeroMapper.ts` — Zero Mapper adapter
    - Typed HTTP client for the self-hosted Zero Mapper instance (no rate-limit coupling with the Tenrai client)
    - Adapters for `/map` (resolve MAL/`tenrai_id` → provider slug), `/animesama/map/:id` (seasons, VOSTFR/VF categories, season slugs), `/animesama/servers/:id/:episode` (servers per season + `sub|dub` category — collect `serverType` and embed player URLs first; these are the primary iframe ingestion input), `/animesama/hls/:id/:episode` (direct `.m3u8`/`.mp4` URLs, quality info, required Referer/User-Agent headers — fallback extraction only)
    - Return structured error objects on 4xx/5xx/network failure — never throw raw stack traces
    - _Requirements: 19.1, 19.9_

  - [ ] 18.4 Implement `lib/vfsources/animesamaApi.ts` — fallback provider adapter
    - AnimeSamaApi adapter: search, multi-season/film/OAV episode lists, server/embed player URL collection for Sibnet/Vidmoly/SmoothPre/SendVid hosts (preferred — feeds iframe ingestion), direct Mp4/M3U8 resolution as the stream-extraction fallback, native VOSTFR/VF language versions
    - Selection rule: Zero Mapper first; on error or empty VF/VOSTFR result, fall back to AnimeSamaApi; on double failure, record `status='error'` and ingest nothing
    - _Requirements: 19.1, 19.9_

  - [ ] 18.5 Implement `lib/vfsources/sync.ts` — VF_Source_Service sync pipeline
    - Resolve mapping via `provider_mappings` cache; on miss, call Provider mapping endpoints and persist the Provider_Mapping (slugs + language categories)
    - For each Season and each language category (`vf`, `vostfr`), resolve per-episode sources iframe-first: collect servers-endpoint embed player URLs (`serverType` + embed URL) as the primary input; attempt `.m3u8`/`.mp4` extraction (hls endpoint, with provider-reported header requirements) only when no usable embed server exists, embeds fail, or `VF_INGESTION_MODE=streams`
    - Write sync outcome (`ok` | `no_sources` | `error`) and `last_synced_at` on the mapping row; write an `audit_logs` entry per run (admin ID, anime, outcome, UTC timestamp)
    - Never fabricate sources: an episode with no resolved URL yields no `video_sources` row
    - _Requirements: 19.1, 19.3, 19.9, 19.11_

  - [ ] 18.6 Implement `lib/vfsources/ingest.ts` — `video_sources` ingestion
    - Map category → language label (`vf` | `vostfr`); set `provider` from the source adapter (`zero-mapper-animesama` | `animesama-api`)
    - Iframe-first ingestion: embed URLs become rows with `source_type='iframe'`, `iframe_authorised=true`, `needs_proxy=false`
    - mp4/hls fallback rows (no usable embed server, or `VF_INGESTION_MODE=streams`): set `source_type` from the stream URL and `needs_proxy=true` only when Referer/User-Agent headers or CORS restrictions are reported
    - Honour `VF_INGESTION_MODE` (`iframe` default | `streams`) when choosing which path writes rows
    - Skip ingestion when `(episode_id, url)` already exists (idempotent sync)
    - Assign priority from `VF_LANGUAGE_PREFERENCE`: preferred language → `primary`/`secondary`, other → `external`/`fallback`
    - Respect the ≤ 4 sources per episode cap across the mixed iframe/mp4/hls row set (stop inserting once full); set `active = true`
    - _Requirements: 19.4, 19.5, 19.6, 13.2_

  - [ ] 18.7 Implement `app/api/stream/[vid]/route.ts` — Source_Proxy passthrough (optional fallback path)
    - Fallback-path task: exercised only when mp4/hls stream extraction is enabled; skipped entirely for iframe-mode ingestion — iframe sources never request this route
    - Validate the referenced `video_sources` row exists and is `active`; return 404 otherwise
    - Fetch the upstream URL server-side with the Referer/User-Agent headers recorded for the source; stream the body through to the client without full buffering
    - Relay upstream status, `content-type`, and `content-length` unchanged; relay body bytes unchanged
    - _Requirements: 19.7, 19.8_

  - [ ] 18.8 Implement `app/api/studio/anime/[id]/sync/route.ts` and mappings routes
    - `POST /api/studio/anime/[id]/sync`: `requireAdmin()`, gate on the feature flag, run `VF_Source_Service` for the Anime, return mapping/source counts
    - `GET/DELETE /api/studio/anime/[id]/mappings`: list and delete stored `provider_mappings` rows, both admin-gated and audit-logged
    - Non-admin requests to either route return Forbidden with no Provider call, no DB write, and no `audit_logs` entry
    - _Requirements: 19.10, 19.11, 19.13_

  - [ ] 18.9 Extend YORU Studio UI — VF source management
    - Per-Anime "Sync sources" action on the anime edit page showing counts of mappings and ingested sources
    - Mapping panel: stored Provider_Mappings with provider, slugs, language categories, last sync, status; delete action behind `ConfirmModal`
    - Video source table: surface `language`, `provider`, `source_type`, `needs_proxy`; allow Admin override of priority, language, and active flags (existing `VideoSourceForm` extended)
    - _Requirements: 19.10, 13.1, 13.4_

  - [ ] 18.10 Extend YORU Player — iframe playback, fallback proxying, and language ordering
    - Render iframe sources (`source_type='iframe'`, `iframe_authorised=true`) in the existing sandboxed `<iframe>` branch (Requirement 5.8); the browser plays the embed directly from the video host
    - Pass `needsProxy` through `VideoSource`; when true (mp4/hls fallback sources only), load the stream (and hls.js playlists/segments) through `/api/stream/<source-id>` — iframe sources never request the proxy route
    - An embed that fails to load within 10 seconds triggers the next-source fallback via `useFallback`
    - Source fallback order remains ascending priority, which now encodes the VF-before-VOSTFR preference
    - _Requirements: 5.9, 19.5, 19.7_

  - [ ]* 18.11 Write property test for provider mapping persistence (Property 13)
    - **Property 13: Provider mapping persistence prevents re-scraping**
    - **Validates: Requirements 19.3**
    - Persist a mapping, run a second sync with a mocked Provider client; assert zero outbound Provider calls
    - Tag: `// Feature: yoru-anime-platform, Property 13: Provider mapping persistence prevents re-scraping`

  - [ ]* 18.12 Write property test for VF ingestion invariants (Property 14)
    - **Property 14: VF source ingestion preserves schema invariants**
    - **Validates: Requirements 19.4, 19.5, 19.6, 13.2**
    - Generate arbitrary episode/source batches; assert cap ≤ 4, no `(episode_id, url)` duplicates, language ∈ {`vf`, `vostfr`}, and preference-ordered priorities
    - Tag: `// Feature: yoru-anime-platform, Property 14: VF source ingestion preserves schema invariants`

  - [ ]* 18.13 Write property test for Source_Proxy passthrough (Property 15)
    - **Property 15: Source_Proxy passthrough preserves stream content**
    - **Validates: Requirements 19.7, 19.8**
    - With a mocked upstream, assert proxied responses preserve content-type, content-length, and body bytes exactly
    - Tag: `// Feature: yoru-anime-platform, Property 15: Source_Proxy passthrough preserves stream content`

  - [ ]* 18.14 Write unit tests for feature flag, embed ingestion, and graceful degradation
    - Flag disabled → sync route returns `feature_disabled` with no Provider call; no VF sources appear in playback
    - Embed ingestion → servers-endpoint embed URLs produce `video_sources` rows with `source_type='iframe'`, `iframe_authorised=true`, `needs_proxy=false`; mp4/hls fallback rows keep `needs_proxy=true` only when headers/CORS are required
    - Provider failure/timeout/empty VF → sync records `error`/`no_sources`, no rows ingested, playback falls back to existing sources with VOSTFR/unavailable state
    - _Requirements: 19.2, 19.9_


---

## Notes

- Tasks marked with `*` are optional and can be skipped for a faster MVP, but all 15 property tests are strongly recommended before shipping.
- Each task references specific requirements for full traceability.
- Property tests use **fast-check** (MIT licence) with a minimum of 100 iterations per property.
- All Studio routes must call `requireAdmin()` before touching any data.
- The `service_role` key must only appear in server-side code (`lib/supabase/server.ts`) and never in any file imported by Client Components.
- Cascade deletions (anime → seasons → episodes → video_sources) rely on the `ON DELETE CASCADE` constraints defined in the schema migration; no manual cascade code is needed in API routes.

---

## Task Dependency Graph

```json
{
  "waves": [
    { "id": 0, "tasks": ["1.1", "1.2"] },
    { "id": 1, "tasks": ["2.1", "3.1", "3.2", "3.3"] },
    { "id": 2, "tasks": ["2.2", "5.1"] },
    { "id": 3, "tasks": ["2.3", "5.2", "5.7", "5.8", "5.10", "5.14", "9.1"] },
    { "id": 4, "tasks": ["5.3", "5.4", "5.5", "5.6", "5.9", "5.11", "5.12", "5.13", "5.15", "9.7", "9.8", "10.1"] },
    { "id": 5, "tasks": ["6.1", "6.2", "6.3", "10.2", "10.3", "10.4"] },
    { "id": 6, "tasks": ["7.1", "7.3", "7.5", "10.5", "10.6", "9.2", "9.3", "9.4", "9.5", "9.6"] },
    { "id": 7, "tasks": ["7.2", "7.4", "10.7", "10.8", "12.1", "12.2", "12.3"] },
    { "id": 8, "tasks": ["10.9", "12.4", "13.1", "13.2"] },
    { "id": 9, "tasks": ["13.3", "13.4", "14.1", "15.1"] },
    { "id": 10, "tasks": ["13.5", "13.6", "14.2", "14.3", "14.4", "15.2", "15.3"] },
    { "id": 11, "tasks": ["15.4", "15.5", "16.1", "16.2"] },
    { "id": 12, "tasks": ["15.6"] },
    { "id": 13, "tasks": ["18.1", "18.2", "18.3", "18.4"] },
    { "id": 14, "tasks": ["18.5", "18.6", "18.7", "18.9"] },
    { "id": 15, "tasks": ["18.8", "18.10", "18.11", "18.12", "18.13", "18.14"] }
  ]
}
```
- VF/VOSTFR sources come from unofficial community providers (no public API/embed exists on Crunchyroll, ADN, or Netflix). The whole section 18 pipeline is gated behind `VF_SOURCES_ENABLED` (default `false`) and can be disabled without redeploying code paths outside the flag check.
- Provider lookups happen server-side during Admin-triggered sync runs only, never at watch time. Iframe playback goes browser → video host inside a sandboxed iframe; the Source_Proxy route (`/api/stream/[vid]`) serves only the optional mp4/hls extraction fallback.
