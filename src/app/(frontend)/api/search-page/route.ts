import { NextRequest, NextResponse } from 'next/server'
import {
  getSearchLocale,
  getSearchPage,
  normalizeSearchQuery,
  SEARCH_PAGE_SIZE,
} from '@/lib/payload/searchProducts'

function readInteger(value: string | null, fallback: number) {
  if (!value || !/^-?\d+$/.test(value)) return fallback
  const parsed = Number(value)
  return Number.isSafeInteger(parsed) ? Math.max(1, parsed) : fallback
}

export async function GET(request: NextRequest) {
  const { searchParams } = request.nextUrl
  const query = normalizeSearchQuery(searchParams.get('q'))
  const locale = getSearchLocale(searchParams.get('locale'))
  const limit = Math.min(50, readInteger(searchParams.get('limit'), SEARCH_PAGE_SIZE))
  const page = readInteger(searchParams.get('page'), 1)

  return NextResponse.json(
    await getSearchPage(query, locale, Number.isSafeInteger((page - 1) * limit) ? page : 1, limit),
  )
}
