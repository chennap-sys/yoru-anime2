# Design Document — YORU Anime Platform

## Overview

YORU is a full-stack anime discovery and streaming web platform. Users browse a catalogue sourced from the Tenrai API (a Jikan v4–compatible MyAnimeList mirror), watch episodes through the YORU Player, track progress, and manage personal libraries. Administrators manage the content hierarchy and user accounts through YORU Studio. A feature-flagged VF/VOSTFR pipeline (Requirement 19) resolves French-dubbed and French-subtitled episode sources from a self-hosted Provider (Zero Mapper, AnimeSamaApi fallback) keyed by the anime's Tenrai/MAL ID and ingests them into `video_sources` — iframe embed players are the primary ingestion mode (`VF_INGESTION_MODE=iframe`, the default), with optional direct-stream extraction (mp4/hls plus the Source_Proxy route) demoted to a fallback path. Iframe sources play directly in a sandboxed browser iframe pointed at the video host.

The stack is:

| Layer | Technology |
|---|---|
| Frontend | Next.js 14 (App Router), TypeScript, Tailwind CSS, Framer Motion |
| Backend (BFF) | Next.js API Routes (server-side, `app/api/`) |
| Database & Auth | Supabase (PostgreSQL + Supabase Auth) |
| Catalogue Data | Tenrai API (`https://api.tenrai.org/v1`) — Jikan v4-compatible |
| Video | YORU Player: native HTML5 (`<video>`), hls.js, sandboxed `<iframe>` |
| VF/VOSTFR sources | VF_Source_Service → self-hosted Zero Mapper (AnimeSama endpoints), AnimeSamaApi fallback; iframe embed playback primary, Source_Proxy only for the mp4/hls fallback path |
| Admin UI | YORU Studio (pages under `/studio`) |

---

## Architecture

### High-Level Diagram

```mermaid
graph TD
    Browser["Browser (Next.js Client Components)"]
    AppRouter["Next.js App Router (Server Components + API Routes)"]
    SupabaseDB["Supabase PostgreSQL"]
    SupabaseAuth["Supabase Auth"]
    TenraiAPI["Tenrai API (api.tenrai.org/v1)"]
    VFProvider["VF Provider (self-hosted Zero Mapper / AnimeSamaApi)"]

    Browser -->|RSC / hydration| AppRouter
    Browser -->|fetch /api/*| AppRouter
    Browser -->|fetch /api/stream/* (mp4/hls fallback path only)| AppRouter
    AppRouter -->|supabase-js (server)| SupabaseDB
    AppRouter -->|supabase-js (server)| SupabaseAuth
    AppRouter -->|HTTP + cache| TenraiAPI
    AppRouter -->|VF_Source_Service sync-time lookups + mapping cache| VFProvider
    AppRouter -->|Source_Proxy passthrough (optional fallback path)| VFProvider
    VideoHosts["Video hosts (Sibnet, Vidmoly, SendVid, SmoothPre)"]
    Browser -->|sandboxed iframe embed playback (watch time)| VideoHosts
    Browser -->|supabase-js (anon key, RLS-gated)| SupabaseDB
```

The VF Provider path is feature-flagged (disabled by default). When disabled, the VF_Source_Service, the Source_Proxy route, and the Studio sync UI are all inert. When enabled, the Provider is contacted only during Admin-triggered syncs to collect embed URLs, which are persisted in `video_sources`; at watch time playback goes browser → video host directly inside a sandboxed iframe, so no upstream Referer/User-Agent injection and no server-side streaming proxy sit on the critical path — which also removes the Vercel serverless streaming-timeout concern. The Source_Proxy route exists solely for the optional mp4/hls extraction fallback.

### Request Flow Principles

1. **Server Components** fetch Tenrai catalogue data at render time (Next.js `fetch` with `revalidate`). No Tenrai calls originate from the browser.
2. **Client Components** interact with Supabase directly for user-scoped data (watchlist, watch_history, profiles) using the anon key — all access is governed by RLS policies.
3. **API Routes** (`/api/*`) handle mutations (CRUD in YORU Studio, write progress, auth actions) and always verify session server-side before touching any data.
4. The `service_role` key is never bundled into the client build — it lives only in server-side environment variables.

### Caching Strategy

| Resource | Mechanism | TTL |
|---|---|---|
| Tenrai anime list / search | Next.js `fetch` with `revalidate: 300` | 5 min |
| Tenrai single anime detail | Next.js `fetch` with `revalidate: 300` | 5 min |
| Provider mapping (`provider_mappings`) | Table row, refreshed only on Admin-triggered sync | Until next sync |
| Provider episode/server lookups | In-memory cache keyed by `(provider, slug, episode, category)` | 15 min |
| In-flight deduplication | React cache() / Next.js request memoisation | Per-request |
| Catalogue pages (SSG) | `generateStaticParams` for top anime | Build-time + ISR |

---

## Components and Interfaces

### Directory Structure

