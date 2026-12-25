# Requirements Document

## Introduction

Ce document couvre le système de contrôle d'accès et de gestion des utilisateurs pour la plateforme YORU (site d'anime Next.js + Supabase). La plateforme dispose déjà d'une authentification Supabase, d'une table `profiles` avec un champ `role` ('user' | 'admin'), d'un middleware de protection de routes, et d'un studio admin basique.

La fonctionnalité à ajouter comprend :
1. **Accès protégé aux vidéos** — tout visiteur non connecté est bloqué à l'accès aux lecteurs vidéo.
2. **Approbation de compte par l'administrateur** — les nouveaux comptes sont en attente (statut `pending`) jusqu'à approbation explicite de l'admin. Les comptes refusés sont rejetés et ne peuvent pas accéder au contenu.
3. **Panneau admin de gestion des utilisateurs** — l'admin dispose d'une interface pour approuver, refuser, désactiver et gérer les comptes.
4. **Compatibilité Vercel** — toute la logique fonctionne dans l'environnement serverless Vercel via Next.js App Router et les API Routes.

## Glossary

- **Platform** : La plateforme web YORU (Next.js App Router, Supabase, Vercel).
- **Visitor** : Toute personne accédant au site sans session Supabase active.
- **User** : Personne disposant d'un compte Supabase Auth avec un profil dans la table `profiles`.
- **Pending_User** : Utilisateur dont le profil a `account_status = 'pending'` — créé mais pas encore approuvé.
- **Approved_User** : Utilisateur dont le profil a `account_status = 'approved'` — peut accéder aux vidéos.
- **Rejected_User** : Utilisateur dont le profil a `account_status = 'rejected'` — accès refusé définitivement.
- **Admin** : Utilisateur dont le profil a `role = 'admin'` — accès complet au Studio et aux fonctions de gestion.
- **Middleware** : Le fichier `src/middleware.ts` de Next.js qui s'exécute sur chaque requête Edge.
- **Admin_Panel** : Section `/studio/users` du YORU Studio réservée à l'Admin.
- **Video_Player** : Pages de visionnage d'épisodes sous `/anime/[id]/episode/[ep]` et `/anime/[id]/season/[sid]/episode/[eid]`.
- **Account_Status** : Champ ajouté à la table `profiles` : `'pending'` | `'approved'` | `'rejected'`.
- **API_Route** : Route Next.js sous `/api/` qui s'exécute côté serveur (serverless sur Vercel).

---

## Requirements

### Requirement 1 : Blocage d'accès aux vidéos pour les visiteurs non connectés

**User Story:** As a site owner, I want unauthenticated visitors to be blocked from watching videos, so that only registered and approved members can access the content.

#### Acceptance Criteria

1. WHEN a Visitor navigates to a Video_Player URL, THE Middleware SHALL redirect the Visitor to `/login?redirect=<original_url>`.
2. WHEN a Visitor navigates to any route under `/anime/[id]/episode/` or `/anime/[id]/season/`, THE Middleware SHALL redirect the Visitor to `/login?redirect=<original_url>`.
3. THE Platform SHALL preserve the original destination URL as a `redirect` query parameter so the User is returned to the intended page after login.
4. WHEN an Approved_User accesses a Video_Player URL, THE Middleware SHALL allow the request to proceed without redirection.

---

### Requirement 2 : Statut de compte en attente après inscription

**User Story:** As a site owner, I want new accounts to require my approval before accessing content, so that I control who joins the platform.

#### Acceptance Criteria

1. WHEN a new User completes registration, THE Platform SHALL set `account_status = 'pending'` on the newly created profile row in the `profiles` table.
2. THE Platform SHALL update the `handle_new_user` database trigger to assign `account_status = 'pending'` as the default value for all newly created profiles.
3. WHEN a Pending_User logs in successfully, THE Middleware SHALL redirect the Pending_User to a `/pending-approval` page instead of allowing access to protected content.
4. THE `/pending-approval` page SHALL display a message informing the Pending_User that their account is awaiting admin review and that they cannot access videos until approved.
5. WHEN a Pending_User attempts to access a Video_Player URL directly, THE Middleware SHALL redirect the Pending_User to `/pending-approval`.
6. IF a Pending_User's session token is valid but `account_status = 'pending'`, THEN THE Middleware SHALL treat the Pending_User as unauthorized for all protected routes except `/pending-approval` and `/login`.

---

### Requirement 3 : Approbation et refus de compte par l'administrateur

**User Story:** As an Admin, I want to approve or reject pending account requests, so that I control membership on the platform.

#### Acceptance Criteria

