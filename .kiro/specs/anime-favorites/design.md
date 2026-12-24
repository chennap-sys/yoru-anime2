# Design Document — anime-favorites

## Overview

The anime-favorites feature adds a heart-icon toggle button to every anime detail page, letting authenticated users mark titles as personal favorites. The favorite flag is stored as a new `favorite boolean NOT NULL DEFAULT false` column on the existing `watchlist` table, reusing its RLS policy. Favorites are surfaced in a dedicated "Favoris" section on the `/library` page. All UI state changes are optimistic — the button reflects the new state immediately while the server write is in-flight, with automatic rollback on failure.

**Key design decisions:**

| Decision | Choice | Rationale |
|---|---|---|
| Storage | Extend `watchlist` table | Avoids a redundant table; reuses existing UNIQUE constraint and RLS |
| API | New `POST /api/favorites` route | Clean, focused contract for the toggle operation |
| Client state | Local `useState` with optimistic update | No global state library needed; scope is a single button |
| Library data | `/api/library` extended with `favorite` field | Single fetch; no secondary round-trip |

---

## Architecture

The feature spans three layers: a Supabase migration, a Next.js API route, and React client components.

```mermaid
flowchart TD
    A[Anime Detail Page\n/anime/[id]] -->|renders| B[FavoriteButton\n'use client']
    B -->|POST /api/favorites| C[favorites API route\napp/api/favorites/route.ts]
    C -->|upsert watchlist| D[(Supabase\nwatchlist table)]

    E[Library Page\n/library] -->|GET /api/library| F[library API route\napp/api/library/route.ts]
    F -->|select watchlist\nwhere favorite=true| D

    B -->|on click\nunauthenticated| G[Redirect to\n/login?redirect=...]
```

**Data flow — toggle:**

1. User clicks FavoriteButton (authenticated).
2. Component flips `isFavorited` optimistically and sets `isPending = true`.
3. `POST /api/favorites` is called with `{ anime_id, favorite: !previous }`.
4. API route authenticates via `createServerClient()`, validates body with Zod, upserts `watchlist`.
5. On success: `isPending = false`, state stays flipped.
6. On error: rolls back `isFavorited` to previous value, shows error toast for 3 s.

**Data flow — library:**

1. `LibraryPage` calls `GET /api/library`.
2. The existing library route is extended to include `favorite` in the `select` and return it in each item.
3. `FavoritesSection` filters `items.filter(i => i.favorite)` client-side — no second fetch.

---

## Components and Interfaces

### New files

| Path | Type | Description |
|---|---|---|
| `src/components/favorites/FavoriteButton.tsx` | Client Component | Heart toggle on the anime detail page |
| `src/components/library/FavoritesSection.tsx` | Client Component | "Favoris" grid section in the library |
| `src/app/api/favorites/route.ts` | API Route | POST handler for toggling favorites |
| `supabase/migrations/006_favorites_column.sql` | SQL migration | Adds `favorite` column to `watchlist` |

### Modified files

| Path | Change |
|---|---|
| `src/app/(public)/anime/[id]/page.tsx` | Import and render `FavoriteButton` |
| `src/app/(user)/library/page.tsx` | Render `FavoritesSection` from library data |
| `src/app/api/library/route.ts` | Include `favorite` in SELECT and response items |

---

### FavoriteButton props

```typescript
interface FavoriteButtonProps {
  animeId: number          // Tenrai/MAL ID
  initialFavorited: boolean | null  // null = still loading; false = safe default
  isAuthenticated: boolean
}
```

The component is `'use client'`. The parent server component reads the initial state from Supabase during ISR and passes it as `initialFavorited`.

**State machine:**

```
LOADING (initialFavorited === null)
  → READ_COMPLETE: isFavorited = initialFavorited value
  → READ_ERROR:    isFavorited = false (safe fallback)

IDLE (isFavorited: boolean, isPending: false)
  → CLICK (authenticated):  PENDING (optimistic flip)
  → CLICK (unauthenticated): redirect to /login?redirect=<path>

PENDING (isPending: true, button disabled, aria-busy="true")
  → SUCCESS: IDLE (flipped state kept)
  → ERROR:   IDLE (state reverted, error shown for 3 s)
```

### FavoriteButton rendered states

| Condition | Icon | `aria-label` | Interactive |
|---|---|---|---|
| `initialFavorited === null` (loading) | ♡ disabled | "Chargement…" | No |
| `isFavorited === false` | ♡ | "Ajouter aux favoris" | Yes |
| `isFavorited === true` | ♥ | "Retirer des favoris" | Yes |
| `isPending === true` | spinner | current label + " (en cours)" | No (`disabled`, `aria-busy="true"`) |

### POST /api/favorites contract

**Request body** (JSON):
```typescript
{ anime_id: number   // positive integer
  favorite: boolean  // new desired state
}
```

