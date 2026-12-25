# Design Document — Access Control & Admin Panel

## Overview

Ce document décrit l'architecture technique pour le système de contrôle d'accès et de gestion des utilisateurs de YORU. L'implémentation s'appuie sur les patterns déjà en place : `@supabase/ssr`, `createServerClient`, `get_my_role()` SECURITY DEFINER, et le middleware Next.js Edge.

---

## Architecture

### Flux de décision du Middleware

```
Requête entrante
      │
      ├─ /pending-approval, /rejected, /suspended, /login, /register → passe
      │
      ├─ Pas de session → /login?redirect=<url>
      │
      ├─ account_status = 'pending'  → /pending-approval
      ├─ account_status = 'rejected' → /rejected
      ├─ is_active = false           → /suspended
      │
      ├─ Route vidéo (/anime/*/episode/*, /anime/*/season/*) + pas approved → bloqué
      │
      └─ Sinon → passe
```

### Couches de l'application

```
src/
├── middleware.ts                        ← Edge : contrôle d'accès central
├── app/
│   ├── (auth)/
│   │   ├── pending-approval/page.tsx   ← Page statut pending
│   │   ├── rejected/page.tsx           ← Page statut rejected
│   │   └── suspended/page.tsx          ← Page statut suspended
│   ├── studio/
│   │   └── users/
│   │       └── page.tsx                ← Panneau admin (Server Component + Client)
│   └── api/
│       └── admin/
│           └── users/
│               ├── route.ts            ← GET liste utilisateurs
│               └── [id]/
│                   ├── approve/route.ts
│                   ├── reject/route.ts
│                   ├── deactivate/route.ts
│                   └── promote/route.ts
└── lib/
    └── supabase/
        └── admin.ts                    ← createServiceRoleClient()
supabase/
└── migrations/
    └── 006_account_status.sql          ← Nouvelle migration
```

---

## Composants

### 1. Migration SQL `006_account_status.sql`

Ajout de `account_status` sur `profiles` :
- Type `text`, CHECK `IN ('pending', 'approved', 'rejected')`
- Défaut `'pending'` pour les nouveaux inscrits
- Les profils existants migrent à `'approved'` (backfill)
- Index `btree` sur `profiles(account_status)`
- Mise à jour du trigger `handle_new_user` pour insérer `account_status = 'pending'`
- Fonction companion `get_my_account_status()` SECURITY DEFINER (même pattern que `get_my_role()`)
- RLS policy autorisant l'admin à mettre à jour `account_status`

### 2. Middleware (`src/middleware.ts`)

Stratégie : lire `account_status` via un appel `supabase.rpc('get_my_account_status')` après `getUser()`. Cet appel est léger (fonction SECURITY DEFINER, pas de RLS récursion).

Routes exclues du contrôle (toujours accessibles) :
- `/login`, `/register`, `/reset-password`
- `/pending-approval`, `/rejected`, `/suspended`
- `/_next/*`, `/api/*`, fichiers statiques

Logique par ordre de priorité :
1. Si pas de `user` → redirect `/login?redirect=<url>` pour routes protégées
2. Si `account_status = 'pending'` → redirect `/pending-approval`
3. Si `account_status = 'rejected'` → redirect `/rejected`
4. Si `is_active = false` → redirect `/suspended`
5. Sinon → passe

Routes protégées : `/profile`, `/library`, `/history`, `/studio`, `/anime/[id]/episode/*`, `/anime/[id]/season/*`

### 3. Pages de statut

Toutes les trois sont des Server Components simples, sans auth requise, avec le branding YORU (fond `yoru-bg`, violet/pink) :

- `/pending-approval` — "Votre compte est en cours d'examen. L'administrateur vous contactera une fois votre demande traitée."
- `/rejected` — "Votre demande d'accès a été refusée."
- `/suspended` — "Votre compte a été désactivé. Contactez l'administrateur."

Chacune inclut un lien retour vers `/`.

### 4. API Routes Admin (`/api/admin/users/`)

Toutes les routes utilisent `createServiceRoleClient()` (service role key) pour bypasser RLS lors des mises à jour. Chaque route vérifie que le caller a `role = 'admin'` via `get_my_role()` avant d'agir.

| Méthode | Route | Action |
|---------|-------|--------|
| GET | `/api/admin/users` | Liste tous les profils (id, username, account_status, role, is_active, created_at) |
| POST | `/api/admin/users/[id]/approve` | `account_status = 'approved'` + audit_log |
| POST | `/api/admin/users/[id]/reject` | `account_status = 'rejected'` + audit_log |
| POST | `/api/admin/users/[id]/deactivate` | `is_active = false` + audit_log |
| POST | `/api/admin/users/[id]/promote` | `role = 'admin'` + audit_log |

Format de l'entrée `audit_logs` pour chaque action :
```json
{
  "admin_id": "<uuid>",
  "table_name": "profiles",
  "action": "update",
  "row_id": "<user_id>",
  "payload": { "field": "account_status", "old": "pending", "new": "approved" }
}
```

### 5. Panneau Admin (`/studio/users/page.tsx`)

Remplacement de la page read-only actuelle par une interface interactive.

Architecture : Server Component pour le fetch initial + Client Component `UserManagementPanel` pour les interactions.

Fonctionnalités :
- Tableau groupé : pending → approved → rejected
- Colonnes : username, account_status (badge coloré), role, is_active, created_at
- Actions par ligne : Approuver, Refuser, Désactiver, Promouvoir Admin (selon l'état actuel)
- Champ de recherche texte filtrant par username (côté client)
- Feedback optimiste : les boutons passent en état loading pendant l'appel API
- Refresh automatique après chaque action

Codes couleur des badges :
- `pending` → jaune/orange
- `approved` → vert
- `rejected` → rouge
- `admin` role → violet

### 6. `src/lib/supabase/admin.ts`

```typescript
import { createClient } from '@supabase/supabase-js'

export function createServiceRoleClient() {
  return createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!,
    { auth: { autoRefreshToken: false, persistSession: false } }
  )
}
```

---

## Modèle de données

### Modification de `profiles`

```sql
-- Nouvelle colonne
account_status text NOT NULL DEFAULT 'pending'
  CHECK (account_status IN ('pending', 'approved', 'rejected'))

-- Index
CREATE INDEX idx_profiles_account_status ON profiles(account_status);
```

### Fonction companion

```sql
CREATE OR REPLACE FUNCTION public.get_my_account_status()
RETURNS text LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = public AS $$
  SELECT account_status FROM public.profiles WHERE id = auth.uid() LIMIT 1;
$$;
```

---

## Compatibilité Vercel / Edge

- Le middleware n'utilise que `@supabase/ssr` et les Web APIs — 100% Edge-compatible.
- L'appel RPC `get_my_account_status()` est une requête SQL légère via la connexion Supabase Edge.
- Les routes `/api/admin/*` sont des Serverless Functions standard (pas `export const runtime = 'edge'`).
- Variable d'environnement requise supplémentaire : `SUPABASE_SERVICE_ROLE_KEY` (côté serveur uniquement, jamais exposée côté client).

---

## Sécurité

- Le service role key n'est utilisé que dans les API Routes serveur (`/api/admin/*`), jamais dans le middleware ou les composants client.
- Toutes les routes admin vérifient `get_my_role() = 'admin'` avant d'agir, même si elles sont déjà protégées par le middleware — défense en profondeur.
- L'audit log est écrit avec le service role client pour garantir que l'enregistrement ne peut pas être bloqué par RLS.
- Les pages de statut (`/pending-approval`, `/rejected`, `/suspended`) ne contiennent aucune donnée sensible et peuvent être publiques.