```
app/
  (public)/              # Guest-accessible routes
    page.tsx             # Home / featured anime
    catalogue/page.tsx   # Paginated catalogue
    anime/[id]/page.tsx  # Anime detail
    anime/[id]/season/[sid]/episode/[eid]/page.tsx  # Watch page
  (auth)/
    login/page.tsx
    register/page.tsx
    reset-password/page.tsx
  (user)/                # Authenticated user routes
    profile/page.tsx
    library/page.tsx
    history/page.tsx
  studio/                # YORU Studio (admin-only)
    page.tsx
    anime/page.tsx
    anime/[id]/edit/page.tsx
    seasons/[sid]/episodes/page.tsx
    users/page.tsx
  api/
    catalogue/route.ts
    anime/[id]/route.ts
    watch-progress/route.ts
    library/route.ts
    studio/anime/route.ts
    studio/seasons/route.ts
    studio/episodes/route.ts
    studio/video-sources/route.ts
    studio/users/route.ts
    auth/route.ts
    studio/anime/[id]/sync/route.ts       # VF source sync (feature-flagged, admin-triggered)
    studio/anime/[id]/mappings/route.ts  # provider_mappings list/delete
    stream/[vid]/route.ts                # Source_Proxy — optional mp4/hls fallback path (skipped for iframe mode)

lib/
  tenrai/
    client.ts            # API_Client — HTTP + rate-limiter + cache
    types.ts             # TenraiAnime, TenraiSeason, etc.
    catalogue.ts         # Catalog_Service
    search.ts            # Search_Service
    filters.ts           # Filter_Service
  supabase/
    server.ts            # createServerClient (SSR, service_role hidden)
    browser.ts           # createBrowserClient (anon key)
    middleware.ts        # Session refresh middleware
  player/
    YoruPlayer.tsx       # YORU Player React component
    useHls.ts            # HLS lifecycle hook
    useFallback.ts       # Source fallback hook
    useProgress.ts       # Watch-progress autosave hook
  studio/
    validation.ts        # Zod schemas for all Admin mutations
    audit.ts             # Audit log writer
  vfsources/
    config.ts            # Feature flag + provider base URLs + language preference + ingestion mode (env-driven)
    client.ts            # HTTP client for Zero Mapper / AnimeSamaApi
    zeroMapper.ts        # /map, /animesama/map/:id, /animesama/servers/:id/:episode (embed URLs first), /animesama/hls/:id/:episode (fallback extraction) adapters
    animesamaApi.ts      # Fallback provider adapter (search, episode lists, server/embed collection, Mp4/M3U8 stream resolution)
    sync.ts              # VF_Source_Service — mapping resolution, persistence, ingestion
    ingest.ts            # video_sources writer (≤4 cap, priority ordering, dedup)

components/
  ui/                    # Shared design-system components (Button, Card, Modal…)
  catalogue/             # AnimeCard, CatalogueGrid, FilterBar, SearchBar
  player/                # PlayerControls, SubtitleSelector, QualitySelector
  library/               # LibraryList, StatusBadge
  studio/                # DataTable, ConfirmModal, VideoSourceForm
```

### Key Service Interfaces

#### API_Client (`lib/tenrai/client.ts`)

```typescript
interface TenraiClientConfig {
  baseUrl: string;          // https://api.tenrai.org/v1
  maxRequestsPerMinute: number; // 60
}

interface ApiClient {
  get<T>(path: string, params?: Record<string, string>): Promise<T>;
}
```

The client maintains a sliding-window counter. When a request would exceed 60/min it delays until the window clears. All calls are made server-side only; the browser never contacts Tenrai directly.

#### Catalog_Service (`lib/tenrai/catalogue.ts`)

```typescript
interface CatalogueQuery {
  page?: number;        // default 1
  limit?: number;       // default 24
  genre?: string;
  year?: number;
  status?: 'ongoing' | 'finished' | 'upcoming';
  sort?: 'title' | 'popularity' | 'rating';
  q?: string;
}

interface CataloguePage {
  items: TenraiAnime[];
  total: number;
  page: number;
  pageSize: number;
  totalPages: number;
}

interface CatalogueService {
  listAnime(query: CatalogueQuery): Promise<CataloguePage>;
  getAnimeById(id: number): Promise<TenraiAnime>;
  getAnimeSeasons(id: number): Promise<TenraiSeason[]>;
  getSeasonEpisodes(animeId: number, seasonNum: number, page?: number): Promise<EpisodePage>;
  searchAnime(q: string): Promise<TenraiAnime[]>;
}
```

#### YORU Player (`lib/player/YoruPlayer.tsx`)

