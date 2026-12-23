-- =============================================================================
-- YORU — Migration 004 : Correction de la récursion infinie dans les policies
-- =============================================================================
-- PROBLÈME : la policy "profiles_all_admin" et les policies admin sur les autres
-- tables utilisent :
--   (SELECT role FROM profiles WHERE id = auth.uid())
-- Quand cette sous-requête est évaluée sur la table `profiles` elle-même, cela
-- crée une récursion infinie (la policy interroge la table qu'elle protège).
--
-- SOLUTION : créer une fonction SECURITY DEFINER qui accède à profiles en
-- bypassant RLS, et l'utiliser dans toutes les policies admin.
-- =============================================================================

-- 1. Fonction qui retourne le rôle de l'utilisateur courant (bypass RLS)
CREATE OR REPLACE FUNCTION public.get_my_role()
RETURNS text
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT role FROM public.profiles WHERE id = auth.uid() LIMIT 1;
$$;

-- 2. Supprimer les anciennes policies récursives sur profiles
DROP POLICY IF EXISTS "profiles_all_admin" ON profiles;
DROP POLICY IF EXISTS "profiles_select_own" ON profiles;
DROP POLICY IF EXISTS "profiles_update_own" ON profiles;

-- 3. Recréer les policies profiles sans récursion
CREATE POLICY "profiles_select_own" ON profiles
  FOR SELECT TO authenticated
  USING (auth.uid() = id OR public.get_my_role() = 'admin');

CREATE POLICY "profiles_update_own" ON profiles
  FOR UPDATE TO authenticated
  USING (auth.uid() = id)
  WITH CHECK (auth.uid() = id);

CREATE POLICY "profiles_all_admin" ON profiles
  FOR ALL TO authenticated
  USING (public.get_my_role() = 'admin')
  WITH CHECK (public.get_my_role() = 'admin');

-- 4. Mettre à jour les policies admin sur les autres tables
--    (remplacer la sous-requête directe par la fonction)

-- anime
DROP POLICY IF EXISTS "anime_write_admin" ON anime;
CREATE POLICY "anime_write_admin" ON anime FOR ALL TO authenticated
  USING (public.get_my_role() = 'admin')
  WITH CHECK (public.get_my_role() = 'admin');

-- seasons
DROP POLICY IF EXISTS "seasons_write_admin" ON seasons;
CREATE POLICY "seasons_write_admin" ON seasons FOR ALL TO authenticated
  USING (public.get_my_role() = 'admin')
  WITH CHECK (public.get_my_role() = 'admin');

-- episodes
DROP POLICY IF EXISTS "episodes_write_admin" ON episodes;
CREATE POLICY "episodes_write_admin" ON episodes FOR ALL TO authenticated
  USING (public.get_my_role() = 'admin')
  WITH CHECK (public.get_my_role() = 'admin');

-- video_sources
DROP POLICY IF EXISTS "video_sources_write_admin" ON video_sources;
CREATE POLICY "video_sources_write_admin" ON video_sources FOR ALL TO authenticated
  USING (public.get_my_role() = 'admin')
  WITH CHECK (public.get_my_role() = 'admin');

-- relations
DROP POLICY IF EXISTS "relations_write_admin" ON relations;
CREATE POLICY "relations_write_admin" ON relations FOR ALL TO authenticated
  USING (public.get_my_role() = 'admin')
  WITH CHECK (public.get_my_role() = 'admin');

-- audit_logs
DROP POLICY IF EXISTS "audit_logs_select_admin" ON audit_logs;
CREATE POLICY "audit_logs_select_admin" ON audit_logs FOR SELECT TO authenticated
  USING (public.get_my_role() = 'admin');
