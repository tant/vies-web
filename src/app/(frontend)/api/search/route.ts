import { NextRequest, NextResponse } from 'next/server'
import { getPrimaryProductBrand } from '@/lib/payload/getPrimaryProductBrand'
import { getSearchLocale, normalizeSearchQuery, searchProducts } from '@/lib/payload/searchProducts'

const MAX_QUERY_LENGTH = 100

export async function GET(request: NextRequest) {
  const { searchParams } = request.nextUrl
  const query = normalizeSearchQuery(searchParams.get('q')).slice(0, MAX_QUERY_LENGTH)
  const locale = getSearchLocale(searchParams.get('locale'))

  if (query.length < 2) {
    return NextResponse.json({ results: [] })
  }

  try {
    const { docs } = await searchProducts(query, locale, 6)

    const results = docs.map((doc) => ({
      id: doc.id,
      name: doc.name,
      sku: doc.sku,
      slug: doc.slug,
      brand: getPrimaryProductBrand(doc.brand)?.name ?? null,
      thumbnail:
        typeof doc.images?.[0]?.image === 'object' && doc.images[0].image
          ? doc.images[0].image.sizes?.thumbnail?.url ?? doc.images[0].image.url
          : null,
    }))

    return NextResponse.json({ results })
  } catch {
    return NextResponse.json({ results: [], error: 'Internal server error' }, { status: 500 })
  }
}