**Success response** (HTTP 200):
```typescript
{ anime_id: number
  favorite: boolean
  status: string    // watchlist status ('plan_to_watch' | existing value)
}
```

**Error responses:**

| Condition | HTTP | Body |
|---|---|---|
| No session | 401 | `{ error: 'Unauthorized' }` |
| `anime_id` missing / not positive integer | 400 | `{ error: '...' , field: 'anime_id' }` |
| `favorite` missing / not boolean | 400 | `{ error: '...', field: 'favorite' }` |
| Malformed JSON | 400 | `{ error: 'Malformed request body' }` |
| Supabase error | 500 | `{ error: message }` |

### GET /api/library — extended item shape

Each item in the `items` array gains a `favorite` field:

```typescript
interface LibraryItem {
  id: number
  anime_id: number
  status: string
  updated_at: string
  favorite: boolean   // ← new
}
```

---

## Data Models

### Migration 006 — add `favorite` column

```sql
-- supabase/migrations/006_favorites_column.sql
ALTER TABLE watchlist
  ADD COLUMN IF NOT EXISTS favorite boolean NOT NULL DEFAULT false;
```

`ADD COLUMN IF NOT EXISTS` with `NOT NULL DEFAULT false` fills all existing rows with `false` without touching any other column or the row count. No data migration step is required.

No new index is needed: the favorites query (`WHERE user_id = $1 AND favorite = true`) is bounded by `idx_watchlist_user_id` (already in place) and the selectivity of `favorite = true` is high enough that a full user-scoped scan is cheap.

### Watchlist table — updated shape

```
watchlist
  id            serial        PK
  user_id       uuid          FK → profiles(id)
  anime_id      integer       Tenrai/MAL ID
  status        text          NOT NULL  ('watching' | 'completed' | 'plan_to_watch' | 'on_hold' | 'dropped')
  favorite      boolean       NOT NULL DEFAULT false   ← new
  completed_at  timestamptz
  created_at    timestamptz   NOT NULL DEFAULT now()
  updated_at    timestamptz   NOT NULL DEFAULT now()
  UNIQUE(user_id, anime_id)
```

### Upsert logic in `POST /api/favorites`

```
1. Validate body (Zod)
2. SELECT existing row for (user_id, anime_id)
3. If no row:
     INSERT { user_id, anime_id, status: 'plan_to_watch', favorite, updated_at }
4. If row exists:
     UPDATE SET favorite = $favorite, updated_at = now()
     (status, completed_at left unchanged)
5. Return updated row: { anime_id, favorite, status }
```

The Supabase client's `.upsert()` with `onConflict: 'user_id,anime_id'` and `ignoreDuplicates: false` handles both branches atomically.

---

## Correctness Properties

*A property is a characteristic or behavior that should hold true across all valid executions of a system — essentially, a formal statement about what the system should do. Properties serve as the bridge between human-readable specifications and machine-verifiable correctness guarantees.*

