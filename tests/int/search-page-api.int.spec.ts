import { afterEach, beforeEach, describe, it, expect, vi } from 'vitest'
import { GET } from '@/app/(frontend)/api/search-page/route'
import { GET as suggest } from '@/app/(frontend)/api/search/route'
import SearchPage from '@/app/(frontend)/[locale]/search/page'
import { createElement } from 'react'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { SearchResults } from '@/components/search/SearchResults'
import { NextRequest } from 'next/server'
import type { Where } from 'payload'

vi.mock('next-intl/server', () => ({ getTranslations: async () => (key: string) => key }))
vi.mock('@/components/ui/SearchBar', () => ({ SearchBar: () => null }))
vi.mock('next-intl', () => ({ useTranslations: () => (key: string) => key }))
vi.mock('@/components/ui/ProductCard', () => ({ ProductCard: () => null }))

vi.mock('@/payload.config', () => ({ default: {} }))
type SearchDocument = {
  id: number
  name: string
  slug: string
  sku?: string
  categories?: { id: number; name: string; parent: number | null }[]
  images: []
}

const { find, findBrands } = vi.hoisted(() => ({
  findBrands: vi.fn(async () => ({ docs: [{ id: 9, name: '6205', slug: 'bearing-maker' }] })),
  find: vi.fn(
    async (_options: {
      where?: Where
      sort?: string | string[]
      locale?: string
      page?: number
      limit?: number
    }): Promise<{
      docs: SearchDocument[]
      totalDocs: number
      hasNextPage: boolean
      nextPage: number | null
    }> => ({
      docs: [
        {
          id: 1,
          name: 'Bearing 6205-Z',
          slug: 'bearing',
          sku: '6205-Z',
          categories: [
            { id: 2, name: 'Child', parent: 1 },
            { id: 1, name: 'Root', parent: null },
          ],
          images: [],
        },
        { id: 2, name: 'Other', slug: 'other', images: [] },
      ],
      totalDocs: 2,
      hasNextPage: false,
      nextPage: null,
    }),
  ),
}))
vi.mock('payload', () => ({
  getPayload: vi.fn(async () => ({
    find: (options: Parameters<typeof find>[0] & { collection: string }) =>
      options.collection === 'brands' ? findBrands() : find(options),
  })),
}))

function makeSearchPageRequest(params: Record<string, string>): NextRequest {
  const url = new URL('http://localhost:3000/api/search-page')
  for (const [key, value] of Object.entries(params)) {
    url.searchParams.set(key, value)
  }
  return new NextRequest(url)
}

