// Requirements: 4.1, 4.2
import { NextRequest, NextResponse } from 'next/server'
import { getSeasonEpisodes } from '@/lib/tenrai/catalogue'

export const revalidate = 300

export async function GET(
  request: NextRequest,
  { params }: { params: { id: string; sid: string } }
) {
  const animeId = Number(params.id)
  const page = Number(request.nextUrl.searchParams.get('page') ?? '1')

  if (isNaN(animeId)) return NextResponse.json({ error: 'Invalid id' }, { status: 400 })

  const result = await getSeasonEpisodes(animeId, page)
  if (result.error) {
    return NextResponse.json({ error: result.error.message }, { status: result.error.status || 502 })
  }
  return NextResponse.json(result.data)
}
