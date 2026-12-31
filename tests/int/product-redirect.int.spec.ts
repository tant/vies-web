// @vitest-environment node

import { NextRequest } from 'next/server'
import { beforeEach, expect, it, vi } from 'vitest'
import proxy from '@/proxy'

const { findByID, getPayload, handleLocale, readProductMergeManifest } = vi.hoisted(() => ({
  findByID: vi.fn(),
  getPayload: vi.fn(),
  handleLocale: vi.fn(),
  readProductMergeManifest: vi.fn(),
}))

vi.mock('next-intl/middleware', () => ({ default: () => handleLocale }))
vi.mock('payload', () => ({ getPayload }))
vi.mock('@/payload.config', () => ({ default: {} }))
vi.mock('@/lib/payload/productMergeManifest', () => ({ readProductMergeManifest }))

const request = (path: string) => new NextRequest(`https://vies.example${path}`)

beforeEach(() => {
  vi.resetAllMocks()
  getPayload.mockResolvedValue({ findByID })
  readProductMergeManifest.mockResolvedValue({
    aliases: [{ slug: '6205-skf', productId: 101 }],
  })
  findByID.mockResolvedValue({ slug: '6205-renamed' })
})

it.each([
  ['/product/6205-skf', '/product/6205-renamed'],
  ['/vi/product/6205-skf', '/product/6205-renamed'],
  ['/en/product/6205-skf', '/en/product/6205-renamed'],
])('permanently redirects %s to the current localized product URL', async (source, destination) => {
  const response = await proxy(request(`${source}?utm_source=catalog`))

  expect(response.status).toBe(308)
  expect(response.headers.get('location')).toBe(
    `https://vies.example${destination}?utm_source=catalog`,
  )
  expect(findByID).toHaveBeenCalledWith({
    collection: 'products',
    id: 101,
    select: { slug: true },
    depth: 0,
    disableErrors: true,
    overrideAccess: false,
  })
})

it.each([null, { slug: '6205-skf' }])(
  'returns 404 for an unavailable or aliased target',
  async (target) => {
    findByID.mockResolvedValue(target)

    const response = await proxy(request('/product/6205-skf'))

    expect(response.status).toBe(404)
    expect(response.headers.get('location')).toBeNull()
  },
)

it('leaves unmatched slugs to locale routing without a product lookup', async () => {
  const unmatched = request('/product/other')
  await proxy(unmatched)

  expect(handleLocale).toHaveBeenCalledWith(unmatched)
  expect(findByID).not.toHaveBeenCalled()
})

it('initializes Payload before serving an alias even when runtime manifest config is absent', async () => {
  readProductMergeManifest.mockResolvedValue(null)
  getPayload.mockRejectedValue(new Error('Runtime alias manifest is missing'))

  await expect(proxy(request('/product/6205-skf'))).rejects.toThrow(
    'Runtime alias manifest is missing',
  )
  expect(readProductMergeManifest).not.toHaveBeenCalled()
  expect(handleLocale).not.toHaveBeenCalled()
})