```typescript
interface VideoSource {
  id: string;
  type: 'mp4' | 'hls' | 'iframe';
  url: string;
  language: string;          // 'vf' | 'vostfr' | …
  priority: 'primary' | 'secondary' | 'external' | 'fallback';
  active: boolean;
  provider: string;
  needsProxy: boolean;       // when true, the player requests the stream through /api/stream/[id]
}

interface PlayerProps {
  sources: VideoSource[];
  episodeId: string;
  savedTimestamp?: number;   // seconds — from Watch_History
  subtitleTracks?: Track[];
  audioTracks?: Track[];
  onProgress?: (seconds: number) => void;
  onEnded?: () => void;
}
```

---

## Data Models

### Supabase PostgreSQL Schema

YORU keeps only user-generated data and admin-managed video content in Supabase. Catalogue metadata (titles, synopses, images) is fetched from Tenrai at runtime; Supabase stores only the MAL/Tenrai `anime_id` as a foreign reference.

#### `profiles`

```sql
CREATE TABLE profiles (
  id          uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  username    text UNIQUE NOT NULL,                   -- 3–30 chars, alphanumeric + _
  avatar_url  text,
  role        text NOT NULL DEFAULT 'user',           -- 'user' | 'admin'
  is_active   boolean NOT NULL DEFAULT true,
  created_at  timestamptz NOT NULL DEFAULT now(),
  updated_at  timestamptz NOT NULL DEFAULT now()
);
```

#### `anime` (admin-managed supplement / override)

This table stores YORU-specific additions and admin-uploaded metadata that extends or overrides Tenrai data (e.g., custom video sources).

```sql
CREATE TABLE anime (
  id              serial PRIMARY KEY,
  tenrai_id       integer UNIQUE,                     -- MAL ID from Tenrai; NULL for original content
  title_fr        text NOT NULL,
  title_en        text,
  title_ja        text,
  synopsis        text,
  cover_url       text NOT NULL,
  poster_url      text NOT NULL,
  studio          text NOT NULL,
  release_year    integer NOT NULL,
  status          text NOT NULL,                      -- 'ongoing' | 'finished' | 'upcoming'
  genres          text[] NOT NULL DEFAULT '{}',
  rating          numeric(3,1),
  created_at      timestamptz NOT NULL DEFAULT now(),
  updated_at      timestamptz NOT NULL DEFAULT now(),
  created_by      uuid REFERENCES profiles(id)
);
```

#### `seasons`

```sql
CREATE TABLE seasons (
  id            serial PRIMARY KEY,
  anime_id      integer NOT NULL REFERENCES anime(id) ON DELETE CASCADE,
  season_number integer NOT NULL,
  title         text NOT NULL,
  cover_url     text,
  description   text,
  "order"       integer NOT NULL DEFAULT 0,
  created_at    timestamptz NOT NULL DEFAULT now(),
  UNIQUE(anime_id, season_number)
);
```

#### `episodes`

```sql
CREATE TABLE episodes (
  id              serial PRIMARY KEY,
  season_id       integer NOT NULL REFERENCES seasons(id) ON DELETE CASCADE,
  episode_number  integer NOT NULL,
  title           text NOT NULL,
  thumbnail_url   text,
  air_date        date,
  duration_sec    integer,
  description     text,
  created_at      timestamptz NOT NULL DEFAULT now(),
  UNIQUE(season_id, episode_number)
);
```

#### `video_sources`

```sql
CREATE TABLE video_sources (
  id           serial PRIMARY KEY,
  episode_id   integer NOT NULL REFERENCES episodes(id) ON DELETE CASCADE,
  provider     text NOT NULL,                             -- e.g. 'tenrai', 'zero-mapper-animesama', 'animesama-api'
  source_type  text NOT NULL,                         -- 'mp4' | 'hls' | 'iframe'
  url          text NOT NULL,
  language     text NOT NULL,                             -- 'vf' | 'vostfr' | other labels
  priority     text NOT NULL,                         -- 'primary' | 'secondary' | 'external' | 'fallback'
  active       boolean NOT NULL DEFAULT true,
  needs_proxy  boolean NOT NULL DEFAULT false,           -- true only for mp4/hls fallback rows whose URL requires Referer/UA headers or is CORS-restricted; iframe rows stay false
  iframe_authorised boolean NOT NULL DEFAULT false,   -- required true when source_type='iframe'
  created_at   timestamptz NOT NULL DEFAULT now(),
  updated_at   timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT max_sources_per_episode CHECK (
    (SELECT count(*) FROM video_sources vs2
     WHERE vs2.episode_id = episode_id) <= 4
  )
);
```

#### `provider_mappings`

Persists the Provider resolution result per Anime/Season so repeated syncs reuse stored slugs instead of re-scraping (Requirement 19.3).

