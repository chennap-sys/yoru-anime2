# Requirements Document

## Introduction

The anime-favorites feature lets authenticated YORU users mark any anime title as a personal favorite directly from the anime detail page (`/anime/[id]`). The favorite state is stored by adding a `favorite` boolean column to the existing `watchlist` table, reusing the existing RLS policy. Favorites are surfaced as a dedicated tab or section on the library page (`/library`). Unauthenticated users see the heart button but are redirected to login when they click it. All UI state changes apply optimistically before the server confirms the write.

## Glossary

- **FavoriteButton**: The heart-icon toggle rendered on the anime detail page.
- **FavoriteService**: The server-side Next.js API route layer that reads and writes the `favorite` column.
- **Library**: The `/library` page showing the authenticated user's watchlist and favorites.
- **Watchlist**: The existing `watchlist` table in Supabase, extended with a `favorite` boolean column.
- **OptimisticState**: The UI state applied immediately on user interaction, before the server response arrives.
- **AnimeId**: The Tenrai/MAL integer identifier for an anime title.

---

## Requirements

### Requirement 1: Database schema extension

**User Story:** As a developer, I want to store the favorite flag in the existing watchlist table, so that favorites share the same RLS policy and avoid a redundant table.

#### Acceptance Criteria

1. THE Watchlist SHALL have a `favorite` column of type `boolean` with a `NOT NULL DEFAULT false` constraint, applied via an `ALTER TABLE` migration that sets `DEFAULT false` for existing rows on insert.
2. WHEN the migration runs on a database that already contains watchlist rows, THE migration SHALL leave the total row count in `watchlist` unchanged and SHALL leave all column values other than `favorite` unchanged for every pre-existing row.
3. THE Watchlist SHALL enforce that at most one row exists per `(user_id, anime_id)` pair, preserving the existing `UNIQUE(user_id, anime_id)` constraint after the migration.

---

### Requirement 2: Reading favorite state on the detail page

**User Story:** As a user, I want to know at a glance whether I have already favorited an anime, so that I do not click the button unnecessarily.

#### Acceptance Criteria

1. WHEN an authenticated user opens the anime detail page for a given AnimeId AND the FavoriteService read call completes successfully, THE FavoriteButton SHALL display in the filled (favorited) state if a watchlist row exists with `favorite = true` for that user and AnimeId.
2. WHEN an authenticated user opens the anime detail page for a given AnimeId AND the FavoriteService read call completes successfully, THE FavoriteButton SHALL display in the outline (not favorited) state if no watchlist row exists, or the row has `favorite = false`.
3. WHEN an unauthenticated user opens the anime detail page, THE FavoriteButton SHALL display in the outline state regardless of any database state.
4. WHILE the FavoriteService read call is in-flight on page load, THE FavoriteButton SHALL display in a neutral loading state (e.g., disabled outline) until the call completes or fails.
5. IF the FavoriteService read call fails, THEN THE FavoriteButton SHALL display in the outline (not favorited) state as the safe fallback, and SHALL remain interactive so the user can still attempt to favorite.

---

### Requirement 3: Toggling the favorite from the detail page

**User Story:** As an authenticated user, I want to add or remove an anime from my favorites with a single click, so that I can maintain my list without navigating away.

#### Acceptance Criteria

1. WHEN an authenticated user clicks the FavoriteButton on an anime that is not yet favorited, THE FavoriteButton SHALL transition to the filled state before the FavoriteService response is received, then THE FavoriteService SHALL upsert a watchlist row setting `favorite = true` for that user and AnimeId.
2. WHEN an authenticated user clicks the FavoriteButton on an anime that is already favorited, THE FavoriteButton SHALL transition to the outline state before the FavoriteService response is received, then THE FavoriteService SHALL update the watchlist row setting `favorite = false` for that user and AnimeId.
3. IF the FavoriteService returns an error response or a network error occurs, THEN THE FavoriteButton SHALL revert to the state it held before the click and THE FavoriteButton SHALL display an error message visible to the user for at least 3 seconds.
4. IF the FavoriteService upserts a new watchlist row (no existing row for that user and AnimeId), THEN THE FavoriteService SHALL set `status = 'plan_to_watch'` to satisfy the NOT NULL constraint on `status`.
5. IF the FavoriteService updates an existing watchlist row, THEN THE FavoriteService SHALL preserve the existing `status` value unchanged.

