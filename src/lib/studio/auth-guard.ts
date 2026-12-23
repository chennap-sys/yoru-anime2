// ============================================================
// YORU — Admin Role Guard
// Used by all YORU Studio API routes to verify admin access
// Requirements: 10.3, 11.6, 14.5
// ============================================================

import { NextResponse } from 'next/server'
import { createServerClient } from '@/lib/supabase/server'

export type AdminGuardResult =
  | { authorized: true; userId: string }
  | { authorized: false; response: NextResponse }

/**
 * Verifies the current request is from an authenticated admin user.
 * Reads session from cookies (server-side) and checks profiles.role = 'admin'.
 */
export async function requireAdmin(): Promise<AdminGuardResult> {
  const supabase = createServerClient()

  const { data: { user }, error: userError } = await supabase.auth.getUser()

  if (userError || !user) {
    return {
      authorized: false,
      response: NextResponse.json({ error: 'Unauthorized' }, { status: 401 }),
    }
  }

  const { data: profile, error: profileError } = await supabase
    .from('profiles')
    .select('role, is_active')
    .eq('id', user.id)
    .single()

  if (profileError || !profile) {
    return {
      authorized: false,
      response: NextResponse.json({ error: 'Unauthorized' }, { status: 401 }),
    }
  }

  if (!profile.is_active) {
    return {
      authorized: false,
      response: NextResponse.json({ error: 'Account deactivated' }, { status: 403 }),
    }
  }

  if (profile.role !== 'admin') {
    return {
      authorized: false,
      response: NextResponse.json({ error: 'Forbidden' }, { status: 403 }),
    }
  }

  return { authorized: true, userId: user.id }
}
