-- =============================================================================
-- YORU — Migration 003 : Grants PostgREST + vérifications
-- =============================================================================
-- CONTEXTE : les migrations 001/002 ont été appliquées via le SQL Editor
-- Supabase. Les tables et policies existent, mais les rôles API
-- (`anon`, `authenticated`, `service_role`) n'ont AUCUN privilège sur les
-- tables créées : chaque appel PostgREST échoue avec l'erreur 42501
-- « permission denied for table <t> ». Les policies RLS ne remplacent pas
-- les GRANT SQL : elles s'appliquent seulement si le rôle a d'abord reçu
-- le privilège table correspondant.
--
-- ACTION : exécuter ce fichier entier dans le SQL Editor Supabase.
-- Il est idempotent (GRANT / IF EXISTS / DO blocks silencieux).
-- =============================================================================

-- ---------------------------------------------------------------------------
-- 1. Privilèges tables pour les trois rôles API
--    anon          : SELECT seulement (catalogue public)
--    authenticated : SELECT partout + INSERT/UPDATE/DELETE sur les tables
--                   Own-data (policies RLS restreignent réellement l'accès)
--    service_role  : TOUS les privilèges (bypass RLS)
-- ---------------------------------------------------------------------------
GRANT USAGE ON SCHEMA public TO anon, authenticated, service_role;

GRANT SELECT ON ALL TABLES IN SCHEMA public TO anon;

GRANT SELECT ON ALL TABLES IN SCHEMA public TO authenticated;
GRANT INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO authenticated;

GRANT ALL ON ALL TABLES IN SCHEMA public TO service_role;

-- ---------------------------------------------------------------------------
-- 2. Séquences : les rôles insérant des lignes doivent pouvoir appeler
--    nextval() sur les séquences SERIAL (anime, seasons, episodes, ...).
-- ---------------------------------------------------------------------------
GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO authenticated, service_role;

-- ---------------------------------------------------------------------------
-- 3. Default privileges : toute table créée ultérieurement (par le rôle
--    exécutant ce script, typiquement `postgres`) héritera des mêmes GRANT,
--    pour que ce problème ne se reproduise pas lors des prochaines migrations.
--    NB : les tables créées par un AUTRE rôle nécessiteront des GRANT explicites.
-- ---------------------------------------------------------------------------
ALTER DEFAULT PRIVILEGES IN SCHEMA public
  GRANT SELECT ON TABLES TO anon;
ALTER DEFAULT PRIVILEGES IN SCHEMA public
  GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO authenticated;
ALTER DEFAULT PRIVILEGES IN SCHEMA public
  GRANT ALL ON TABLES TO service_role;
ALTER DEFAULT PRIVILEGES IN SCHEMA public
  GRANT USAGE, SELECT ON SEQUENCES TO authenticated, service_role;

-- Idem pour le rôle postgres (cas des scripts exécutés via pgbouncer/postgres)
ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public
  GRANT SELECT ON TABLES TO anon;
ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public
  GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO authenticated;
ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public
  GRANT ALL ON TABLES TO service_role;
ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public
  GRANT USAGE, SELECT ON SEQUENCES TO authenticated, service_role;

-- =============================================================================
-- VÉRIFICATIONS À LANCER DANS LE SQL EDITOR APRÈS EXÉCUTION
-- (chaque requête doit lister les 9 tables / objets attendus)
-- =============================================================================

-- V1. Les 9 tables existent en public :
--   select table_name from information_schema.tables
--     where table_schema = 'public' and table_type = 'BASE TABLE'
--     order by table_name;
--   Attendus : anime, audit_logs, episodes, profiles, relations, seasons,
--              video_sources, watch_history, watchlist

-- V2. Le trigger handle_new_user est bien attaché à auth.users :
--   select tgname, tgrelid::regclass, tgenabled
--     from pg_trigger
--     where tgname = 'on_auth_user_created' and not tgisinternal;

-- V3. La fonction existe :
--   select proname, proconfig from pg_proc
--     where proname = 'handle_new_user' and pronamespace = 'public'::regnamespace;

-- V4. RLS activée sur les 9 tables :
--   select tablename, rowsecurity from pg_tables
--     where schemaname = 'public' and rowsecurity = true
--     order by tablename;

-- V5. Les 15 policies de la migration 002 existent :
--   select schemaname, tablename, policyname from pg_policies
--     where schemaname = 'public' order by tablename, policyname;

-- V6. Les GRANT sont désormais visibles :
--   select grantee, table_name, privilege_type
--     from information_schema.role_table_grants
--     where table_schema = 'public'
--       and grantee in ('anon','authenticated','service_role')
--     order by table_name, grantee, privilege_type;
