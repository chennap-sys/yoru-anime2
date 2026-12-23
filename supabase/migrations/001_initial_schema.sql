-- =============================================================================
-- YORU Anime Platform — Initial Schema Migration
-- =============================================================================
-- Requirements: 10.1, 10.2, 10.3, 11.5, 12.5
-- =============================================================================

-- ---------------------------------------------------------------------------
-- 1. profiles
--    Linked 1-to-1 with Supabase Auth users.
--    Automatically created on sign-up via the handle_new_user trigger below.
-- ---------------------------------------------------------------------------
CREATE TABLE profiles (
  id          uuid        PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  username    text        UNIQUE NOT NULL,            -- 3–30 chars, alphanumeric + _
  avatar_url  text,
  role        text        NOT NULL DEFAULT 'user',    -- 'user' | 'admin'
  is_active   boolean     NOT NULL DEFAULT true,
  created_at  timestamptz NOT NULL DEFAULT now(),
  updated_at  timestamptz NOT NULL DEFAULT now()
);

-- ---------------------------------------------------------------------------
-- 2. anime
--    Admin-managed supplement / override for Tenrai catalogue entries.
--    tenrai_id = MAL/Tenrai ID; NULL for original content exclusive to YORU.
-- ---------------------------------------------------------------------------
CREATE TABLE anime (
  id              serial      PRIMARY KEY,
  tenrai_id       integer     UNIQUE,                 -- MAL ID from Tenrai; NULL for originals
  title_fr        text        NOT NULL,
  title_en        text,
  title_ja        text,
  synopsis        text,
  cover_url       text        NOT NULL,
  poster_url      text        NOT NULL,
  studio          text        NOT NULL,
  release_year    integer     NOT NULL,
  status          text        NOT NULL,               -- 'ongoing' | 'finished' | 'upcoming'
  genres          text[]      NOT NULL DEFAULT '{}',
  rating          numeric(3,1),
  created_at      timestamptz NOT NULL DEFAULT now(),
  updated_at      timestamptz NOT NULL DEFAULT now(),
  created_by      uuid        REFERENCES profiles(id)
);

-- ---------------------------------------------------------------------------
-- 3. seasons
-- ---------------------------------------------------------------------------
CREATE TABLE seasons (
  id            serial      PRIMARY KEY,
  anime_id      integer     NOT NULL REFERENCES anime(id) ON DELETE CASCADE,
  season_number integer     NOT NULL,
  title         text        NOT NULL,
  cover_url     text,
  description   text,
  "order"       integer     NOT NULL DEFAULT 0,
  created_at    timestamptz NOT NULL DEFAULT now(),
  UNIQUE(anime_id, season_number)
);

-- ---------------------------------------------------------------------------
-- 4. episodes
-- ---------------------------------------------------------------------------
CREATE TABLE episodes (
  id              serial      PRIMARY KEY,
  season_id       integer     NOT NULL REFERENCES seasons(id) ON DELETE CASCADE,
  episode_number  integer     NOT NULL,
  title           text        NOT NULL,
  thumbnail_url   text,
  air_date        date,
  duration_sec    integer,
  description     text,
  created_at      timestamptz NOT NULL DEFAULT now(),
  UNIQUE(season_id, episode_number)
);

-- ---------------------------------------------------------------------------
-- 5. video_sources
--    Limit of 4 sources per episode (primary, secondary, external, fallback).
--
--    NOTE: A CHECK constraint referencing the same table via a subquery is
--    evaluated per-row in PostgreSQL and is therefore unreliable for counting
--    sibling rows — it only sees the state *before* the current INSERT
--    completes, which can allow races.  The ≤ 4 limit is therefore enforced
--    at the application layer in the Studio API route
--    (app/api/studio/video-sources/route.ts) using a SELECT COUNT(*) query
--    inside the same transaction before inserting. A trigger-based approach
--    can also be used if stricter DB-level enforcement is required.
-- ---------------------------------------------------------------------------
CREATE TABLE video_sources (
  id                serial      PRIMARY KEY,
  episode_id        integer     NOT NULL REFERENCES episodes(id) ON DELETE CASCADE,
  provider          text        NOT NULL,
  source_type       text        NOT NULL,             -- 'mp4' | 'hls' | 'iframe'
  url               text        NOT NULL,
  language          text        NOT NULL,
  priority          text        NOT NULL,             -- 'primary' | 'secondary' | 'external' | 'fallback'
  active            boolean     NOT NULL DEFAULT true,
  iframe_authorised boolean     NOT NULL DEFAULT false,  -- must be true when source_type = 'iframe'
  created_at        timestamptz NOT NULL DEFAULT now(),
  updated_at        timestamptz NOT NULL DEFAULT now()
);