```sql
CREATE TABLE provider_mappings (
  id                serial PRIMARY KEY,
  anime_id          integer NOT NULL REFERENCES anime(id) ON DELETE CASCADE,
  season_id         integer REFERENCES seasons(id) ON DELETE CASCADE,
  provider          text NOT NULL,                        -- 'zero-mapper-animesama' | 'animesama-api'
  provider_anime_slug text NOT NULL,                     -- slug of the mapped work on the Provider
  season_slug       text,                                 -- provider season slug (nullable for films/OAVs)
  language_categories text[] NOT NULL DEFAULT '{}',       -- e.g. '{"vostfr","vf"}'
  last_synced_at    timestamptz,
  status            text NOT NULL DEFAULT 'ok',           -- 'ok' | 'no_sources' | 'error'
  created_at        timestamptz NOT NULL DEFAULT now(),
  updated_at        timestamptz NOT NULL DEFAULT now(),
  UNIQUE(anime_id, season_id, provider)
);

ALTER TABLE video_sources ADD CONSTRAINT unique_episode_url UNIQUE (episode_id, url);
```

RLS: public READ (like `video_sources`), Admin-only WRITE. Sync runs and mapping deletions are written to `audit_logs`.

#### `watch_history`

```sql
CREATE TABLE watch_history (
  id            serial PRIMARY KEY,
  user_id       uuid NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
  anime_id      integer NOT NULL,                     -- Tenrai/MAL ID
  season_id     integer REFERENCES seasons(id) ON DELETE SET NULL,
  episode_id    integer REFERENCES episodes(id) ON DELETE SET NULL,
  timestamp_sec integer NOT NULL DEFAULT 0,
  updated_at    timestamptz NOT NULL DEFAULT now(),
  UNIQUE(user_id, episode_id)
);
```

#### `watchlist`

```sql
CREATE TABLE watchlist (
  id             serial PRIMARY KEY,
  user_id        uuid NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
  anime_id       integer NOT NULL,                    -- Tenrai/MAL ID
  status         text NOT NULL,                       -- 'watching' | 'completed' | 'plan_to_watch' | 'on_hold' | 'dropped'
  completed_at   timestamptz,
  created_at     timestamptz NOT NULL DEFAULT now(),
  updated_at     timestamptz NOT NULL DEFAULT now(),
  UNIQUE(user_id, anime_id)
);
```

#### `relations`

```sql
CREATE TABLE relations (
  id              serial PRIMARY KEY,
  source_anime_id integer NOT NULL REFERENCES anime(id) ON DELETE CASCADE,
  target_anime_id integer NOT NULL REFERENCES anime(id) ON DELETE CASCADE,
  relation_type   text NOT NULL,                      -- 'sequel' | 'prequel' | 'derived_film' | 'alternative'
  UNIQUE(source_anime_id, target_anime_id, relation_type)
);
```

#### `audit_logs`

```sql
CREATE TABLE audit_logs (
  id           serial PRIMARY KEY,
  admin_id     uuid NOT NULL REFERENCES profiles(id),
  table_name   text NOT NULL,
  action       text NOT NULL,                         -- 'create' | 'update' | 'delete'
  row_id       text,                                  -- stringified PK of affected row
  payload      jsonb,                                 -- before/after snapshot (sensitive fields redacted)
  created_at   timestamptz NOT NULL DEFAULT now()
);
```

### RLS Policies Summary

| Table | Public READ | Authenticated READ | Authenticated WRITE | Admin WRITE |
|---|---|---|---|---|
| `anime` | ✅ | ✅ | ❌ | ✅ |
| `seasons` | ✅ | ✅ | ❌ | ✅ |
| `episodes` | ✅ | ✅ | ❌ | ✅ |
| `video_sources` | ✅ | ✅ | ❌ | ✅ |
| `provider_mappings` | ✅ | ✅ | ❌ | ✅ |
| `profiles` | ❌ | Own row only | Own row only | ✅ |
| `watch_history` | ❌ | Own rows only | Own rows only | ❌ |
| `watchlist` | ❌ | Own rows only | Own rows only | ❌ |
| `relations` | ✅ | ✅ | ❌ | ✅ |
| `audit_logs` | ❌ | ❌ | ❌ | READ only |

Admin role is determined by `profiles.role = 'admin'`. The check used in RLS policies is:

```sql
(SELECT role FROM profiles WHERE id = auth.uid()) = 'admin'
```

---

## API Design

### Next.js API Routes

All routes under `app/api/` run exclusively server-side. They use `createServerClient` with the anon key (session-aware) for user operations and, where strictly necessary, the service-role client (never exposed to the browser).

#### Catalogue proxy (Tenrai forwarding)

| Route | Method | Description |
|---|---|---|
| `/api/catalogue` | GET | Paginated anime list; proxies Tenrai, adds server-side cache |
| `/api/catalogue/search` | GET | Real-time search suggestions (≥2 chars, ≤300 ms) |
| `/api/anime/[id]` | GET | Full anime detail + relations |
| `/api/anime/[id]/seasons` | GET | Seasons list |
| `/api/anime/[id]/seasons/[sid]/episodes` | GET | Paginated episodes (50/page) |

#### User data

| Route | Method | Auth | Description |
|---|---|---|---|
| `/api/watch-progress` | POST | Required | Upsert `watch_history` row |
| `/api/library` | GET/POST/PATCH/DELETE | Required | CRUD on `watchlist` |
| `/api/profile` | GET/PATCH | Required | Read/update `profiles` row |

