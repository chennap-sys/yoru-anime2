// ============================================================
// YORU — API Route: POST /api/favorites
// Toggle favorite flag on a watchlist entry
// Requirements: 3.4, 3.5, 6.1, 6.2, 6.3, 6.4, 6.5
// ============================================================

import { NextRequest, NextResponse } from 'next/server'
import { z } from 'zod'
import { createServerClient } from '@/lib/supabase/server'

function authError() {
  return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
}

const FavoriteSchema = z.object({
  anime_id: z.number().int().positive({ message: 'anime_id must be a positive integer' }),
  favorite: z.boolean(),
})

export async function POST(request: NextRequest) {
  // Parse body
  let body: unknown
  try {
    body = await request.json()
  } catch {
    return NextResponse.json({ error: 'Malformed request body' }, { status: 400 })
  }

  // Validate
  const parsed = FavoriteSchema.safeParse(body)
  if (!parsed.success) {
    const issue = parsed.error.issues[0]
    const field = String(issue.path[0] ?? 'unknown')
    const message = field === 'favorite'
      ? 'favorite must be a boolean'
      : issue.message
    return NextResponse.json({ error: message, field }, { status: 400 })
  }

  const { anime_id, favorite } = parsed.data

  // Auth
  const supabase = createServerClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return authError()

  const now = new Date().toISOString()

  // Check if row already exists
  const { data: existing, error: selectError } = await supabase
    .from('watchlist')
    .select('id, status')
    .eq('user_id', user.id)
    .eq('anime_id', anime_id)
    .maybeSingle()

  if (selectError) {
    return NextResponse.json({ error: selectError.message }, { status: 500 })
  }

  if (existing) {
    // Update only favorite + updated_at; preserve status
    const { error: updateError } = await supabase
      .from('watchlist')
      .update({ favorite, updated_at: now })
      .eq('user_id', user.id)
      .eq('anime_id', anime_id)

    if (updateError) {
      return NextResponse.json({ error: updateError.message }, { status: 500 })
    }

    return NextResponse.json({ anime_id, favorite, status: existing.status })
  } else {
    // Insert new row with default status
    const { error: insertError } = await supabase
      .from('watchlist')
      .insert({
        user_id: user.id,
        anime_id,
        status: 'plan_to_watch',
        favorite,
        updated_at: now,
      })

    if (insertError) {
      return NextResponse.json({ error: insertError.message }, { status: 500 })
    }

    return NextResponse.json({ anime_id, favorite, status: 'plan_to_watch' })
  }
}