-- ---------------------------------------------------------------------------
-- 6. watch_history
--    One row per (user, episode) pair; upserted on every progress autosave.
-- ---------------------------------------------------------------------------
CREATE TABLE watch_history (
  id            serial      PRIMARY KEY,
  user_id       uuid        NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
  anime_id      integer     NOT NULL,                 -- Tenrai/MAL ID
  season_id     integer     REFERENCES seasons(id) ON DELETE SET NULL,
  episode_id    integer     REFERENCES episodes(id) ON DELETE SET NULL,
  timestamp_sec integer     NOT NULL DEFAULT 0,
  updated_at    timestamptz NOT NULL DEFAULT now(),
  UNIQUE(user_id, episode_id)
);

-- ---------------------------------------------------------------------------
-- 7. watchlist
--    One row per (user, anime) pair; status updated in-place, never duplicated.
-- ---------------------------------------------------------------------------
CREATE TABLE watchlist (
  id             serial      PRIMARY KEY,
  user_id        uuid        NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
  anime_id       integer     NOT NULL,                -- Tenrai/MAL ID
  status         text        NOT NULL,                -- 'watching' | 'completed' | 'plan_to_watch' | 'on_hold' | 'dropped'
  completed_at   timestamptz,
  created_at     timestamptz NOT NULL DEFAULT now(),
  updated_at     timestamptz NOT NULL DEFAULT now(),
  UNIQUE(user_id, anime_id)
);

-- ---------------------------------------------------------------------------
-- 8. relations
--    Directed links between two anime entries (sequel, prequel, etc.)
-- ---------------------------------------------------------------------------
CREATE TABLE relations (
  id              serial  PRIMARY KEY,
  source_anime_id integer NOT NULL REFERENCES anime(id) ON DELETE CASCADE,
  target_anime_id integer NOT NULL REFERENCES anime(id) ON DELETE CASCADE,
  relation_type   text    NOT NULL,                   -- 'sequel' | 'prequel' | 'derived_film' | 'alternative'
  UNIQUE(source_anime_id, target_anime_id, relation_type)
);

-- ---------------------------------------------------------------------------
-- 9. audit_logs
--    Append-only record of every admin write operation.
--    Rows are written via the service-role client only (never direct client writes).
-- ---------------------------------------------------------------------------
CREATE TABLE audit_logs (
  id           serial      PRIMARY KEY,
  admin_id     uuid        NOT NULL REFERENCES profiles(id),
  table_name   text        NOT NULL,
  action       text        NOT NULL,                  -- 'create' | 'update' | 'delete'
  row_id       text,                                  -- stringified PK of the affected row
  payload      jsonb,                                 -- before/after snapshot (sensitive fields redacted)
  created_at   timestamptz NOT NULL DEFAULT now()
);

-- =============================================================================
-- Indexes
-- Most-queried lookup columns get a btree index to avoid sequential scans.
-- =============================================================================

-- anime: Tenrai ID look-up (already UNIQUE, so an implicit index exists, but
--        an explicit one makes EXPLAIN plans easier to read)
CREATE INDEX idx_anime_tenrai_id      ON anime(tenrai_id);

-- episodes: fetching all episodes for a season
CREATE INDEX idx_episodes_season_id   ON episodes(season_id);

-- watch_history: loading a user's full watch history
CREATE INDEX idx_watch_history_user_id ON watch_history(user_id);

-- watchlist: loading a user's library
CREATE INDEX idx_watchlist_user_id    ON watchlist(user_id);

-- =============================================================================
-- Trigger: auto-create profiles row on Auth user sign-up
-- =============================================================================

-- Function called by the trigger. Derives a default username from the email
-- prefix (everything before the '@'). The username is truncated to 30 chars
-- and suffixed with the first 4 hex digits of the user UUID to reduce collision
-- probability. The application-level profile edit flow lets users change it.
CREATE OR REPLACE FUNCTION handle_new_user()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
-- Search path hardened to prevent function search-path injection attacks
SET search_path = public
AS $$
DECLARE
  base_username text;
  final_username text;
BEGIN
  -- Derive a safe default username from the email prefix
  base_username := split_part(NEW.email, '@', 1);

  -- Truncate to 26 chars to leave room for the 4-char UUID suffix
  base_username := left(regexp_replace(base_username, '[^a-zA-Z0-9_]', '_', 'g'), 26);

  -- Append 4 hex chars from the UUID to reduce collision probability
  final_username := base_username || '_' || left(replace(NEW.id::text, '-', ''), 4);

  INSERT INTO public.profiles (id, username, role, is_active, created_at, updated_at)
  VALUES (
    NEW.id,
    final_username,
    'user',
    true,
    now(),
    now()
  );

  RETURN NEW;
END;
$$;

-- Attach the trigger to the auth.users table
CREATE OR REPLACE TRIGGER on_auth_user_created
  AFTER INSERT ON auth.users
  FOR EACH ROW
  EXECUTE FUNCTION handle_new_user();
