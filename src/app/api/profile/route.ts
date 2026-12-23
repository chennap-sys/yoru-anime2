// ============================================================
// YORU — API Route: /api/profile  (GET / PATCH)
// Read and update the authenticated user's profile
// Requirements: 8.1, 8.2, 8.3, 8.4
// ============================================================

import { NextRequest, NextResponse } from 'next/server'
import { createServerClient } from '@/lib/supabase/server'

const USERNAME_REGEX = /^[a-zA-Z0-9_]{3,30}$/

export async function GET() {
  const supabase = createServerClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const { data, error } = await supabase
    .from('profiles')
    .select('id, username, avatar_url, role, created_at')
    .eq('id', user.id)
    .single()

  if (error) return NextResponse.json({ error: error.message }, { status: 500 })
  return NextResponse.json({ profile: data })
}

export async function PATCH(request: NextRequest) {
  const supabase = createServerClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const body = await request.json() as { username?: string; avatar_url?: string }

  if (body.username !== undefined) {
    if (!USERNAME_REGEX.test(body.username)) {
      return NextResponse.json(
        { error: 'Username must be 3–30 alphanumeric characters or underscores', field: 'username' },
        { status: 400 }
      )
    }

    // Check uniqueness
    const { data: existing } = await supabase
      .from('profiles')
      .select('id')
      .eq('username', body.username)
      .neq('id', user.id)
      .maybeSingle()

    if (existing) {
      return NextResponse.json(
        { error: 'Username already taken', field: 'username' },
        { status: 409 }
      )
    }
  }

  const updates: Record<string, string> = { updated_at: new Date().toISOString() }
  if (body.username)   updates.username   = body.username
  if (body.avatar_url) updates.avatar_url = body.avatar_url

  const { data, error } = await supabase
    .from('profiles')
    .update(updates)
    .eq('id', user.id)
    .select('id, username, avatar_url, role, created_at')
    .single()

  if (error) return NextResponse.json({ error: error.message }, { status: 500 })
  return NextResponse.json({ profile: data })
}