1. WHEN the Admin accesses the Admin_Panel at `/studio/users`, THE Admin_Panel SHALL display the list of Pending_Users with their username and registration date.
2. WHEN the Admin clicks "Approuver" for a Pending_User, THE Admin_Panel SHALL call the approval API_Route which sets `account_status = 'approved'` on that user's profile.
3. WHEN the Admin clicks "Refuser" for a Pending_User, THE Admin_Panel SHALL call the rejection API_Route which sets `account_status = 'rejected'` on that user's profile.
4. WHEN a profile's `account_status` is set to `'approved'`, THE Platform SHALL allow that user to access Video_Player pages on their next authenticated request.
5. WHEN a profile's `account_status` is set to `'rejected'`, THE Platform SHALL permanently block that user from accessing protected content and redirect them to a `/rejected` page.
6. THE approval and rejection API_Routes SHALL require the caller to have `role = 'admin'`; IF the caller is not an Admin, THEN THE API_Route SHALL return HTTP 403.

---

### Requirement 4 : Gestion des utilisateurs dans le panneau admin

**User Story:** As an Admin, I want a complete user management interface, so that I can oversee and control all accounts on the platform.

#### Acceptance Criteria

1. THE Admin_Panel SHALL display all User accounts grouped by `account_status` : pending first, then approved, then rejected.
2. THE Admin_Panel SHALL show for each User : username, `account_status`, `role`, and `created_at`.
3. WHEN the Admin updates a User's `role` to `'admin'`, THE API_Route SHALL set `role = 'admin'` on that user's profile and log the change to the `audit_logs` table.
4. WHEN the Admin deactivates a User by setting `is_active = false`, THE Platform SHALL prevent that User from accessing any protected route and redirect them to a dedicated page.
5. THE Admin_Panel SHALL provide a text search field that filters the displayed user list by username.
6. WHEN the Admin performs any write operation (approve, reject, role change, deactivate), THE Platform SHALL record an entry in the `audit_logs` table with `admin_id`, `table_name = 'profiles'`, `action`, `row_id`, and a payload containing the changed fields.

---

### Requirement 5 : Pages d'état de compte pour les utilisateurs bloqués

**User Story:** As a User with a non-approved account, I want to see a clear explanation of my account status, so that I understand why I cannot access videos and what to expect.

#### Acceptance Criteria

1. THE Platform SHALL provide a `/pending-approval` page that displays a message indicating the account is under review.
2. THE Platform SHALL provide a `/rejected` page that displays a message indicating the account request was denied.
3. WHEN a Rejected_User accesses any protected route, THE Middleware SHALL redirect the Rejected_User to `/rejected`.
4. WHEN an inactive User (is_active = false) accesses any protected route, THE Middleware SHALL redirect the inactive User to a `/suspended` page.
5. THE `/pending-approval`, `/rejected`, and `/suspended` pages SHALL be accessible without authentication (not protected by Middleware redirects).
6. EACH status page SHALL provide a link back to the homepage and display the YORU branding.

---

### Requirement 6 : Compatibilité Vercel et Edge Runtime

**User Story:** As a developer, I want all authentication and access control logic to work correctly on Vercel, so that the deployed site behaves identically to the local development environment.

#### Acceptance Criteria

1. THE Middleware SHALL use only Edge-compatible APIs (no Node.js-only modules) to remain compatible with Vercel Edge Runtime.
2. WHEN the Middleware checks `account_status`, THE Middleware SHALL retrieve the value from the Supabase JWT custom claims or from a lightweight server-side lookup using `@supabase/ssr`, to avoid blocking Edge execution with heavy database queries.
3. THE Platform SHALL expose a `/api/admin/users` API_Route that runs as a standard Vercel Serverless Function (not Edge) to allow full Supabase server-side operations.
4. THE Platform SHALL expose `/api/admin/users/[id]/approve` and `/api/admin/users/[id]/reject` API_Routes that run as Vercel Serverless Functions and require Admin authentication.
5. IF `NEXT_PUBLIC_SUPABASE_URL` or `NEXT_PUBLIC_SUPABASE_ANON_KEY` environment variables are absent at build time, THEN THE Platform SHALL throw a build-time error with a descriptive message.

---

### Requirement 7 : Mise à jour du schéma de base de données

**User Story:** As a developer, I want the database schema updated to support the new access control states, so that all account status information is stored reliably.

#### Acceptance Criteria

1. THE Platform SHALL add an `account_status` column of type `text` with a `CHECK` constraint allowing only `'pending'`, `'approved'`, `'rejected'` to the `profiles` table via a new Supabase migration file.
2. THE Platform SHALL set the default value of `account_status` to `'pending'` for all new rows inserted into `profiles`.
3. THE Platform SHALL add an index on `profiles(account_status)` to allow efficient filtering of pending accounts.
4. THE Platform SHALL update the `get_my_role()` SECURITY DEFINER function to also return `account_status` or provide a companion `get_my_account_status()` function, allowing Middleware to query the status without RLS recursion.
5. THE Platform SHALL add an RLS policy on `profiles` that allows the Admin to update `account_status` for any profile row.
6. FOR ALL existing profiles with no `account_status` value at migration time, THE migration SHALL set `account_status = 'approved'` to avoid locking out existing users.
