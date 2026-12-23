// ============================================================
// YORU — Client-side error ingestion endpoint
// Requirements: 16.4
// ============================================================

import { NextRequest, NextResponse } from 'next/server'

export async function POST(request: NextRequest) {
  const body = (await request.json().catch(() => ({}))) as { message?: string }
  console.error('[YORU client error]', body.message ?? 'Unknown client error')
  return NextResponse.json({ success: true }, { status: 200 })
}
