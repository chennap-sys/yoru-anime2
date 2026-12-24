# Implementation Plan: anime-favorites

## Overview

Implement the anime-favorites feature for the YORU platform in four incremental layers: (1) database migration, (2) the POST `/api/favorites` route, (3) the `FavoriteButton` client component wired into the anime detail page, and (4) the `FavoritesSection` on the library page backed by an extended `/api/library` response. Each layer is independently testable before the next one builds on it.

---

## Tasks

- [ ] 1. Add database migration for the `favorite` column
  - [ ] 1.1 Create `supabase/migrations/006_favorites_column.sql`
    - Write `ALTER TABLE watchlist ADD COLUMN IF NOT EXISTS favorite boolean NOT NULL DEFAULT false;`
    - Verify the migration leaves the row count and all non-`favorite` column values unchanged
    - _Requirements: 1.1, 1.2, 1.3_

  - [ ]* 1.2 Write property test for watchlist uniqueness constraint
    - **Property 1: Watchlist uniqueness constraint**
    - Generate random `(user_id, anime_id)` pairs; assert the second insert with the same pair raises a unique-constraint violation regardless of `favorite` or `status` values
    - **Validates: Requirement 1.3**
    - _File: `src/__tests__/favorites/property1-uniqueness.test.ts`_

- [ ] 2. Implement `POST /api/favorites` route
  - [ ] 2.1 Create `src/app/api/favorites/route.ts` with Zod validation and upsert logic
    - Define Zod schema: `anime_id` must be a positive integer; `favorite` must be a boolean
    - Return HTTP 401 when no session, HTTP 400 for each invalid field, HTTP 400 for malformed JSON
    - Upsert using `onConflict: 'user_id,anime_id'`: insert with `status: 'plan_to_watch'` for new rows; update `favorite` and `updated_at` only for existing rows
    - Return HTTP 200 with `{ anime_id, favorite, status }`
    - _Requirements: 3.4, 3.5, 6.1, 6.2, 6.3, 6.4, 6.5_

  - [ ]* 2.2 Write property test for new watchlist row default status
    - **Property 4: New watchlist row default status**
    - Generate arbitrary positive `anime_id` values absent from a mock empty watchlist; call the route handler; assert returned row has `status = 'plan_to_watch'`
    - **Validates: Requirement 3.4**
    - _File: `src/__tests__/favorites/property4-default-status.test.ts`_

  - [ ]* 2.3 Write property test for existing row status preservation
    - **Property 5: Existing row status preservation**
    - Generate arbitrary `anime_id` values and each element of `['watching','completed','plan_to_watch','on_hold','dropped']`; call the route handler on a pre-seeded row; assert `status` in the response equals the pre-seeded value
    - **Validates: Requirement 3.5**
    - _File: `src/__tests__/favorites/property5-status-preservation.test.ts`_

  - [ ]* 2.4 Write property test for API rejection of invalid `anime_id`
    - **Property 8: API rejects invalid `anime_id`**
    - Generate values from `fc.oneof(fc.constant(0), fc.integer({max: -1}), fc.float(), fc.string(), fc.constant(null), fc.constant(undefined))`; POST to route handler; assert HTTP 400 response with `anime_id` identified in the error message
    - **Validates: Requirement 6.3**
    - _File: `src/__tests__/favorites/property8-invalid-anime-id.test.ts`_

  - [ ]* 2.5 Write property test for API rejection of invalid `favorite` value
    - **Property 9: API rejects invalid `favorite` value**
    - Generate non-boolean values from `fc.oneof(fc.integer(), fc.float(), fc.string(), fc.constant(null), fc.constant(undefined))`; POST to route handler; assert HTTP 400 response with `favorite` identified in the error message
    - **Validates: Requirement 6.4**
    - _File: `src/__tests__/favorites/property9-invalid-favorite.test.ts`_

  - [ ]* 2.6 Write unit tests for `POST /api/favorites` fixed scenarios
    - Test: returns 401 with no session
    - Test: returns 400 for malformed JSON body
    - _File: `src/__tests__/favorites/favorites-route.unit.test.ts`_

- [ ] 3. Checkpoint — Ensure all tests pass
  - Ensure all tests pass, ask the user if questions arise.

- [ ] 4. Implement `FavoriteButton` client component
  - [ ] 4.1 Create `src/components/favorites/FavoriteButton.tsx`
    - Implement the state machine: LOADING → IDLE → PENDING → IDLE (success or rollback)
    - Render `♡` / `♥` icon, correct `aria-label` ("Ajouter aux favoris" / "Retirer des favoris"), spinner with `aria-busy="true"` during PENDING, disabled state during PENDING and LOADING
    - On click when unauthenticated: redirect to `/login?redirect=<current-pathname>`; show inline error if `window.location` is unavailable
    - On API error: revert `isFavorited` to pre-click value, display error message for 3 seconds
    - Accept props: `animeId: number`, `initialFavorited: boolean | null`, `isAuthenticated: boolean`
    - _Requirements: 2.1–2.5, 3.1–3.3, 4.1–4.2, 7.1–7.6_

  - [ ]* 4.2 Write property test for optimistic toggle correctness
    - **Property 2: Optimistic toggle correctness**
    - Generate arbitrary `anime_id` integers and `isFavorited` booleans; mock `fetch`; simulate click; assert immediate UI state flip and correct POST body `{ anime_id, favorite: !isFavorited }`
    - **Validates: Requirements 3.1, 3.2**
    - _File: `src/__tests__/favorites/property2-optimistic-toggle.test.ts`_

  - [ ]* 4.3 Write property test for error rollback
    - **Property 3: Error rollback**
    - Generate arbitrary initial `isFavorited` boolean; mock `fetch` to reject; simulate click; assert `isFavorited` reverts to pre-click value after the promise settles
    - **Validates: Requirements 3.3, 7.5**
    - _File: `src/__tests__/favorites/property3-error-rollback.test.ts`_

  - [ ]* 4.4 Write property test for correct icon and aria-label
    - **Property 10: FavoriteButton renders correct icon and aria-label**
    - Generate `fc.boolean()`; render `FavoriteButton` with that value; assert `♥` + `aria-label="Retirer des favoris"` for `true`, `♡` + `aria-label="Ajouter aux favoris"` for `false`
    - **Validates: Requirements 7.1, 7.6**
    - _File: `src/__tests__/favorites/property10-icon-aria.test.ts`_

  - [ ]* 4.5 Write unit tests for FavoriteButton fixed scenarios
    - Test: renders outline state when `isFavorited=false`
    - Test: renders filled state when `isFavorited=true`
    - Test: renders disabled when `initialFavorited === null` (loading)
    - Test: renders spinner and `aria-busy="true"` when `isPending=true`
    - Test: redirects unauthenticated click to `/login?redirect=...`
    - Test: renders as a `<button>` element
    - _File: `src/__tests__/favorites/FavoriteButton.unit.test.tsx`_