#### YORU Studio (admin-only)

| Route | Method | Description |
|---|---|---|
| `/api/studio/anime` | GET/POST | List / create anime |
| `/api/studio/anime/[id]` | PATCH/DELETE | Update / delete anime |
| `/api/studio/seasons` | POST | Create season |
| `/api/studio/seasons/[sid]` | PATCH/DELETE | Update / delete season |
| `/api/studio/episodes` | POST | Create episode |
| `/api/studio/episodes/[eid]` | PATCH/DELETE | Update / delete episode |
| `/api/studio/video-sources` | POST | Add video source |
| `/api/studio/video-sources/[vid]` | PATCH/DELETE | Update / deactivate source |
| `/api/studio/users` | GET | Paginated user list |
| `/api/studio/users/[uid]` | PATCH | Change role or deactivate |

#### VF/VOSTFR sources (feature-flagged, admin-triggered)

| Route | Method | Description |
|---|---|---|
| `/api/studio/anime/[id]/sync` | POST | Trigger a per-Anime source sync via `VF_Source_Service` (iframe embed collection first, mp4/hls fallback rows only when stream extraction applies); returns counts of mappings and ingested sources |
| `/api/studio/anime/[id]/mappings` | GET/DELETE | List / delete stored `provider_mappings` rows for the Anime |
| `/api/stream/[vid]` | GET | Source_Proxy — **optional fallback route**, exercised only for mp4/hls rows with `needs_proxy = true` when stream extraction is enabled; resolves the `video_sources` row server-side, forwards required Referer/User-Agent headers upstream, and relays status, content-type, content-length, and body bytes unchanged. Iframe sources never request this route |

All Studio sync/mapping routes go through `requireAdmin()` and write a sync-run outcome to `audit_logs`. The `/api/stream/[vid]` route validates that the requested source row is `active` before proxying, streams the upstream body (no full buffering), and returns the upstream error status unchanged when the upstream call fails — the YORU Player then advances to the next source in fallback order as usual. This route sits off the playback critical path: it is exercised only when mp4/hls stream extraction is enabled, and iframe-mode playback never transits it (Vercel-friendly).

### Provider endpoints used (Zero Mapper preferred, AnimeSamaApi fallback)

| Zero Mapper endpoint | YORU usage |
|---|---|
| `POST/GET /map` | Resolve AniList/MAL/TMDB IDs to provider slugs — YORU passes the anime's `tenrai_id` as the MAL ID |
| `GET /animesama/map/:id` | Available seasons with VOSTFR/VF categories and season slugs for the mapped anime |
| `GET /animesama/servers/:id/:episode?season=&category=sub|dub` | Available servers for an episode in a given season and language category — **primary ingestion source**: each server entry carries a `serverType` (sibnet, vidmoly, sendvid, smoothpre, …) and an embeddable player URL, ingested as an iframe Video_Source |
| `GET /animesama/hls/:id/:episode` | Direct `.m3u8`/`.mp4` stream URLs with quality info and required Referer/User-Agent headers — **fallback extraction only** (no usable embed server, embed failure, or `VF_INGESTION_MODE=streams`) |

AnimeSamaApi (Flask) serves as fallback: search by title, multi-season/film/OAV episode lists, server/embed player URL collection for Sibnet, Vidmoly, SmoothPre, and SendVid hosts (preferred, feeding iframe ingestion), and direct Mp4/M3U8 resolution as the stream-extraction fallback, with native VOSTFR/VF language versions.

### Configuration (environment-driven)

| Variable | Purpose |
|---|---|
| `VF_SOURCES_ENABLED` | Feature flag; `false` by default. When `false`, no Provider lookup, ingestion, or proxied playback occurs (Requirement 19.2) |
| `VF_PROVIDER_BASE_URL` | Base URL of the self-hosted Zero Mapper instance |
| `VF_PROVIDER_FALLBACK_BASE_URL` | Base URL of the self-hosted AnimeSamaApi fallback |
| `VF_LANGUAGE_PREFERENCE` | `vf` or `vostfr` — drives source priority ordering at ingestion (Requirement 19.5) |
| `VF_INGESTION_MODE` | `iframe` (default) or `streams` — selects the ingestion path: servers-endpoint embed URLs as iframe sources, or mp4/hls extraction with `needs_proxy` marking |


Every Studio route verifies the caller's role before executing:

```typescript
const session = await getServerSession();
if (!session || session.user.role !== 'admin') {
  return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
}
```

### Tenrai API Endpoints Used

Tenrai follows Jikan v4 conventions (`https://api.tenrai.org/v1`):

| Tenrai endpoint | YORU usage |
|---|---|
| `GET /anime?q=&page=&limit=&genres=&status=&order_by=` | Catalogue list + search |
| `GET /anime/{id}` | Anime detail |
| `GET /anime/{id}/relations` | Related works |
| `GET /anime/{id}/episodes` | Episode list |
| `GET /seasons/{year}/{season}` | Seasonal browser |
| `GET /top/anime` | Home page featured |

