-- =============================================================================
-- YORU — Migration 005 : VF/VOSTFR provider mappings + video_sources additions
-- =============================================================================
-- Requirements: 19.3, 19.6
-- =============================================================================
-- 1. provider_mappings : persiste le résultat de la résolution Provider par
--    Anime/Saison pour qu'une nouvelle synchro réutilise les slugs stockés
--    au lieu de re-scrapér le Provider (Requirement 19.3).
-- 2. video_sources : ajout des colonnes needs_proxy / iframe_authorised et
--    de la contrainte d'unicité (episode_id, url) pour une ingestion VF
--    idempotente (Requirement 19.6).
-- Idempotent : CREATE TABLE IF NOT EXISTS / ADD COLUMN IF NOT EXISTS /
-- contrainte ajoutée dans un bloc DO gardé par IF NOT EXISTS.
-- =============================================================================

-- ---------------------------------------------------------------------------
-- 1. Table provider_mappings
--    season_id est NULL pour les films/OAVs sans saison côté Provider.
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS provider_mappings (
  id                   serial      PRIMARY KEY,
  anime_id             integer     NOT NULL REFERENCES anime(id) ON DELETE CASCADE,
  season_id            integer     REFERENCES seasons(id) ON DELETE CASCADE,
  provider             text        NOT NULL,               -- 'zero-mapper-animesama' | 'animesama-api'
  provider_anime_slug  text        NOT NULL,               -- slug de l'œuvre mappée côté Provider
  season_slug          text,                               -- slug de saison Provider (NULL pour films/OAVs)
  language_categories  text[]      NOT NULL DEFAULT '{}',  -- e.g. '{"vostfr","vf"}'
  last_synced_at       timestamptz,
  status               text        NOT NULL DEFAULT 'ok' CHECK (status IN ('ok', 'no_sources', 'error')),
  created_at           timestamptz NOT NULL DEFAULT now(),
  updated_at           timestamptz NOT NULL DEFAULT now()
);

-- Contrainte d'unicité (anime, saison, provider).
-- PROBLÈME : PostgreSQL traite les NULL comme distincts dans un UNIQUE
-- classique : deux lignes (anime=1, season=NULL, provider='x') coexisteraient,
-- ce qui casserait la réutilisation du cache de mapping (Requirement 19.3).
-- CHOIX RETENU : index unique "coalescé" — remplacer season_id NULL par 0
-- (les serials commencent à 1, donc 0 ne collide jamais avec une vraie saison).
-- Cette forme est valide sur toutes les versions de PostgreSQL, contrairement
-- à `UNIQUE NULLS NOT DISTINCT` (PG15+ seulement, indisponible sur les
-- projets Supabase antérieurs à PG15).
CREATE UNIQUE INDEX IF NOT EXISTS uq_provider_mappings_anime_season_provider
  ON provider_mappings (anime_id, COALESCE(season_id, 0), provider);

-- Index de recherche : mappings d'un anime donné (routes Studio
-- /api/studio/anime/[id]/mappings), et jointures sur seasons lors de
-- la résolution par saison.
CREATE INDEX IF NOT EXISTS idx_provider_mappings_anime_id
  ON provider_mappings (anime_id);
CREATE INDEX IF NOT EXISTS idx_provider_mappings_season_id
  ON provider_mappings (season_id);

-- ---------------------------------------------------------------------------
-- 2. video_sources : colonnes de la voie VF/VOSTFR
--    needs_proxy est absent de la migration 001 → ajouté ici.
--    iframe_authorised existe déjà en 001 ; le IF NOT EXISTS rend l'ajout
--    inoffensif sur une base déjà à jour.
-- ---------------------------------------------------------------------------
ALTER TABLE video_sources ADD COLUMN IF NOT EXISTS needs_proxy boolean NOT NULL DEFAULT false;
ALTER TABLE video_sources ADD COLUMN IF NOT EXISTS iframe_authorised boolean NOT NULL DEFAULT false;

-- Contrainte d'unicité (episode_id, url) : une double ingestion de la même
-- source Provider pour le même épisode ne crée jamais de doublon
-- (Requirement 19.6). Gardée par IF NOT EXISTS pour l'idempotence.
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
     WHERE conname = 'unique_episode_url'
       AND conrelid = 'public.video_sources'::regclass
  ) THEN
    ALTER TABLE public.video_sources
      ADD CONSTRAINT unique_episode_url UNIQUE (episode_id, url);
  END IF;
END;
$$;

-- ---------------------------------------------------------------------------
-- 3. RLS sur provider_mappings
--    Lecture publique (comme video_sources), écriture réservée aux admins.
--    Le contrôle de rôle utilise public.get_my_role() (SECURITY DEFINER),
--    forme anti-récursion introduite par la migration 004.
-- ---------------------------------------------------------------------------
ALTER TABLE provider_mappings ENABLE ROW LEVEL SECURITY;

CREATE POLICY "provider_mappings_select_public" ON provider_mappings
  FOR SELECT USING (true);

CREATE POLICY "provider_mappings_write_admin" ON provider_mappings
  FOR ALL TO authenticated
  USING (public.get_my_role() = 'admin')
  WITH CHECK (public.get_my_role() = 'admin');

-- ---------------------------------------------------------------------------
-- 4. Grants (même convention que la migration 003)
--    anon : SELECT seulement ; authenticated : SELECT + écritures (les
--    policies RLS restreignent réellement l'accès) ; service_role : tout.
--    Les ALTER DEFAULT PRIVILEGES de 003 ne s'appliquent qu'aux objets créés
--    par le même rôle : des GRANT explicites garantissent le comportement.
-- ---------------------------------------------------------------------------
GRANT SELECT ON provider_mappings TO anon;

GRANT SELECT, INSERT, UPDATE, DELETE ON provider_mappings TO authenticated;

GRANT ALL ON provider_mappings TO service_role;

-- Séquence SERIAL : nextval() requis pour les rôles insérant des lignes.
GRANT USAGE, SELECT ON SEQUENCE provider_mappings_id_seq TO authenticated, service_role;

-- =============================================================================
-- VÉRIFICATIONS À LANCER DANS LE SQL EDITOR APRÈS EXÉCUTION
-- =============================================================================

-- V1. La table provider_mappings existe :
--   select table_name from information_schema.tables
--     where table_schema = 'public' and table_type = 'BASE TABLE'
--       and table_name = 'provider_mappings';

-- V2. Les colonnes video_sources sont en place :
--   select column_name from information_schema.columns
--     where table_schema = 'public' and table_name = 'video_sources'
--       and column_name in ('needs_proxy', 'iframe_authorised');

-- V3. La contrainte unique_episode_url existe :
--   select conname from pg_constraint
--     where conname = 'unique_episode_url'
--       and conrelid = 'public.video_sources'::regclass;

-- V4. RLS activée et policies présentes :
--   select tablename, policyname from pg_policies
--     where schemaname = 'public' and tablename = 'provider_mappings';
-- =============================================================================
