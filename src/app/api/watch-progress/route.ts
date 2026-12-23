// ============================================================
// YORU — API Route: POST /api/watch-progress
// Upserts a watch_history row for the authenticated user
// Requirements: 6.1, 6.3, 6.4
// ============================================================

import { NextRequest, NextResponse } from 'next/server'
import { createServerClient } from '@/lib/supabase/server'

interface WatchProgressBody {
  anime_id:     number
  season_id?:   number | null
  episode_id:   number
  timestamp_sec: number
}

export async function POST(request: NextRequest) {
  const supabase = createServerClient()

  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  let body: WatchProgressBody
  try {
    body = await request.json() as WatchProgressBody
  } catch {
    return NextResponse.json({ error: 'Invalid JSON body' }, { status: 400 })
  }

  const { anime_id, season_id, episode_id, timestamp_sec } = body

  if (!anime_id || !episode_id || timestamp_sec === undefined) {
    return NextResponse.json({ error: 'Missing required fields' }, { status: 400 })
  }

  const { error } = await supabase
    .from('watch_history')
    .upsert(
      {
        user_id:       user.id,
        anime_id,
        season_id:     season_id ?? null,
        episode_id,
        timestamp_sec,
        updated_at:    new Date().toISOString(),
      },
      { onConflict: 'user_id,episode_id' }
    )

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 })
  }

  return NextResponse.json({ success: true })
}