---

### Requirement 4: Unauthenticated user interaction

**User Story:** As an unauthenticated visitor, I want to be prompted to log in when I click the favorite button, so that I understand the feature requires an account.

#### Acceptance Criteria

1. WHEN an unauthenticated user clicks the FavoriteButton, THE FavoriteButton SHALL redirect the user to `/login?redirect=<current-page-URL>` without modifying any database state, where `<current-page-URL>` is the full pathname (e.g., `/anime/5114`) of the page at the time of the click.
2. IF the current page URL cannot be determined at click time, THEN THE FavoriteButton SHALL display an inline error message and SHALL NOT perform any navigation.

---

### Requirement 5: Favorites section on the library page

**User Story:** As an authenticated user, I want to browse all my favorited anime in my library, so that I can quickly access titles I care most about.

#### Acceptance Criteria

1. WHEN an authenticated user visits `/library`, THE Library SHALL display a "Favoris" section that lists all anime the user has marked as favorite, each item presenting at minimum a poster image, title, and link to the anime detail page.
2. WHEN the authenticated user has no favorited anime, THE Library SHALL display an empty-state message in the "Favoris" section instead of a blank area.
3. WHEN an authenticated user removes a favorite from the anime detail page and then navigates to `/library`, THE Library SHALL no longer display that anime in the "Favoris" section.
4. THE Library SHALL retrieve its favorites data from the `/api/library` route, and each favorited item returned by that route SHALL expose the same attributes (title, poster, AnimeId, etc.) as other library items.

---

### Requirement 6: API route for favorites

**User Story:** As a developer, I want a dedicated API endpoint for toggling favorites, so that the client can perform optimistic updates with a clean server contract.

#### Acceptance Criteria

1. WHEN a POST request is made to `/api/favorites` with a valid session and a JSON body containing a positive-integer `anime_id` and a boolean `favorite`, THE FavoriteService SHALL upsert the watchlist row for that user and AnimeId and SHALL return HTTP 200 with the updated row including at minimum `anime_id`, `favorite`, and `status` fields.
2. WHEN a request reaches `POST /api/favorites` without a valid Supabase session, THE FavoriteService SHALL return HTTP 401.
3. WHEN a request reaches `POST /api/favorites` with an `anime_id` that is not a positive integer, THE FavoriteService SHALL return HTTP 400 with an error message that identifies `anime_id` as the invalid field and states it must be a positive integer.
4. WHEN a request reaches `POST /api/favorites` with a `favorite` field that is missing or not a boolean, THE FavoriteService SHALL return HTTP 400 with an error message that identifies `favorite` as the invalid field.
5. WHEN a request reaches `POST /api/favorites` with a body that is not valid JSON, THE FavoriteService SHALL return HTTP 400 with an error message indicating the body is malformed.
6. THE `/api/library` route SHALL include a boolean `favorite` field in each item it returns so the library page can render favorite state without a second fetch.

---

### Requirement 7: Accessibility and visual design

**User Story:** As a user, I want the favorite button to be clearly understandable and operable with a keyboard or screen reader, so that the feature is accessible.

#### Acceptance Criteria

1. THE FavoriteButton SHALL have an `aria-label` that reflects its current state: "Ajouter aux favoris" when not favorited, and "Retirer des favoris" when favorited.
2. THE FavoriteButton SHALL be reachable via keyboard Tab navigation and SHALL activate the toggle when the user presses Enter or Space while the button is focused.
3. WHILE a favorite toggle request is in-flight, THE FavoriteButton SHALL be disabled (not interactive) and SHALL display a visible spinner within the button bounds.
4. WHILE a favorite toggle request is in-flight, THE FavoriteButton SHALL set `aria-busy="true"` so screen readers announce the loading state.
5. IF the toggle request fails, THEN THE FavoriteButton SHALL return to the interactive state and SHALL revert the heart icon to the pre-toggle state.
6. THE FavoriteButton SHALL render a filled heart icon (`♥`) for the favorited state and an outline heart icon (`♡`) for the non-favorited state.
