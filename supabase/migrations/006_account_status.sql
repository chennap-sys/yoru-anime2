-- =============================================================================
-- YORU — Migration 006 : Ajout de account_status sur profiles
-- =============================================================================
-- Ajoute un champ account_status ('pending' | 'approved' | 'rejected') qui
-- permet à l'admin de valider ou refuser chaque compte avant qu'il puisse
-- accéder au contenu vidéo.
--
-- S'applique après 005_vf_provider_sources.sql.
-- =============================================================================


-- -----------------------------------------------------------------------------
-- 1. Ajout de la colonne account_status
--    IF NOT EXISTS rend la migration idempotente.
-- -----------------------------------------------------------------------------
ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS account_status text NOT NULL DEFAULT 'pending'
    CHECK (account_status IN ('pending', 'approved', 'rejected'));


-- -----------------------------------------------------------------------------
-- 2. Backfill : tous les profils existants passent à 'approved'
--    Les utilisateurs déjà inscrits ne doivent pas être bloqués par la
--    validation — seuls les nouveaux comptes créés après cette migration
--    démarrent en 'pending'.
-- -----------------------------------------------------------------------------
UPDATE public.profiles
  SET account_status = 'approved'
  WHERE account_status = 'pending';


-- -----------------------------------------------------------------------------
-- 3. Index btree pour les filtres par statut (panneau admin, middleware)
-- -----------------------------------------------------------------------------
CREATE INDEX IF NOT EXISTS idx_profiles_account_status
  ON public.profiles(account_status);


-- -----------------------------------------------------------------------------
-- 4. Mise à jour du trigger handle_new_user
--    Les nouveaux inscrits reçoivent account_status = 'pending' explicitement.
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION handle_new_user()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  base_username  text;
  final_username text;
BEGIN
  -- Dériver un username par défaut depuis le préfixe de l'email
  base_username := split_part(NEW.email, '@', 1);

  -- Nettoyer et tronquer à 26 chars pour laisser de la place au suffixe UUID
  base_username := left(regexp_replace(base_username, '[^a-zA-Z0-9_]', '_', 'g'), 26);

  -- Suffixe de 4 hex chars pour réduire les collisions
  final_username := base_username || '_' || left(replace(NEW.id::text, '-', ''), 4);

  INSERT INTO public.profiles (id, username, role, is_active, account_status, created_at, updated_at)
  VALUES (
    NEW.id,
    final_username,
    'user',
    true,
    'pending',   -- nouveau compte : en attente de validation admin
    now(),
    now()
  );

  RETURN NEW;
END;
$$;


-- -----------------------------------------------------------------------------
-- 5. Fonction companion get_my_account_status()
--    Même pattern que get_my_role() : SECURITY DEFINER pour bypasser RLS et
--    éviter toute récursion lors de l'appel depuis le middleware.
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.get_my_account_status()
RETURNS text
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT account_status FROM public.profiles WHERE id = auth.uid() LIMIT 1;
$$;


-- -----------------------------------------------------------------------------
-- 6. RLS policy : l'admin peut mettre à jour account_status
--    La policy existante "profiles_all_admin" (migration 004) couvre déjà
--    l'opération FOR ALL, ce qui inclut UPDATE. On ajoute ici une policy
--    dédiée et explicite pour le champ account_status afin de documenter
--    l'intention et de rester robuste si profiles_all_admin est supprimée.
-- -----------------------------------------------------------------------------
DROP POLICY IF EXISTS "profiles_update_account_status_admin" ON public.profiles;

CREATE POLICY "profiles_update_account_status_admin" ON public.profiles
  FOR UPDATE TO authenticated
  USING (public.get_my_role() = 'admin')
  WITH CHECK (public.get_my_role() = 'admin');
