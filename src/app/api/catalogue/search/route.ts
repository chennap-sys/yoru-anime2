// ============================================================
// YORU — API Route: GET /api/catalogue/search
// Returns search suggestions for queries >= 2 chars
// Requirements: 2.1
// ============================================================

import { NextRequest, NextResponse } from 'next/server'
import { listAnime } from '@/lib/tenrai/catalogue'
import { searchAnime } from '@/lib/tenrai/search'

export async function GET(request: NextRequest) {
  const q = request.nextUrl.searchParams.get('q') ?? ''

  if (q.trim().length < 2) {
    return NextResponse.json(
      { error: 'Query must be at least 2 characters' },
      { status: 400 }
    )
  }

  // Fetch a broad page then filter client-side — keeps latency low
  const result = await listAnime({ q, limit: 10, page: 1 })

  if (result.error) {
    return NextResponse.json(
      { error: result.error.message },
      { status: result.error.status || 502 }
    )
  }

  // Apply local search filter for multi-language matching
  const suggestions = searchAnime(result.data.items, q).slice(0, 10)

  return NextResponse.json({ suggestions })
}
