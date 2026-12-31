import { getPayload } from 'payload'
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

  return payload.find({
    collection: 'products',
    overrideAccess: false,
    depth: 1,
    locale,
    where: {
      and: [
        { _status: { equals: 'published' } },
        { or: [{ name: { contains: query } }, { sku: { contains: query } }] },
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