---

## Service Module Design

### API_Client — rate limiting and deduplication

The client uses a token-bucket approach capped at 60 requests per minute. It is instantiated as a module-level singleton so Next.js server-side renders in the same process share the counter.

Request deduplication is handled by Next.js's built-in `fetch` memoisation within a render pass and by the 5-minute `revalidate` cache for identical URLs across renders.

```
Incoming request
  → check in-flight map (key = URL+params)
  → if present: return existing Promise (deduplicate)
  → else: check rate-limiter token count
       → if tokens available: decrement, fire fetch, store in map
       → if no tokens: delay until next token is available
  → on response: populate Next.js cache, remove from in-flight map
```

### YORU Player — HLS lifecycle

The player is a Client Component. Its HLS lifecycle is managed by the `useHls` hook:

```
mount
  → detect Hls.isSupported()
      → true: new Hls(), hls.loadSource(url), hls.attachMedia(videoRef)
      → false and native HLS: video.src = url (Safari)
  → register MANIFEST_PARSED, ERROR listeners

unmount / source change
  → hls.destroy()          ← releases MSE SourceBuffer, XHR, all event listeners
  → video.src = ''
  → video.load()
```

Fallback logic (`useFallback`): on `Hls.Events.ERROR` with `fatal: true` or on a 10-second `loadeddata` timeout, the hook increments a `sourceIndex` state; the player re-mounts with the next active source in priority order.

For iframe sources (`source_type='iframe'`, `iframe_authorised=true`, `needs_proxy=false`), the player renders the embed URL inside its existing sandboxed `<iframe>` branch (Requirement 5.8) — the browser plays the embed directly from the video host, and no upstream headers are injected at watch time. `needsProxy` applies only to mp4/hls fallback sources: for those, the player (and hls.js playlist/segment loaders) points at `/api/stream/<source-id>` instead of the raw upstream URL. The proxy route resolves the `video_sources` row server-side, applies the upstream Referer/User-Agent headers recorded at ingestion time, and streams the response through — so Referer enforcement and CORS restrictions never reach the browser on that fallback path, while the proxy route stays off the playback critical path (Vercel-friendly). An iframe source that fails to load within 10 seconds triggers the same `useFallback` advance to the next active source.

### VF_Source_Service — VF/VOSTFR source pipeline

Feature-flagged (`VF_SOURCES_ENABLED=false` by default). Runs only on the server (API routes / Studio sync), never from the browser.

```
Admin triggers sync (Studio) or scheduled job
  → load anime.tenrai_id (MAL ID)
  → check provider_mappings for stored (anime, season, provider) row
      → hit: reuse provider/season slugs and language categories (no re-scrape)
      → miss: Zero_Mapper /map + /animesama/map/:id → persist Provider_Mapping
  → for each Season and each language category (vf, vostfr):
      → /animesama/servers/:id/:episode (season + category sub|dub)
          → serverType (sibnet/vidmoly/sendvid/smoothpre…) + embeddable player URL
          → iframe mode (VF_INGESTION_MODE=iframe, the default):
              ingest the embed URL as source_type='iframe',
              needs_proxy=false, iframe_authorised=true
      → streams mode (VF_INGESTION_MODE=streams) or iframe fallback
          → /animesama/hls/:id/:episode → direct .m3u8/.mp4 URLs + required headers
              → mark needs_proxy=true when Referer/UA or CORS is required
      → fallback provider (AnimeSamaApi) on error or empty result
  → ingest.ts: for each (episode, url) pair
      → skip if (episode_id, url) already exists
      → map category to language label ('vf' | 'vostfr')
      → assign priority from VF_LANGUAGE_PREFERENCE:
            preferred language → 'primary'/'secondary'
            other language     → 'external'/'fallback'
      → iframe rows: source_type='iframe', needs_proxy=false, iframe_authorised=true
      → mp4/hls fallback rows: source_type from the stream URL; needs_proxy=true only
        when the provider reports Referer/UA or CORS requirements
      → insert only while the episode has fewer than 4 sources
        (cap spans the mixed iframe/mp4/hls row set)
      → set active = true
  → write sync outcome (ok / no_sources / error) to provider_mappings.status
  → write audit_logs entry (admin, anime, outcome, UTC timestamp)
```

Zero-Mapper VF streams rarely have official redistribution authorisation; ingestion marks these rows with their provider name so YORU Studio can surface their unofficial origin, and the whole pipeline can be disabled with the feature flag (Requirement 19.2, 19.12). Iframe rows are recorded with `iframe_authorised=true` at sync time so the Studio review step (Requirement 19.10) can deactivate any source, consistent with the iframe-authorisation stance of Requirement 13.3.


### Watch-progress autosave

