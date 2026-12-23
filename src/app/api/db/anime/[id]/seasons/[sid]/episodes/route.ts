// ============================================================
// YORU — API DB : épisodes d'une saison (table Supabase)
// GET /api/db/anime/[id]/seasons/[sid]/episodes
// [sid] = seasons.id dans Supabase
// ============================================================

import { NextRequest, NextResponse } from 'next/server'
import { createServerClient } from '@/lib/supabase/server'

export async function GET(
  _req: NextRequest,
  { params }: { params: { id: string; sid: string } }
) {
  const seasonId = Number(params.sid)
  if (!Number.isFinite(seasonId)) {
    return NextResponse.json({ error: 'Invalid season id' }, { status: 400 })
  }

  const supabase = createServerClient()

  const { data, error } = await supabase
    .from('episodes')
    .select('id, episode_number, title, thumbnail_url, duration_sec, description, air_date')
    .eq('season_id', seasonId)
    .order('episode_number', { ascending: true })

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 })
  }

  return NextResponse.json({ episodes: data ?? [] })
}