- [ ] 5. Wire `FavoriteButton` into the anime detail page
  - [ ] 5.1 Modify `src/app/(public)/anime/[id]/page.tsx` to read initial favorite state and render `FavoriteButton`
    - After the existing Supabase query for `dbAnime`, add a query to read `favorite` from the user's watchlist row for this `animeId` (unauthenticated users → `initialFavorited = false`, read error → `initialFavorited = false`)
    - Import and render `<FavoriteButton animeId={animeId} initialFavorited={...} isAuthenticated={...} />` near the title/badges section
    - _Requirements: 2.1–2.5, 3.1–3.3_

- [ ] 6. Checkpoint — Ensure all tests pass
  - Ensure all tests pass, ask the user if questions arise.

- [ ] 7. Extend `/api/library` and implement `FavoritesSection`
  - [ ] 7.1 Modify `src/app/api/library/route.ts` GET handler to include `favorite` in the response
    - Change the Supabase `.select('*')` to explicitly select including `favorite`, or confirm `*` already returns it after migration
    - Ensure every item in `response.items` contains a `favorite: boolean` field
    - Update the `LibraryItem` interface (or inline type) in `library/page.tsx` to include `favorite: boolean`
    - _Requirements: 5.4, 6.6_

  - [ ]* 7.2 Write property test for library API including `favorite` on every item
    - **Property 7: Library API includes `favorite` on every item**
    - Generate arrays of watchlist rows with mixed `favorite` values; call the GET handler on a mocked DB; assert every item in `response.items` has `typeof item.favorite === 'boolean'`
    - **Validates: Requirements 5.4, 6.6**
    - _File: `src/__tests__/favorites/property7-library-favorite-field.test.ts`_

  - [ ] 7.3 Create `src/components/library/FavoritesSection.tsx`
    - Accept `items: LibraryItem[]` and render only those where `favorite === true`
    - Display poster image, title, and link to `/anime/[anime_id]` for each item
    - Render an empty-state message ("Aucun favori pour le moment") when the filtered list is empty
    - _Requirements: 5.1, 5.2, 5.3_

  - [ ]* 7.4 Write property test for FavoritesSection rendering required fields
    - **Property 6: Favorites section renders required fields**
    - Generate arrays of library items with `favorite=true`, arbitrary `anime_id`, `title`, and `poster_url`; render `FavoritesSection`; assert each item has a poster `<img>`, a title text node, and an `<a href="/anime/[anime_id]">`
    - **Validates: Requirements 5.1, 5.4**
    - _File: `src/__tests__/favorites/property6-favorites-section.test.ts`_

  - [ ]* 7.5 Write unit tests for FavoritesSection fixed scenarios
    - Test: renders empty-state message when given an empty list
    - _File: `src/__tests__/favorites/FavoritesSection.unit.test.tsx`_

  - [ ] 7.6 Modify `src/app/(user)/library/page.tsx` to render `FavoritesSection`
    - Update `LibraryItem` interface to include `favorite: boolean`
    - Import and render `<FavoritesSection items={items} />` above or below the existing `<LibraryList />`
    - Add the section heading "Favoris"
    - _Requirements: 5.1, 5.2, 5.3_

- [ ] 8. Final checkpoint — Ensure all tests pass
  - Ensure all tests pass, ask the user if questions arise.

---

## Notes

- Tasks marked with `*` are optional and can be skipped for a faster MVP.
- Each task references specific requirements for traceability.
- Property tests use `fast-check` (already in `package.json`) with Vitest as the runner (`npm test` or `vitest run`).
- The design uses TypeScript throughout; all new files must be `.ts` or `.tsx`.
- The `FavoriteButton` is a `'use client'` component; its parent server component (`anime/[id]/page.tsx`) reads the initial state from Supabase during ISR.
- Migration 006 uses `ADD COLUMN IF NOT EXISTS` and is safe to run on a live database without a data migration step.
- The library page already fetches from `/api/library` — only the response shape and the UI need to be extended.

---

## Task Dependency Graph

```json
{
  "waves": [
    { "id": 0, "tasks": ["1.1"] },
    { "id": 1, "tasks": ["1.2", "2.1"] },
    { "id": 2, "tasks": ["2.2", "2.3", "2.4", "2.5", "2.6", "4.1"] },
    { "id": 3, "tasks": ["4.2", "4.3", "4.4", "4.5", "5.1"] },
    { "id": 4, "tasks": ["7.1"] },
    { "id": 5, "tasks": ["7.2", "7.3"] },
    { "id": 6, "tasks": ["7.4", "7.5", "7.6"] }
  ]
}
```