`useProgress` registers a `timeupdate` listener on the `<video>` element. It uses `useRef` to track the last-saved timestamp and fires a debounced POST to `/api/watch-progress` every 15 seconds of real playback time. If the POST fails it queues one retry after 5 seconds and logs the error to the client-side error logger, without pausing playback.

---

## Error Handling

| Scenario | Behaviour |
|---|---|
| Tenrai 4xx/5xx | `CatalogueService` returns `{ error: { status, message } }`; page renders error UI without stack trace |
| Tenrai network timeout | Same as above; Next.js `fetch` default AbortSignal applied |
| HLS fatal error | `useFallback` switches to next source; after all sources exhausted, player shows "content unavailable" message |
| Supabase write failure (progress) | One retry after 5 s; failure logged via client error logger |
| Auth session expired | Middleware redirects to `/login?redirect=<original-path>` |
| Admin mutation validation failure | Zod schema validation in API route returns `422` with field-level errors; client form preserves state |
| Image load failure | `onError` replaces `<img>` src with styled SVG placeholder |
| Client JS error | Global `window.onerror` + `unhandledrejection` handler sends to centralised logger; no stack trace shown to user |
| VF Provider lookup failure/timeout | `VF_Source_Service` records `status='error'` on the mapping, ingests nothing, surfaces "no VF sources" in Studio sync results |
| VF Provider returns no VF sources | Mapping recorded with `status='no_sources'`; playback continues on existing sources (VOSTFR first); no fabricated `video_sources` rows |
| Upstream stream rejects proxied request | `/api/stream/[vid]` relays upstream status unchanged; `useFallback` advances to the next active source |
| Embed iframe fails to load within 10 s | `useFallback` advances to the next active source (Requirement 5.9); iframe sources never request `/api/stream/[vid]` |

### Error Boundaries

Each major page section (player, episode list, related works, library) is wrapped in a React Error Boundary so a component failure does not collapse the entire page (Requirement 16.3).

---

## Testing Strategy

### Dual approach

Unit tests cover service logic and player mechanics. Property-based tests cover data correctness invariants. Integration tests cover auth flows and Studio CRUD.

### Unit Tests

**API_Client** (`lib/tenrai/client.test.ts`):
- Successful response returns parsed JSON
- 429/503 from Tenrai returns structured error object
- Network failure returns structured error object
- Rate limiter delays the 61st request until a new window opens
- Concurrent identical requests are deduplicated to a single outbound call

**Filter_Service / Search_Service** (`lib/tenrai/filters.test.ts`, `search.test.ts`):
- Filtering by genre, year, and status each return only matching items
- Combining two filters applies AND semantics
- Sorting by `title`, `popularity`, and `rating` produces the correct order
- Search matching works for French, English, and Japanese title fields
- A query matching no entries returns an empty array

**YORU Player** (`lib/player/useHls.test.ts`):
- `hls.destroy()` is called on unmount (verified with a spy)
- Fallback source switch fires within 10 s of a fatal HLS error
- `useFallback` advances `sourceIndex` on each failure and stops at the last source

**VF_Source_Service** (`lib/vfsources/*.test.ts`):
- Mapping cache: a stored `provider_mappings` row suppresses outbound Provider HTTP calls for the same anime/season
- Ingestion respects the 4-sources-per-episode cap (a 5th insert is skipped, not error-thrown)
- Duplicate `(episode_id, url)` ingestion is idempotent (single row)
- Priority assignment follows `VF_LANGUAGE_PREFERENCE` (vf-preferred → VF sources outrank VOSTFR)
- Embed ingestion: servers-endpoint embed URLs produce rows with `source_type='iframe'`, `iframe_authorised=true`, and `needs_proxy=false`; mp4/hls fallback rows keep `needs_proxy=true` only when headers/CORS are required
- Feature flag off → sync route returns 404/`feature_disabled` and performs no Provider call
- Source_Proxy relays upstream status, content-type, content-length, and body bytes unchanged on the mp4/hls fallback path (mocked upstream)

### Property-Based Tests

Property-based testing is applicable here because the core catalogue pipeline involves a parse → transform → serialise flow over structured API data (Requirement 18.6). The library of choice is **fast-check** (MIT licence, works in Node/Jest).

Each property test runs a minimum of **100 iterations**.

Tag format: `// Feature: yoru-anime-platform, Property N: <text>`

See the Correctness Properties section below for the full property list.

### Integration Tests

**Auth flows** (`tests/integration/auth.test.ts`):
- Registration with new email creates a `profiles` row
- Registration with duplicate email returns error
- Sign-in with valid credentials returns session
- Password reset sends email within timeout
- Sign-out invalidates session
- Expired session redirects to login with `redirect` parameter

**YORU Studio CRUD** (`tests/integration/studio.test.ts`):
- Admin can create, read, update, and delete an anime
- Deleting an anime cascades to seasons, episodes, video sources
- Non-admin request to Studio routes returns 403
- All mutations produce an `audit_logs` row

