// ============================================================
// YORU — API Route: GET /api/catalogue
// Proxies Tenrai with 5-min server-side cache
// Requirements: 1.1, 1.2, 1.6
// ============================================================

import { NextRequest, NextResponse } from 'next/server'
import { listAnime } from '@/lib/tenrai/catalogue'
import type { CatalogueQuery } from '@/lib/tenrai/types'

export const revalidate = 300 // ISR cache 5 min

export async function GET(request: NextRequest) {
  const { searchParams } = request.nextUrl

  const query: CatalogueQuery = {
    page:   searchParams.has('page')   ? Number(searchParams.get('page'))   : 1,
    limit:  searchParams.has('limit')  ? Number(searchParams.get('limit'))  : 24,
    q:      searchParams.get('q')      ?? undefined,
    genre:  searchParams.get('genre')  ?? undefined,
    year:   searchParams.has('year')   ? Number(searchParams.get('year'))   : undefined,
    status: (searchParams.get('status') as CatalogueQuery['status']) ?? undefined,
    sort:   (searchParams.get('sort')   as CatalogueQuery['sort'])   ?? undefined,
  }

  const result = await listAnime(query)

  if (result.error) {
    return NextResponse.json(
      { error: result.error.message },
      { status: result.error.status || 502 }
    )
  }

  return NextResponse.json(result.data, {
    headers: { 'Cache-Control': 's-maxage=300, stale-while-revalidate=60' },
  })
}
