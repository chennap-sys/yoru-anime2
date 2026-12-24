# Requirements Document

## Introduction

YORU est une plateforme web complète de découverte et de streaming d'animes, inspirée d'Anime-Sama. Elle repose sur une stack Next.js / TypeScript / Tailwind CSS / Framer Motion côté frontend, et Supabase / PostgreSQL côté backend. L'API de catalogue principale est Tenrai (`https://api.tenrai.org/v1`). La plateforme propose un catalogue filtrable, des fiches détaillées, un lecteur vidéo avancé (YORU Player), un système de comptes utilisateurs avec bibliothèque personnelle, et une interface d'administration complète (YORU Studio). L'ensemble respecte les droits des licences logicielles, API, images et diffusion.

---

## Glossary

- **Platform** : L'application web YORU dans son ensemble.
- **Catalog_Service** : Le module responsable de la récupération, du cache et de l'affichage des animes depuis l'API Tenrai.
- **API_Client** : Le service centralisé gérant les appels HTTP vers l'API Tenrai, incluant gestion d'erreurs, cache et rate limiting.
- **Anime** : Une œuvre animée japonaise référencée dans le catalogue (série, film, OVA, ONA, spécial).
- **Season** : Une saison rattachée à un Anime, composée d'une liste ordonnée d'épisodes.
- **Episode** : Un épisode appartenant à une Season, associé à une ou plusieurs sources vidéo.
- **Video_Source** : Une source de lecture pour un épisode (MP4, HLS, iframe externe).
- **YORU_Player** : Le lecteur vidéo intégré de la plateforme, supportant MP4 et HLS natifs, et les iframes externes autorisées.
- **User** : Une personne inscrite sur la plateforme avec un compte authentifié.
- **Guest** : Un visiteur non authentifié qui peut parcourir le catalogue mais ne peut pas sauvegarder de progression ni gérer de liste.
- **Library** : La collection personnelle d'un User regroupant favoris, liste à regarder, animes en cours, terminés et historique.
- **Watch_History** : La liste des épisodes vus par un User avec leur timestamp de progression.
- **YORU_Studio** : L'interface d'administration réservée aux utilisateurs ayant le rôle `admin`.
- **Admin** : Un User ayant le rôle `admin`, autorisé à gérer le contenu via YORU Studio.
- **Auth_Service** : Le module d'authentification s'appuyant sur Supabase Auth.
- **RLS** : Row Level Security — politiques de sécurité Supabase appliquées au niveau des tables PostgreSQL.
- **HLS** : HTTP Live Streaming — protocole de streaming adaptatif supporté via hls.js.
- **Search_Service** : Le module de recherche instantanée avec suggestions automatiques.
- **Filter_Service** : Le module de filtrage et tri du catalogue (genres, année, statut, popularité, note).
- **Pagination_Service** : Le module gérant la navigation paginée des listes d'animes et d'épisodes.
- **Relation** : Un lien typé entre deux Animes (suite, préquelle, film dérivé, alternative).
- **Audit_Log** : Un enregistrement horodaté d'une action administrative sensible.
- **VF** : Version Française — une piste audio doublée en français, ou une Video_Source proposant ce doublage.
- **VOSTFR** : Version Originale Sous-Titrée en FRançais — audio japonais original avec sous-titres français, ou une Video_Source proposant cette version.
- **Provider** : Un service externe auto-hébergé, distinct de Tenrai, qui résout des sources de streaming VF/VOSTFR pour les Animes du catalogue (Zero Mapper ou AnimeSamaApi).
- **Zero_Mapper** : Un Provider auto-hébergé (Express/TypeScript) exposant une API unifiée de mapping anime acceptant les identifiants AniList/MAL/TMDB, incluant un connecteur AnimeSama avec support VOSTFR/VF (saisons, serveurs et URLs de streams par épisode et par langue).
- **AnimeSama** : Le catalogue communautaire interrogé via les endpoints AnimeSama de Zero_Mapper (`/animesama/map/:id`, `/animesama/servers/:id/:episode`, `/animesama/hls/:id/:episode`) et via AnimeSamaApi en secours.
- **AnimeSamaApi** : Un Provider alternatif auto-hébergé (Flask) exposant la recherche, les listes d'épisodes multi-saisons/films/OAV et la résolution directe d'URLs Mp4/M3U8 pour les hébergeurs Sibnet, Vidmoly, SmoothPre et SendVid, avec versions natives VOSTFR/VF.
- **VF_Source_Service** : Le module responsable de la résolution, de la mise en cache et de l'ingestion des sources VF/VOSTFR fournies par un Provider.
- **Source_Proxy** : La route Next.js côté serveur, optionnelle et réservée au chemin de repli des sources mp4/hls directes, qui relaie ces flux vers le navigateur en ajoutant les en-têtes amont requis (Referer, User-Agent) et en contournant les restrictions CORS ; les sources iframe ne transitent jamais par cette route.
- **Provider_Mapping** : Un enregistrement persistant liant un Anime et une Season aux slugs du Provider (slug d'œuvre, slug de saison) et aux catégories de langue disponibles.

---

## Requirements

### Requirement 1: Catalogue et récupération des animes

**User Story:** As a Guest or User, I want to browse a paginated and filterable anime catalogue, so that I can discover animes matching my interests.

#### Acceptance Criteria

1. THE Catalog_Service SHALL fetch anime data exclusively from the Tenrai API endpoint `https://api.tenrai.org/v1`.
2. WHEN the Catalog_Service receives a valid response from the Tenrai API, THE Catalog_Service SHALL cache the response in memory for a minimum of 5 minutes to prevent redundant requests.
3. WHEN the Tenrai API returns an HTTP error (4xx or 5xx), THE Catalog_Service SHALL return a structured error object containing the HTTP status code and a human-readable message, without exposing raw stack traces to the client.
4. WHEN two or more identical API requests are initiated within the cache validity window, THE API_Client SHALL deduplicate the requests and return the cached response to all callers.
5. THE API_Client SHALL enforce a rate limit of no more than 60 outbound requests per minute to the Tenrai API.
6. THE Pagination_Service SHALL divide catalogue results into pages of 24 animes per page by default.
7. WHEN a User or Guest navigates to a catalogue page, THE Platform SHALL display the correct page of results without reloading previously viewed pages unnecessarily.

---

### Requirement 2: Recherche et filtrage

**User Story:** As a Guest or User, I want to search for animes by title and filter by genre, year, and status, so that I can quickly find specific content.

#### Acceptance Criteria

1. WHEN a User or Guest types at least 2 characters in the search field, THE Search_Service SHALL return matching anime suggestions within 300 ms.
2. THE Search_Service SHALL match search queries against French, English, and Japanese titles stored in the Tenrai API data.
3. WHEN no results match a search query, THE Platform SHALL display a "no results found" message and suggest broadening the search criteria.
4. THE Filter_Service SHALL support filtering by genre, release year, and airing status (ongoing, finished, upcoming).
5. THE Filter_Service SHALL support sorting results by alphabetical order, popularity, and average rating.
6. WHEN multiple filters are applied simultaneously, THE Filter_Service SHALL combine them with logical AND semantics.
7. WHEN a User or Guest resets all filters, THE Filter_Service SHALL restore the default unfiltered catalogue view.

---

### Requirement 3: Fiche détaillée d'un anime

**User Story:** As a Guest or User, I want to view a detailed page for each anime, so that I can learn about the story, seasons, episodes, and related works before watching.

#### Acceptance Criteria

1. WHEN a User or Guest opens an anime detail page, THE Platform SHALL display the cover image, poster, synopsis, genres, release year, studio, airing status, and average rating.
2. WHEN an anime has a trailer URL, THE Platform SHALL render an embedded trailer player on the detail page.
3. THE Platform SHALL list all Seasons, Films, OVAs, ONAs, and specials associated with the Anime in chronological order.
4. WHEN an anime has related works, THE Platform SHALL display each Relation with its type (sequel, prequel, derived film, alternative) and a link to the related Anime detail page.
5. WHEN the cover image or poster fails to load, THE Platform SHALL display a styled placeholder without breaking the layout.
6. THE Platform SHALL not display fabricated titles, descriptions, or episode counts that are absent from the Tenrai API response.

---

### Requirement 4: Saisons et épisodes

**User Story:** As a Guest or User, I want to browse seasons and episodes of an anime, so that I can select the specific episode I want to watch.

#### Acceptance Criteria

1. WHEN a User or Guest selects a Season, THE Platform SHALL display the list of Episodes belonging to that Season, each showing its number, title, thumbnail, air date, and duration.
2. WHEN a Season contains more than 50 episodes, THE Pagination_Service SHALL paginate the episode list into groups of 50.
3. WHEN an episode thumbnail fails to load, THE Platform SHALL display a styled placeholder.
4. THE Platform SHALL not fabricate episode titles or descriptions that are absent from the Tenrai API response.
5. WHEN a User has watched an episode, THE Platform SHALL visually mark that episode as seen within the episode list.

---

### Requirement 5: Lecteur vidéo YORU Player

**User Story:** As a User, I want a reliable and feature-rich video player, so that I can watch episodes with full control over playback quality, subtitles, and audio tracks.

#### Acceptance Criteria

1. THE YORU_Player SHALL support direct playback of MP4 files using native HTML5 video.
2. THE YORU_Player SHALL support HLS stream playback using the hls.js library when native HLS is not available in the browser.
3. WHEN native HLS is supported by the browser, THE YORU_Player SHALL use native playback instead of hls.js.
4. THE YORU_Player SHALL provide playback controls: play/pause, seek bar with current time and duration, volume control with mute toggle, and fullscreen toggle.
5. WHEN subtitle tracks are available for an episode, THE YORU_Player SHALL allow the User to select, deactivate, and switch between subtitle tracks.
6. WHEN multiple audio tracks are available for an episode, THE YORU_Player SHALL allow the User to switch between audio tracks without interrupting playback.
7. WHEN multiple quality levels are available for a Video_Source, THE YORU_Player SHALL allow the User to manually select the playback quality.
8. WHEN a Video_Source is of type iframe and originates from an officially authorised provider, THE YORU_Player SHALL embed it inside a sandboxed iframe.
9. WHEN a primary Video_Source fails to load within 10 seconds, THE YORU_Player SHALL automatically attempt the secondary Video_Source without requiring User action.
10. WHEN all Video_Sources for an episode fail, THE YORU_Player SHALL display an error message indicating the content is temporarily unavailable.
11. WHEN the User navigates away from a playing episode, THE YORU_Player SHALL release the HLS instance and all associated media resources to prevent memory leaks.

---

### Requirement 6: Sauvegarde de la progression de visionnage

**User Story:** As a User, I want my watch progress to be saved automatically, so that I can resume watching from where I left off on any device.

#### Acceptance Criteria

1. WHILE an episode is playing, THE YORU_Player SHALL save the current playback timestamp to the Watch_History table in Supabase every 15 seconds.
2. WHEN a User reopens an episode that has a saved timestamp, THE YORU_Player SHALL offer to resume playback from the saved position.
3. THE Watch_History SHALL store the anime ID, season ID, episode ID, timestamp in seconds, and the last updated date for each entry.
4. WHEN a User watches the same episode on two different devices, THE Platform SHALL retain the most recently updated timestamp.
5. IF saving the watch progress to Supabase fails, THEN THE Platform SHALL retry once after 5 seconds and log the failure without interrupting playback.

---

### Requirement 7: Authentification des utilisateurs

**User Story:** As a visitor, I want to create an account and sign in, so that I can access personalised features such as my library and watch history.

#### Acceptance Criteria

1. THE Auth_Service SHALL allow a visitor to register with an email address and a password of at least 8 characters.
2. WHEN a visitor submits a registration form with an already-registered email, THE Auth_Service SHALL return an error message indicating the email is already in use.
3. THE Auth_Service SHALL allow a registered User to sign in with their email and password.
4. WHEN a User requests a password reset, THE Auth_Service SHALL send a password reset link to the registered email address within 60 seconds.
5. THE Auth_Service SHALL allow a signed-in User to sign out, invalidating the current session token.
6. WHEN a session expires or is invalidated, THE Platform SHALL redirect the User to the sign-in page and preserve the originally requested URL as a redirect parameter.
7. THE Platform SHALL support concurrent sessions on multiple devices for the same User account.
8. THE Auth_Service SHALL never expose the Supabase `service_role` key in any client-side code or API response.

---

### Requirement 8: Profil utilisateur

**User Story:** As a User, I want to manage my profile, so that I can personalise my experience on the platform.

#### Acceptance Criteria

1. THE Platform SHALL display a profile page showing the User's username, avatar, account creation date, and total watch time.
2. WHEN a User updates their username, THE Auth_Service SHALL validate that the new username contains between 3 and 30 alphanumeric characters or underscores and does not already exist.
3. WHEN a username update is valid, THE Platform SHALL persist the change to the `profiles` table in Supabase and display the updated username immediately.
4. IF a username update fails due to a conflict, THEN THE Platform SHALL display an error message without resetting the form.

---

### Requirement 9: Bibliothèque personnelle (Library)

**User Story:** As a User, I want to organise animes into personal lists, so that I can track what I am watching, have finished, or plan to watch.

#### Acceptance Criteria

1. THE Library SHALL support five statuses for each anime: `watching`, `completed`, `plan_to_watch`, `on_hold`, and `dropped`.
2. WHEN a User adds an anime to the Library with a given status, THE Platform SHALL save the entry to the `watchlist` table in Supabase and display the anime in the corresponding list.
3. WHEN a User changes the status of a Library entry, THE Platform SHALL update the existing row rather than creating a duplicate.
4. WHEN a User removes an anime from the Library, THE Platform SHALL delete the corresponding row from the `watchlist` table.
5. THE Platform SHALL display the Library as filterable and sortable lists grouped by status.
6. WHEN a User marks an anime as `completed`, THE Platform SHALL record the completion date in the `watchlist` table.

---

### Requirement 10: Backend Supabase et sécurité des données

**User Story:** As a platform operator, I want all data to be stored securely in Supabase with correct access policies, so that users can only access and modify their own data.

#### Acceptance Criteria

1. THE Platform SHALL implement RLS policies on all Supabase tables such that a User can only read and write rows where the `user_id` column matches the authenticated user's ID.
2. THE Platform SHALL implement RLS policies that allow public read access to the `anime`, `seasons`, `episodes`, and `video_sources` tables for Guests and Users alike.
3. THE Platform SHALL restrict write access to the `anime`, `seasons`, `episodes`, and `video_sources` tables to Admin users only, enforced at the database level via RLS.
4. THE Platform SHALL never include the Supabase `service_role` key in any code that runs in the browser or is returned to the client.
5. THE Platform SHALL log all Admin write operations (create, update, delete) to the `audit_logs` table with the Admin's user ID, the affected table, the action type, and a UTC timestamp.
6. WHEN a database migration is applied, THE Platform SHALL validate that all RLS policies remain intact before the migration is committed.

---

### Requirement 11: YORU Studio — Gestion des animes

**User Story:** As an Admin, I want to create, edit, and delete animes in YORU Studio, so that I can keep the content catalogue up to date.

#### Acceptance Criteria

1. WHEN an Admin submits a valid anime creation form in YORU Studio, THE Platform SHALL insert a new row into the `anime` table and display a success confirmation.
2. THE Platform SHALL require the following fields for anime creation: title (FR or EN), cover image URL, poster image URL, synopsis, at least one genre, release year, studio name, and airing status.
3. WHEN an Admin updates an anime record, THE Platform SHALL validate all fields against the same rules as creation and persist only if validation passes.
4. WHEN an Admin deletes an anime, THE Platform SHALL require explicit confirmation via a modal dialog before executing the deletion.
5. WHEN an anime is deleted, THE Platform SHALL cascade-delete all associated Seasons, Episodes, Video_Sources, and Relations in the same database transaction.
6. ALL Admin mutations in YORU Studio SHALL be validated server-side via Next.js API routes before being applied to the database.

---

### Requirement 12: YORU Studio — Gestion des saisons et épisodes

**User Story:** As an Admin, I want to manage seasons and episodes, so that I can organise the full content hierarchy for each anime.

#### Acceptance Criteria

1. WHEN an Admin creates a Season, THE Platform SHALL associate it with a parent Anime, assign it a unique season number within that Anime, and store a title, cover image, and description.
2. WHEN an Admin reorders Seasons, THE Platform SHALL update the `order` field for all affected Seasons in a single database transaction.
3. WHEN an Admin adds an Episode to a Season, THE Platform SHALL require an episode number, title, and air date, and optionally accept a thumbnail URL and description.
4. WHEN an Admin edits an Episode, THE Platform SHALL validate that the episode number is unique within the parent Season before saving.
5. WHEN an Admin deletes a Season, THE Platform SHALL cascade-delete all Episodes and Video_Sources belonging to that Season.

---

### Requirement 13: YORU Studio — Gestion des sources vidéo

**User Story:** As an Admin, I want to manage video sources for each episode, so that viewers always have a working playback option.

#### Acceptance Criteria

1. WHEN an Admin adds a Video_Source, THE Platform SHALL require the provider name, source type (mp4, hls, iframe), URL, language, and active status.
2. THE Platform SHALL allow up to 4 Video_Sources per Episode (primary, secondary, external, fallback).
3. WHEN a Video_Source is of type iframe, THE Platform SHALL require the Admin to confirm that the provider is officially authorised to distribute the content before saving.
4. WHEN an Admin deactivates a Video_Source, THE Platform SHALL mark it as inactive without deleting it, and THE YORU_Player SHALL skip inactive sources during playback.
5. WHEN an Admin updates the URL of an active Video_Source, THE Platform SHALL log the change to the `audit_logs` table.

---

### Requirement 14: YORU Studio — Gestion des utilisateurs

**User Story:** As an Admin, I want to manage user accounts in YORU Studio, so that I can maintain a safe and well-moderated community.

#### Acceptance Criteria

1. WHEN an Admin opens the user management panel, THE Platform SHALL display a paginated list of all User accounts showing username, email, role, registration date, and account status.
2. WHEN an Admin changes a User's role (e.g., from `user` to `admin`), THE Platform SHALL persist the change to the `profiles` table and log the action to `audit_logs`.
3. WHEN an Admin deactivates a User account, THE Platform SHALL prevent the User from signing in without deleting their data.
4. WHEN an Admin views a User record, THE Platform SHALL display the User's watch history and Library statistics without exposing the User's password hash.
5. ALL user management actions SHALL be executed via server-side Next.js API routes and SHALL verify the requesting user's Admin role before processing.

---

### Requirement 15: Interface et expérience utilisateur

**User Story:** As a User or Guest, I want a visually immersive, fast, and accessible interface, so that I can enjoy browsing and watching animes comfortably on any device.

#### Acceptance Criteria

1. THE Platform SHALL use a dark background (black or anthracite), pink and violet accent colours, and a modern typography consistent with the YORU brand identity throughout all pages.
2. THE Platform SHALL load and display progressive image placeholders while anime posters and cover images are fetching, using lazy loading.
3. WHEN the Platform performs an asynchronous data fetch, THE Platform SHALL display a loading indicator visible to the User.
4. WHEN an error occurs during a data fetch, THE Platform SHALL display a styled error message that does not expose technical details to the User.
5. THE Platform SHALL render correctly and be fully usable on viewport widths from 320 px to 2560 px (mobile-first responsive design).
6. THE Platform SHALL ensure all interactive elements (buttons, links, form fields) are reachable and operable via keyboard navigation.
7. THE Platform SHALL ensure a minimum colour contrast ratio of 4.5:1 between text and background for all body text, in accordance with WCAG 2.1 AA.
8. THE Platform SHALL ensure that every button and interactive element performs a defined action — no decorative or non-functional buttons shall exist in the production interface.
9. WHEN a list page is empty (no animes, no episodes), THE Platform SHALL display a styled empty-state illustration and a contextual message.
10. THE Platform SHALL apply fluid CSS transitions and animations that do not exceed 300 ms in duration for navigation and hover states, to maintain perceived performance.

---

### Requirement 16: Performance et stabilité

**User Story:** As a User, I want the platform to load quickly and remain stable even with large catalogues, so that browsing and watching is smooth.

#### Acceptance Criteria

1. THE Catalog_Service SHALL cache API responses to avoid redundant network requests, with a minimum cache duration of 5 minutes per resource.
2. WHEN the YORU_Player changes from one episode to another, THE YORU_Player SHALL destroy the existing HLS instance and release all media event listeners before initialising the new one.
3. WHEN an error is isolated to a single anime or episode, THE Platform SHALL contain the error and continue rendering the rest of the page.
4. THE Platform SHALL log all client-side JavaScript errors to a centralised error logging mechanism without displaying raw stack traces to the User.
5. THE Platform SHALL support a catalogue of at least 10 000 anime entries without degrading page load time beyond 3 seconds on a standard broadband connection (≥ 20 Mbps).

---

### Requirement 17: Conformité des licences

**User Story:** As a platform operator, I want all software, data, and media usage to comply with applicable licences, so that the platform operates legally.

#### Acceptance Criteria

1. THE Platform SHALL use only open-source libraries whose licences (MIT, Apache 2.0, BSD, ISC, or equivalent permissive) are compatible with a commercial web application.
2. WHEN integrating a third-party API (Tenrai or other), THE Platform SHALL comply with the API provider's terms of service, including rate limits and attribution requirements.
3. THE Platform SHALL not embed or proxy video content from providers that have not explicitly authorised redistribution.
4. WHEN evaluating the Anivexa-API repository (`https://github.com/walterwhite-69/Anivexa-API`), THE Platform SHALL examine its licence before incorporating any of its code or data.
5. THE Platform SHALL maintain a clear separation between: (a) source code licence, (b) dependency licences, (c) API terms of service, (d) image rights, and (e) video distribution rights.

---

### Requirement 18: Tests et qualité du code

**User Story:** As a developer, I want comprehensive test coverage, so that regressions are caught early and the platform remains maintainable.

#### Acceptance Criteria

1. THE Platform SHALL include unit tests for all API_Client methods, covering successful responses, rate-limit errors, and network failures.
2. THE Platform SHALL include unit tests for the Filter_Service and Search_Service, verifying correct filtering, sorting, and search matching across all supported criteria.
3. THE Platform SHALL include integration tests for all authentication flows: registration, sign-in, sign-out, password reset, and session expiry.
4. THE Platform SHALL include integration tests for all YORU Studio Admin CRUD operations on animes, seasons, episodes, and video sources.
5. THE YORU_Player SHALL have unit tests verifying that HLS instances are correctly destroyed on unmount and that fallback source switching occurs within the expected timing window.
6. FOR ALL valid anime objects produced by the API_Client, parsing then serialising then parsing SHALL produce an equivalent object (round-trip property test).

---

### Requirement 19: Sources vidéo VF et VOSTFR via fournisseur auto-hébergé

**Note légale :** les plateformes officielles françaises (Crunchyroll, ADN, Netflix) n'exposent aucune API ou embed public ; les sources VF proviennent donc de Providers communautaires non officiels. Cette exigence SHALL être implémentée derrière un feature flag désactivé par défaut, permettant de couper complètement la fonctionnalité sans redéploiement.

**User Story:** As a User, I want to watch catalogue episodes in French dub (VF) or with French subtitles (VOSTFR), so that I can enjoy animes in my preferred language.

#### Acceptance Criteria

1. WHERE the VF source feature flag (environment variable `VF_SOURCES_ENABLED`) is enabled, THE VF_Source_Service SHALL resolve VF and VOSTFR episode sources for catalogue Animes whose `tenrai_id` is set, running exclusively server-side during Admin-triggered sync runs, by calling the self-hosted Zero Mapper at `VF_PROVIDER_BASE_URL` — `/map` with the Anime's `tenrai_id` passed as the MAL identifier, `/animesama/map/:id` for season slugs and VF/VOSTFR language categories, and `/animesama/servers/:id/:episode?season=&category=sub|dub` for per-episode servers — preferring the embeddable iframe player URLs returned by the servers endpoint (serverType `sibnet`, `vidmoly`, `sendvid`, `smoothpre`, or similar) as the primary ingestion mode with `source_type='iframe'`, and attempting direct `.m3u8`/`.mp4` extraction via `/animesama/hls/:id/:episode` (with quality info and required Referer/User-Agent headers) only as a fallback when no usable embed server exists, when embed collection fails, or when `VF_INGESTION_MODE` selects stream extraction — preferring Zero Mapper and consulting the self-hosted AnimeSamaApi at `VF_PROVIDER_FALLBACK_BASE_URL` (title search, multi-season/film/OAV episode lists, server/embed URL collection and direct Mp4/M3U8 resolution for Sibnet/Vidmoly/SmoothPre/SendVid hosts, native VF/VOSTFR versions) only when Zero Mapper returns an error or an empty VF/VOSTFR result; the Provider SHALL be contacted only during these sync runs, never at watch time.
2. WHEN `VF_SOURCES_ENABLED` is disabled (its default value `false`), THE Platform SHALL expose no VF/VOSTFR Provider lookup, ingestion, or proxied playback capability — `POST /api/studio/anime/[id]/sync` SHALL respond with an error indicating that the feature is disabled while issuing zero outbound Provider HTTP requests, no row SHALL be written to `video_sources` or `provider_mappings`, and `/api/stream/[vid]` SHALL serve no Provider-sourced stream.
3. WHEN a Provider mapping lookup succeeds, THE VF_Source_Service SHALL persist one `provider_mappings` row per Anime and Season — carrying `provider` (`zero-mapper-animesama` or `animesama-api`), `provider_anime_slug`, `season_slug`, `language_categories` (a subset of `vf` and `vostfr`), `last_synced_at`, and `status` — honouring `UNIQUE(anime_id, season_id, provider)`, so that any subsequent sync run for that Anime and Season reuses the stored slugs and language categories and issues zero outbound Provider HTTP requests while the stored mapping exists.
4. WHEN resolved sources are ingested, THE VF_Source_Service SHALL ingest iframe embed URLs collected from the servers endpoint as Video_Source rows in the `video_sources` table with `source_type = 'iframe'`, `needs_proxy = false`, and `iframe_authorised = true` recorded at sync time, and THE YORU_Player SHALL render those rows inside a sandboxed iframe (consistent with Requirement 5.8), with playback falling back to the next active Video_Source when an embed fails to load within 10 seconds; WHEN no usable embed server exists or stream extraction is enabled as a fallback, THE VF_Source_Service SHALL ingest direct stream URLs as Video_Source rows with `source_type` `mp4` or `hls` and `needs_proxy = true` when the Provider reports required Referer/User-Agent headers or CORS restrictions — all ingested rows carrying `language` exactly `vf` or `vostfr`, `provider` set to the resolving Provider's name, `active = true`, and a `priority` among `primary`, `secondary`, `external`, `fallback` derived from the configured language preference — inserting a row only while the Episode holds fewer than 4 `video_sources` rows across the mixed iframe/mp4/hls row set, so the row count per `episode_id` never exceeds 4.
5. WHEN `VF_LANGUAGE_PREFERENCE` is `vf`, THE VF_Source_Service SHALL assign VF Video_Sources of an Episode the priorities `primary` or `secondary` and VOSTFR Video_Sources of that Episode the priorities `external` or `fallback`, such that every VF row outranks every VOSTFR row for the same Episode; WHEN `VF_LANGUAGE_PREFERENCE` is `vostfr`, THE VF_Source_Service SHALL reverse that assignment so that every VOSTFR row outranks every VF row for the same Episode.
6. THE Platform SHALL reject any ingestion that would create a duplicate `(episode_id, url)` row in the `video_sources` table, enforced through the `UNIQUE(episode_id, url)` constraint, such that after any sync run the table contains at most one row per `(episode_id, url)` pair and already-stored URLs are skipped without failing the run.
7. WHEN a direct mp4 or hls Video_Source requires upstream Referer/User-Agent headers or is CORS-restricted AND proxy ingestion is enabled as the stream-extraction fallback path, THEN THE Platform SHALL serve that stream to the YORU_Player through the Source_Proxy route `GET /api/stream/[vid]`, which resolves the `video_sources` row server-side, verifies the row is `active` before proxying, forwards the upstream Referer/User-Agent headers recorded at ingestion, and streams the upstream body to the browser without full buffering; iframe Video_Sources SHALL never transit the Source_Proxy, and the YORU_Player and its HLS playlist/segment loaders SHALL load mp4/hls fallback sources flagged `needs_proxy = true` through `/api/stream/<source-id>` instead of the raw upstream URL, so that Referer enforcement and CORS restrictions never block browser playback on that fallback path.
8. FOR ALL responses relayed by the Source_Proxy on the mp4/hls fallback path, THE Source_Proxy SHALL relay the upstream HTTP status, content-type, content-length, and body bytes unchanged, such that the response received by the client carries a body byte-for-byte identical to the upstream body — proxied playback SHALL not alter the stream content (round-trip/passthrough property).
9. WHEN a Provider lookup fails, returns no response within 10 seconds per Provider request, or returns no VF/VOSTFR sources for an Anime, THE Platform SHALL record the outcome on the Anime's `provider_mappings` row (`status = 'error'` for a failure or timeout, `status = 'no_sources'` for an empty result), ingest zero `video_sources` rows and never fabricate a Video_Source row, keep playback running on the remaining active Video_Sources in priority order with a VOSTFR or temporarily-unavailable state, and surface no technical error to the User.
10. WHERE the VF source feature flag is enabled, THE YORU_Studio SHALL allow an Admin to trigger a per-Anime source sync, review the imported Video_Sources, override their priority, language, and active flags, and delete a stored Provider_Mapping — through `POST /api/studio/anime/[id]/sync` returning the counts of persisted mappings and ingested Video_Sources, `GET /api/studio/anime/[id]/mappings` listing stored Provider_Mappings with provider, slugs, `language_categories`, `last_synced_at`, and `status`, and `DELETE /api/studio/anime/[id]/mappings` removing a stored Provider_Mapping behind an explicit confirmation action, with Video_Source overrides performed through the Studio Video_Sources management interface.
11. WHEN a source sync run completes or fails, THE Platform SHALL log the run outcome (`ok`, `no_sources`, or `error`) to the `audit_logs` table with the Admin's user ID, the affected Anime's identifier, that outcome, and a UTC timestamp.
12. THE Platform SHALL drive the Provider base URLs (`VF_PROVIDER_BASE_URL` for Zero Mapper, `VF_PROVIDER_FALLBACK_BASE_URL` for AnimeSamaApi), the language category preference (`VF_LANGUAGE_PREFERENCE`, restricted to `vf` or `vostfr`), the ingestion mode (`VF_INGESTION_MODE`, restricted to `iframe` or `streams`, default `iframe`), and the enable/disable state of the VF source feature (`VF_SOURCES_ENABLED`, default `false`, read server-side only) from environment configuration, without code changes.
13. IF a request to `/api/studio/anime/[id]/sync` or `/api/studio/anime/[id]/mappings` originates from a session whose `profiles.role` is not `admin`, THEN THE Platform SHALL reject the request with a Forbidden error without performing any Provider call, `video_sources` or `provider_mappings` write, or `audit_logs` entry.

---

