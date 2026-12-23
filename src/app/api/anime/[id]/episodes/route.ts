// ============================================================
// YORU — API : épisodes d'un anime depuis Tenrai
// GET /api/anime/[id]/episodes?page=1
// ============================================================

import { NextRequest, NextResponse } from 'next/server'
import { getSeasonEpisodes } from '@/lib/tenrai/catalogue'

export const revalidate = 300

export async function GET(
  request: NextRequest,
  { params }: { params: { id: string } }
) {
  const malId = Number(params.id)
  const page  = Number(request.nextUrl.searchParams.get('page') ?? '1')

  if (isNaN(malId)) {
    return NextResponse.json({ error: 'Invalid id' }, { status: 400 })
  }

  const result = await getSeasonEpisodes(malId, page)
  if (result.error) {
    return NextResponse.json({ error: result.error.message }, { status: result.error.status || 502 })
  }

  return NextResponse.json({
    items:      result.data.items,
    total:      result.data.total,
    page:       result.data.page,
    totalPages: result.data.totalPages,
  })
}