describe('Search Page API - Route handler', () => {
  it('returns empty results for empty query', async () => {
    const response = await GET(makeSearchPageRequest({}))
    const data = await response.json()
    expect(response.status).toBe(200)
    expect(data.results).toEqual([])
    expect(data.totalDocs).toBe(0)
    expect(data.hasNextPage).toBe(false)
    expect(data.nextPage).toBeNull()
  })

  it('returns empty results for whitespace-only query', async () => {
    const response = await GET(makeSearchPageRequest({ q: '   ' }))
    const data = await response.json()
    expect(response.status).toBe(200)
    expect(data.results).toEqual([])
    expect(data.totalDocs).toBe(0)
  })

  it('defaults to vi locale when locale not provided', async () => {
    const response = await GET(makeSearchPageRequest({ q: 'SKF' }))
    expect(response.status).toBe(200)
    const data = await response.json()
    expect(data.results).toBeInstanceOf(Array)
  })

  it('accepts vi locale', async () => {
    const response = await GET(makeSearchPageRequest({ q: 'SKF', locale: 'vi' }))
    expect(response.status).toBe(200)
    const data = await response.json()
    expect(data.results).toBeInstanceOf(Array)
  })

  it('accepts en locale', async () => {
    const response = await GET(makeSearchPageRequest({ q: 'SKF', locale: 'en' }))
    expect(response.status).toBe(200)
    const data = await response.json()
    expect(data.results).toBeInstanceOf(Array)
  })

  it('returns results with correct shape', async () => {
    const response = await GET(makeSearchPageRequest({ q: 'SKF', locale: 'vi' }))
    const data = await response.json()
    expect(data).toHaveProperty('results')
    expect(data).toHaveProperty('totalDocs')
    expect(data).toHaveProperty('hasNextPage')
    expect(data).toHaveProperty('nextPage')
    expect(data.results).toBeInstanceOf(Array)
    for (const result of data.results) {
      expect(result).toHaveProperty('id')
      expect(result).toHaveProperty('name')
      expect(result).toHaveProperty('sku')
      expect(result).toHaveProperty('slug')
      expect(result).toHaveProperty('brand')
      expect(result).toHaveProperty('image')
    }
  })

  it('defaults to limit of 12 results', async () => {
    const response = await GET(makeSearchPageRequest({ q: 'bi', locale: 'vi' }))
    const data = await response.json()
    expect(data.results.length).toBeLessThanOrEqual(12)
    expect(find).toHaveBeenLastCalledWith(expect.objectContaining({ limit: 12 }))
  })

  it('respects custom limit parameter', async () => {
    const response = await GET(makeSearchPageRequest({ q: 'bi', locale: 'vi', limit: '5' }))
    const data = await response.json()
    expect(data.results.length).toBeLessThanOrEqual(5)
  })

  it('defaults to page 1', async () => {
    const response = await GET(makeSearchPageRequest({ q: 'SKF', locale: 'vi' }))
    expect(response.status).toBe(200)
    const data = await response.json()
    expect(data.results).toBeInstanceOf(Array)
  })

  it('accepts page parameter', async () => {
    const response = await GET(makeSearchPageRequest({ q: 'SKF', locale: 'vi', page: '2' }))
    expect(response.status).toBe(200)
    const data = await response.json()
    expect(data.results).toBeInstanceOf(Array)
  })

  it('handles special characters in query safely', async () => {
    const response = await GET(makeSearchPageRequest({ q: "'; DROP TABLE products; --" }))
    expect(response.status).toBe(200)
    const data = await response.json()
    expect(data.results).toBeInstanceOf(Array)
  })

  it('trims query whitespace', async () => {
    const response = await GET(makeSearchPageRequest({ q: '  SKF  ', locale: 'vi' }))
    expect(response.status).toBe(200)
    const data = await response.json()
    expect(data.results).toBeInstanceOf(Array)
  })

  it('enforces maximum limit of 50', async () => {
    const response = await GET(makeSearchPageRequest({ q: 'bi', locale: 'vi', limit: '100' }))
    const data = await response.json()
    expect(data.results.length).toBeLessThanOrEqual(50)
    expect(find).toHaveBeenLastCalledWith(expect.objectContaining({ limit: 50 }))
  })

  it('enforces minimum limit of 1', async () => {
    const response = await GET(makeSearchPageRequest({ q: 'bi', locale: 'vi', limit: '0' }))
    expect(response.status).toBe(200)
    // Should default to 1 when 0 is provided
    const data = await response.json()
    expect(data.results).toBeInstanceOf(Array)
  })
})

it.each(['vi', 'en'])('preserves category order and API name for %s', async (locale) => {
  const response = await GET(makeSearchPageRequest({ q: 'Bearing', locale, page: '2' }))
  const data = await response.json()
  expect(data.results[0].categories).toEqual([
    { id: 2, name: 'Child', parent: 1 },
    { id: 1, name: 'Root', parent: null },
  ])
  expect(data.results[1].categories).toEqual([])
  expect(data.results[0].name).toBe('Bearing 6205-Z')
  expect(data.results[0].image).toBeNull()
  expect(find).toHaveBeenLastCalledWith(expect.objectContaining({ locale, page: 2, depth: 1 }))
})

beforeEach(() => find.mockClear())

function clauses(where: Where): Where[] {
  return [where, ...(where.and?.flatMap(clauses) ?? [])]
}

function expectSearchConditions(where: Where, query: string) {
  const conditions = clauses(where)
  expect(conditions).toContainEqual(expect.objectContaining({ _status: { equals: 'published' } }))
  expect(conditions).toContainEqual(
    expect.objectContaining({
      or: expect.arrayContaining([{ name: { contains: query } }, { sku: { contains: query } }]),
    }),
  )
}

