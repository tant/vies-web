import { getPayload, type Where } from 'payload'
import config from '@/payload.config'
import { defaultLocale, type Locale } from '@/i18n/config'
import { getPrimaryProductBrand } from '@/lib/payload/getPrimaryProductBrand'
import type { Product } from '@/payload-types'

export const SEARCH_PAGE_SIZE = 12

export function normalizeSearchQuery(query: string | string[] | null | undefined): string {
  return (typeof query === 'string' ? query : query?.[0])?.trim() ?? ''
}

export function getSearchLocale(locale: string | null): Locale {
  return locale === 'vi' || locale === 'en' ? locale : defaultLocale
}

export async function searchProducts(query: string, locale: Locale, limit: number, page = 1) {
  const payload = await getPayload({ config: await config })

  const { docs: brands } = await payload.find({
    collection: 'brands',
    overrideAccess: false,
    pagination: false,
    limit: 0,
    depth: 0,
    locale,
    select: { name: true, slug: true },
  })
  const clauses = new Map<string, Where[]>()
  for (const token of query.split(/\s+/).filter(Boolean)) {
    const term = token.toLowerCase()
    if (clauses.has(term)) continue
    // Payload's Postgres contains operator wraps the value in an ILIKE pattern.
    const literal = token.replace(/[\\%_]/g, '\\$&')
    clauses.set(term, [{ name: { contains: literal } }, { sku: { contains: literal } }])
  }

  for (const brand of brands) {
    const terms = new Set([brand.name?.toLowerCase(), brand.slug.toLowerCase()])
    for (const term of terms) {
      if (term === undefined) continue
      // 'all' checks this member without binding different tokens to the same relation row.
      clauses.get(term)?.push({ brand: { all: [brand.id] } })
    }
  }

  return payload.find({
    collection: 'products',
    overrideAccess: false,
    depth: 1,
    locale,
    where: {
      and: [
        { _status: { equals: 'published' } },
        ...Array.from(clauses.values(), (or) => ({ or })),
      ],
    },
    sort: ['name', 'id'],
    limit,
    page,
    select: { name: true, sku: true, slug: true, brand: true, categories: true, images: true },
  })
}

function toSearchCard(
  product: Pick<Product, 'id' | 'name' | 'slug' | 'sku' | 'categories' | 'brand' | 'images'>,
) {
  const firstImage = product.images?.[0]?.image
  const brand = getPrimaryProductBrand(product.brand)

  return {
    id: product.id,
    name: product.name,
    slug: product.slug,
    sku: product.sku || null,
    categories:
      product.categories?.map((category) =>
        typeof category === 'object'
          ? {
              id: category.id,
              name: category.name,
              parent:
                typeof category.parent === 'object'
                  ? (category.parent?.id ?? null)
                  : category.parent,
            }
          : category,
      ) ?? [],
    brand: brand ? { id: brand.id, name: brand.name } : null,
    image:
      typeof firstImage === 'object' && firstImage?.sizes?.thumbnail
        ? { url: firstImage.sizes.thumbnail.url || '', alt: firstImage.alt || '' }
        : null,
  }
}

export type SearchPageData = {
  results: ReturnType<typeof toSearchCard>[]
  totalDocs: number
  hasNextPage: boolean
  nextPage: number | null
}

export async function getSearchPage(
  query: string,
  locale: Locale,
  page = 1,
  limit = SEARCH_PAGE_SIZE,
): Promise<SearchPageData> {
  if (!query) return { results: [], totalDocs: 0, hasNextPage: false, nextPage: null }

  const { docs, totalDocs, hasNextPage, nextPage } = await searchProducts(
    query,
    locale,
    limit,
    page,
  )
  return { results: docs.map(toSearchCard), totalDocs, hasNextPage, nextPage: nextPage ?? null }
}
