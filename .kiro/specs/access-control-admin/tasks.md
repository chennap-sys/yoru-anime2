# Implementation Plan

- [x] 1. Migration SQL — ajout account_status
  - Créer `supabase/migrations/006_account_status.sql`
  - Ajouter colonne `account_status text NOT NULL DEFAULT 'pending' CHECK (account_status IN ('pending','approved','rejected'))` à `profiles`
  - Backfill : `UPDATE profiles SET account_status = 'approved' WHERE account_status IS NULL`
  - Ajouter index `idx_profiles_account_status` sur `profiles(account_status)`
  - Mettre à jour le trigger `handle_new_user` pour inclure `account_status = 'pending'` dans l'INSERT
  - Créer la fonction `get_my_account_status()` SECURITY DEFINER
  - Ajouter RLS policy permettant à l'admin de mettre à jour `account_status`
  - _Requirements: 7.1, 7.2, 7.3, 7.4, 7.5, 7.6_

- [x] 2. Client service role Supabase
  - Créer `src/lib/supabase/admin.ts` avec `createServiceRoleClient()`
  - _Requirements: 6.3_

- [x] 3. Mise à jour du middleware
  - Modifier `src/middleware.ts` pour :
    - Appeler `get_my_account_status()` via RPC après `getUser()`
    - Rediriger les visiteurs non-authentifiés vers `/login?redirect=<url>` pour routes vidéo
    - Rediriger les `pending` vers `/pending-approval`
    - Rediriger les `rejected` vers `/rejected`
    - Rediriger les `is_active = false` vers `/suspended`
    - Exclure `/pending-approval`, `/rejected`, `/suspended` des redirections
    - Protéger les routes `/anime/[id]/episode/*` et `/anime/[id]/season/*`
  - _Requirements: 1.1, 1.2, 1.3, 1.4, 2.3, 2.5, 2.6, 5.3, 5.4, 5.5, 6.1, 6.2_

- [x] 4. Pages de statut de compte
  - Créer `src/app/(auth)/pending-approval/page.tsx`
  - Créer `src/app/(auth)/rejected/page.tsx`
  - Créer `src/app/(auth)/suspended/page.tsx`
  - Chaque page : message explicatif, branding YORU, lien retour vers `/`
  - _Requirements: 2.4, 5.1, 5.2, 5.5, 5.6_

- [x] 5. API Route — liste des utilisateurs
  - Créer `src/app/api/admin/users/route.ts` (GET)
  - Vérifier `role = 'admin'`, sinon HTTP 403
  - Retourner tous les profils triés : pending → approved → rejected
  - _Requirements: 4.1, 4.2, 6.3_

- [x] 6. API Routes — actions admin
  - Créer `src/app/api/admin/users/[id]/approve/route.ts` (POST)
  - Créer `src/app/api/admin/users/[id]/reject/route.ts` (POST)
  - Créer `src/app/api/admin/users/[id]/deactivate/route.ts` (POST)
  - Créer `src/app/api/admin/users/[id]/promote/route.ts` (POST)
  - Chaque route : vérifier admin, mettre à jour profil, écrire audit_log
  - _Requirements: 3.2, 3.3, 3.6, 4.3, 4.4, 4.6, 6.4_

- [x] 7. Panneau admin — interface de gestion
  - Remplacer `src/app/studio/users/page.tsx` par un Server Component qui fetch les données
  - Créer `src/app/studio/users/UserManagementPanel.tsx` (Client Component)
  - Affichage groupé par statut avec badges colorés
  - Boutons d'action par ligne (Approuver, Refuser, Désactiver, Promouvoir)
  - Champ de recherche par username (filtrage côté client)
  - Feedback optimiste pendant les appels API
  - _Requirements: 3.1, 3.2, 3.3, 4.1, 4.2, 4.3, 4.4, 4.5_
