// ============================================================
// YORU — API DB : saisons d'un anime (table Supabase)
// GET /api/db/anime/[id]/seasons
// [id] = anime.id dans Supabase (pas le mal_id Tenrai)
// ============================================================

import { NextRequest, NextResponse } from 'next/server'
import { createServerClient } from '@/lib/supabase/server'

export async function GET(
  _req: NextRequest,
  { params }: { params: { id: string } }
) {
  const animeDbId = Number(params.id)
  if (!Number.isFinite(animeDbId)) {
    return NextResponse.json({ error: 'Invalid anime id' }, { status: 400 })
  }

  const supabase = createServerClient()

  const { data, error } = await supabase
    .from('seasons')
    .select('id, season_number, title, cover_url, description, "order"')
    .eq('anime_id', animeDbId)
    .order('"order"', { ascending: true })

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 })
  }

  return NextResponse.json({ seasons: data ?? [] })
}