---

## Correctness Properties

*A property is a characteristic or behavior that should hold true across all valid executions of a system — essentially, a formal statement about what the system should do. Properties serve as the bridge between human-readable specifications and machine-verifiable correctness guarantees.*

### Property 1: Anime serialisation round-trip

*For any* valid `TenraiAnime` object produced by the API_Client, parsing the raw JSON response and then serialising it back to JSON and parsing again SHALL produce an object deeply equal to the first parse result.

**Validates: Requirements 18.6**

---

### Property 2: Search results contain the query term

*For any* non-empty search query of at least 2 characters and any catalogue dataset, every result returned by the Search_Service SHALL match the query in at least one of the French, English, or Japanese title fields (case-insensitive).

**Validates: Requirements 2.1, 2.2**

---

### Property 3: Filter AND semantics

*For any* combination of genre filter, year filter, and status filter applied simultaneously, every anime in the returned result set SHALL satisfy all applied filters — no result may satisfy only a subset.

**Validates: Requirements 2.4, 2.6**

---

### Property 4: Pagination coverage

*For any* catalogue query whose total result count is N and page size is P, iterating through all pages (1 … ⌈N/P⌉) and collecting all items SHALL yield exactly N distinct anime entries — no duplicates, no omissions.

**Validates: Requirements 1.6, 1.7**

---

### Property 5: Watch-history upsert idempotence

*For any* `(user_id, episode_id, timestamp_sec)` triple, calling the watch-progress endpoint twice with the same triple SHALL result in exactly one row in `watch_history` with the most recently supplied timestamp — no duplicate rows.

**Validates: Requirements 6.1, 6.3, 6.4**

---

### Property 6: Watchlist status uniqueness

*For any* user and any anime, adding that anime to the Library with any sequence of status values SHALL result in exactly one row in `watchlist` for that `(user_id, anime_id)` pair, holding the last-applied status.

**Validates: Requirements 9.2, 9.3**

---

### Property 7: Video source priority order preserved

*For any* episode with N active video sources, the YORU Player SHALL attempt them in ascending priority order (primary → secondary → external → fallback) and SHALL never skip an active source that has not yet been tried.

**Validates: Requirements 5.9, 13.4**

---

### Property 8: Filter reset restores full catalogue

*For any* catalogue state with active filters, applying a reset SHALL yield a result set that is a superset of the filtered result set (all previously filtered items reappear).

**Validates: Requirements 2.7**

---

### Property 9: Rate-limiter delays the 61st request

*For any* burst of more than 60 requests fired within a single 60-second window, the 61st request (and beyond) SHALL be delayed by the API_Client and not dispatched until a new token is available — no request is silently dropped.

**Validates: Requirements 1.5**

---

### Property 10: Concurrent identical requests deduplicate to one outbound call

*For any* number N ≥ 2 of concurrent requests for the same URL and parameters fired within the same cache window, the API_Client SHALL issue exactly one outbound HTTP request to Tenrai and return the same response to all N callers.

**Validates: Requirements 1.4**

---

### Property 11: HLS instance destroyed on unmount

*For any* episode mounted in the YORU Player that uses an HLS source, navigating away from the episode page SHALL result in `hls.destroy()` being called exactly once, with no residual event listeners remaining on the `<video>` element.

**Validates: Requirements 5.11, 16.2**

---

### Property 12: Watch-progress autosave fires at correct intervals

*For any* episode of duration D seconds played continuously, the YORU Player SHALL fire exactly ⌊D / 15⌋ autosave calls to `/api/watch-progress` (one per complete 15-second interval), each carrying the episode ID, season ID, anime ID, and the current timestamp.

**Validates: Requirements 6.1, 6.3**

---

### Property 13: Provider mapping persistence prevents re-scraping

*For any* Anime whose Provider mapping has been persisted, any subsequent sync run SHALL issue zero outbound HTTP requests to the Provider for that Anime/Season while the stored mapping remains valid — cached mappings are reused, never re-scraped.

**Validates: Requirements 19.3**

---

### Property 14: VF source ingestion preserves schema invariants

*For any* sequence of VF/VOSTFR ingestion operations, the resulting `video_sources` table SHALL satisfy: (a) at most 4 active-or-inactive rows per episode, (b) no duplicate `(episode_id, url)` pairs, (c) every ingested row's language is exactly `vf` or `vostfr`, and (d) whenever the language preference is `vf`, each VF row for an episode holds strictly higher priority than every VOSTFR row for that episode (and symmetrically for `vostfr`).

**Validates: Requirements 19.4, 19.5, 19.6, 13.2**

---

### Property 15: Source_Proxy passthrough preserves stream content

*For any* upstream stream response relayed through the Source_Proxy, the response received by the client SHALL have the same content-type, the same content-length (byte count), and a body byte-for-byte equal to the upstream body — the proxy alters nothing but transport headers.

**Validates: Requirements 19.7, 19.8**


---
