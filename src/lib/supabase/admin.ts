import { createClient } from '@supabase/supabase-js'

// Client service_role pour les routes /api/admin/* — bypasse RLS
// Ne jamais importer ce fichier côté client ou dans le middleware
export function createServiceRoleClient() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY
  if (!url || !key) throw new Error('SUPABASE_SERVICE_ROLE_KEY manquant')
  return createClient(url, key, {
    auth: { autoRefreshToken: false, persistSession: false },
  })
}
