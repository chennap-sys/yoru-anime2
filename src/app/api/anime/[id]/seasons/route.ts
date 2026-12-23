// Requirements: 3.3
import { NextRequest, NextResponse } from 'next/server'
import { tenraiFetch } from '@/lib/tenrai/client'

export const revalidate = 300

export async function GET(
  _request: NextRequest,
  { params }: { params: { id: string } }
) {
  const id = Number(params.id)
  if (isNaN(id)) return NextResponse.json({ error: 'Invalid id' }, { status: 400 })

  const result = await tenraiFetch<{ data: unknown[] }>(`/anime/${id}/seasons`)
  if (result.error) {
    return NextResponse.json({ error: result.error.message }, { status: result.error.status || 502 })
  }
  return NextResponse.json({ seasons: result.data.data ?? [] })
}
