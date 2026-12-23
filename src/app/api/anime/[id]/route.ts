// Requirements: 3.1, 3.3, 3.4
import { NextRequest, NextResponse } from 'next/server'
import { getAnimeById, getAnimeRelations } from '@/lib/tenrai/catalogue'

export const revalidate = 300

export async function GET(
  _request: NextRequest,
  { params }: { params: { id: string } }
) {
  const id = Number(params.id)
  if (isNaN(id)) return NextResponse.json({ error: 'Invalid id' }, { status: 400 })

  const [animeResult, relationsResult] = await Promise.all([
    getAnimeById(id),
    getAnimeRelations(id),
  ])

  if (animeResult.error) {
    return NextResponse.json({ error: animeResult.error.message }, { status: animeResult.error.status || 502 })
  }

  return NextResponse.json({
    anime: animeResult.data,
    relations: relationsResult.error ? [] : relationsResult.data,
  })
}