This feature uses [fast-check](https://github.com/dubzzz/fast-check) (already in `package.json`) for property-based testing, with [Vitest](https://vitest.dev/) as the test runner (already configured). Each property test runs a minimum of 100 iterations.

---

### Property 1: Watchlist uniqueness constraint

*For any* `(user_id, anime_id)` pair, attempting to insert two watchlist rows with that same pair must result in a unique-constraint violation on the second insert, regardless of the `favorite` or `status` values.

**Validates: Requirements 1.3**

---

### Property 2: Optimistic toggle correctness

*For any* initial `isFavorited` boolean and any `anime_id`, clicking the FavoriteButton must (a) immediately reflect the toggled state in the UI before the API response arrives, and (b) call `POST /api/favorites` with `{ anime_id, favorite: !isFavorited }`.

**Validates: Requirements 3.1, 3.2**

---

### Property 3: Error rollback

*For any* initial `isFavorited` state, if `POST /api/favorites` returns an error (network failure or non-2xx response), the FavoriteButton must revert `isFavorited` to its pre-click value.

**Validates: Requirements 3.3, 7.5**

---

### Property 4: New watchlist row default status

*For any* `anime_id` not yet present in the user's watchlist, calling `POST /api/favorites` with `favorite: true` must create a row with `status = 'plan_to_watch'`.

**Validates: Requirements 3.4**

---

### Property 5: Existing row status preservation

*For any* existing watchlist row with any valid `status` value, calling `POST /api/favorites` to toggle `favorite` must leave the `status` field unchanged.

**Validates: Requirements 3.5**

---

### Property 6: Favorites section renders required fields

*For any* non-empty list of library items with `favorite = true`, the rendered FavoritesSection must display, for each item, a poster image element, a title text node, and an anchor with `href="/anime/[anime_id]"`.

**Validates: Requirements 5.1, 5.4**

---

### Property 7: Library API includes `favorite` on every item

*For any* set of watchlist rows (favorited and non-favorited), `GET /api/library` must return each row as an object containing a `favorite` field of type `boolean`.

**Validates: Requirements 5.4, 6.6**

---

### Property 8: API rejects invalid `anime_id`

*For any* value of `anime_id` that is not a positive integer (zero, negative, non-integer number, string, null, absent), `POST /api/favorites` must return HTTP 400 with an error message that identifies `anime_id` as the offending field.

**Validates: Requirements 6.3**

---

### Property 9: API rejects invalid `favorite` value

*For any* value of `favorite` that is not a boolean (number, string, null, absent), `POST /api/favorites` must return HTTP 400 with an error message that identifies `favorite` as the offending field.

**Validates: Requirements 6.4**

---

### Property 10: FavoriteButton renders correct icon and aria-label

*For any* `isFavorited` boolean, the FavoriteButton must render `♥` with `aria-label="Retirer des favoris"` when `true`, and `♡` with `aria-label="Ajouter aux favoris"` when `false`.

**Validates: Requirements 7.1, 7.6**

---

## Error Handling

| Scenario | Handling |
|---|---|
| Read call fails on page load | `initialFavorited` passed as `false`; button remains interactive |
| Toggle POST returns non-2xx | Optimistic state reverted; inline error displayed for 3 s; button re-enabled |
| Toggle POST — network timeout | Same as above (fetch rejects with network error) |
| Unauthenticated click | Redirect to `/login?redirect=<current-path>` with no DB write |
| `window.location` unavailable | Show inline error; no navigation |
| Supabase upsert constraint violation (race) | 500 response; client reverts and shows error |
| Malformed JSON in POST body | 400 with `"Malformed request body"` message |
| `anime_id` ≤ 0 or non-integer | 400 with field identified as `anime_id` |
| `favorite` missing or non-boolean | 400 with field identified as `favorite` |

---

## Testing Strategy

### Unit / component tests (example-based)

Covers the specific scenarios that are deterministic and do not benefit from input randomization:

- FavoriteButton renders outline state when `isFavorited=false`
- FavoriteButton renders filled state when `isFavorited=true`
- FavoriteButton renders disabled when `initialFavorited === null` (loading)
- FavoriteButton renders spinner and `aria-busy="true"` when `isPending=true`
- FavoriteButton redirects unauthenticated click to `/login?redirect=...`
- `POST /api/favorites` returns 401 with no session
- `POST /api/favorites` returns 400 for malformed JSON body
- FavoritesSection renders empty-state message when given an empty list
- FavoriteButton renders as a `<button>` element (keyboard accessibility smoke test)

### Property-based tests (fast-check + Vitest)

One test per property above, each configured with ≥ 100 iterations. Each test is tagged with a comment in this format:

```
// Feature: anime-favorites, Property N: <property title>
```

**Property 1** — Generate random UUID pairs and integer anime_ids; assert second insert throws a unique violation.

**Property 2** — Generate arbitrary `anime_id` integers and `isFavorited` booleans; mock `fetch`; simulate click; assert immediate UI state flip and correct POST body.

**Property 3** — Generate arbitrary initial `isFavorited`; mock `fetch` to reject; simulate click; assert state reverted after settled.

**Property 4** — Generate arbitrary positive `anime_id` values not in a mock empty watchlist; call route handler; assert returned row has `status = 'plan_to_watch'`.

**Property 5** — Generate arbitrary `anime_id` values and any element of `['watching','completed','plan_to_watch','on_hold','dropped']`; call route handler on a pre-seeded row; assert status unchanged in response.

**Property 6** — Generate arrays of library items with `favorite=true`, arbitrary `anime_id`, `title`, and `poster_url`; render FavoritesSection; assert all three required elements present for each item.

**Property 7** — Generate arrays of watchlist rows with mixed `favorite` values; call GET handler on mocked DB; assert every item in `response.items` has `typeof item.favorite === 'boolean'`.

**Property 8** — Generate values from: `fc.oneof(fc.constant(0), fc.integer({max: -1}), fc.float(), fc.string(), fc.constant(null), fc.constant(undefined))`; POST to route handler; assert 400 with `anime_id` mentioned.

**Property 9** — Generate non-boolean values from: `fc.oneof(fc.integer(), fc.float(), fc.string(), fc.constant(null), fc.constant(undefined))`; POST to route handler; assert 400 with `favorite` mentioned.

**Property 10** — Generate `fc.boolean()`; render FavoriteButton; assert icon and `aria-label` match expected values for each generated input.

### Integration tests

- `POST /api/favorites` → Supabase upserts correctly with a real test database (run in CI against a local Supabase instance)
- `GET /api/library` returns `favorite` field for all rows
- Migration 006 leaves row count and all non-`favorite` column values unchanged on a pre-populated test database