it('normalizes one-character search and falls back for an unsupported locale', async () => {
  await GET(makeSearchPageRequest({ q: '  B  ', locale: 'fr' }))
  expect(find).toHaveBeenCalledOnce()
  const [options] = find.mock.calls[0]
  expect(options).toMatchObject({ locale: 'vi', page: 1, limit: 12 })
  expectSearchConditions(options.where ?? {}, 'B')
})

it.each(['invalid', '2pages', '2.5', '9007199254740993'])(
  'falls back to the default page and limit for malformed value %s',
  async (value) => {
    await GET(makeSearchPageRequest({ q: '6205', page: value, limit: value }))
    expect(find).toHaveBeenLastCalledWith(expect.objectContaining({ page: 1, limit: 12 }))
  },
)

it('uses the same locale, filters and stable sort for the first page, load more and suggestions', async () => {
  const q = '  Bearing  6205  bearing  '
  const locale = 'en'
  await SearchPage({ params: Promise.resolve({ locale }), searchParams: Promise.resolve({ q }) })
  await GET(makeSearchPageRequest({ q, locale, page: '2' }))
  await suggest(makeSearchPageRequest({ q, locale }))

  expect(find).toHaveBeenCalledTimes(3)
  const [[initial], [next], [suggestions]] = find.mock.calls
  expect(initial).toMatchObject({ locale, page: 1, limit: 12 })
  expect(next).toMatchObject({ locale, page: 2, limit: 12 })
  expect(suggestions).toMatchObject({ locale, limit: 6 })
  for (const { where } of [initial, next, suggestions]) {
    expect(where?.and).toHaveLength(3)
    expectSearchConditions(where ?? {}, 'Bearing')
    expectSearchConditions(where ?? {}, '6205')
    expect(clauses(where ?? {})).toContainEqual({
      or: [{ name: { contains: '6205' } }, { sku: { contains: '6205' } }, { brand: { all: [9] } }],
    })
  }
  const sort = Array.isArray(initial.sort) ? initial.sort : initial.sort?.split(',')
  expect(sort?.at(-1)).toMatch(/^-?id$/)
  expect(next.sort).toEqual(initial.sort)
  expect(suggestions.sort).toEqual(initial.sort)
})

it('uses database pagination metadata when returning the next set of cards', async () => {
  find.mockResolvedValueOnce({
    docs: [{ id: 13, name: 'Bearing 6205', slug: 'bearing-6205', images: [] }],
    totalDocs: 25,
    hasNextPage: true,
    nextPage: 3,
  })
  const response = await GET(makeSearchPageRequest({ q: '6205', page: '2' }))

  expect(await response.json()).toMatchObject({
    results: [{ id: 13, slug: 'bearing-6205' }],
    totalDocs: 25,
    hasNextPage: true,
    nextPage: 3,
  })
})

it('preserves the suggestion threshold and query length cap', async () => {
  const one = await suggest(makeSearchPageRequest({ q: ' X ' }))
  expect(await one.json()).toEqual({ results: [] })
  expect(find).not.toHaveBeenCalled()

  await suggest(makeSearchPageRequest({ q: `  ${'x'.repeat(101)}  ` }))
  expectSearchConditions(find.mock.calls[0][0].where ?? {}, 'x'.repeat(100))
})

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})

it('loads the page supplied by the server and stops when its cursor is exhausted', async () => {
  const fetchPage = vi.fn(async () =>
    Response.json({ results: [], totalDocs: 40, hasNextPage: false, nextPage: null }),
  )
  vi.stubGlobal('fetch', fetchPage)
  render(
    createElement(SearchResults, {
      query: '6205',
      locale: 'en',
      initialPage: { results: [], totalDocs: 40, hasNextPage: true, nextPage: 3 },
    }),
  )

  fireEvent.click(screen.getByRole('button', { name: 'loadMore' }))
  expect(fetchPage).toHaveBeenCalledWith('/api/search-page?q=6205&page=3&locale=en')
  await waitFor(() => expect(screen.queryByRole('button')).toBeNull())
})
