// ============================================================
// YORU — API Route: /api/library  (GET / POST / PATCH / DELETE)
// CRUD on the user's watchlist table
// Requirements: 9.1, 9.2, 9.3, 9.4, 9.6, 5.4, 6.6
// ============================================================

import { NextRequest, NextResponse } from 'next/server'
import { createServerClient } from '@/lib/supabase/server'

const VALID_STATUSES = ['watching', 'completed', 'plan_to_watch', 'on_hold', 'dropped'] as const
type LibraryStatus = typeof VALID_STATUSES[number]

function authError() {
  return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
}

export async function GET() {
  const supabase = createServerClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return authError()

  const { data, error } = await supabase
    .from('watchlist')
    .select('*')
    .eq('user_id', user.id)
    .order('updated_at', { ascending: false })

  if (error) return NextResponse.json({ error: error.message }, { status: 500 })
  return NextResponse.json({ items: data })
}

export async function POST(request: NextRequest) {
  const supabase = createServerClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return authError()

  const body = await request.json() as { anime_id: number; status: LibraryStatus }
  if (!body.anime_id || !VALID_STATUSES.includes(body.status)) {
    return NextResponse.json({ error: 'Invalid body' }, { status: 400 })
  }

  const now = new Date().toISOString()
  const { error } = await supabase.from('watchlist').upsert(
    {
      user_id:      user.id,
      anime_id:     body.anime_id,
      status:       body.status,
      completed_at: body.status === 'completed' ? now : null,
      updated_at:   now,
    },
    { onConflict: 'user_id,anime_id' }
  )

  if (error) return NextResponse.json({ error: error.message }, { status: 500 })
  return NextResponse.json({ success: true }, { status: 201 })
}

export async function PATCH(request: NextRequest) {
  const supabase = createServerClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return authError()

  const body = await request.json() as { anime_id: number; status: LibraryStatus }
  if (!body.anime_id || !VALID_STATUSES.includes(body.status)) {
    return NextResponse.json({ error: 'Invalid body' }, { status: 400 })
  }

  const now = new Date().toISOString()
  const { error } = await supabase
    .from('watchlist')
    .update({
      status:       body.status,
      completed_at: body.status === 'completed' ? now : null,
      updated_at:   now,
    })
    .eq('user_id', user.id)
    .eq('anime_id', body.anime_id)

  if (error) return NextResponse.json({ error: error.message }, { status: 500 })
  return NextResponse.json({ success: true })
}

export async function DELETE(request: NextRequest) {
  const supabase = createServerClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return authError()

  const { anime_id } = await request.json() as { anime_id: number }
  if (!anime_id) return NextResponse.json({ error: 'Missing anime_id' }, { status: 400 })

  const { error } = await supabase
    .from('watchlist')
    .delete()
    .eq('user_id', user.id)
    .eq('anime_id', anime_id)

  if (error) return NextResponse.json({ error: error.message }, { status: 500 })
  return NextResponse.json({ success: true })
}
