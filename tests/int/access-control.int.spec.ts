import { getPayload, Payload } from 'payload'
import config from '@/payload.config'
import { describe, it, beforeAll, afterAll, expect } from 'vitest'

let payload: Payload

describe('publishedOnly access control', () => {
  let publishedProductId: string | number
  let draftProductId: string | number

  beforeAll(async () => {
    const payloadConfig = await config
    payload = await getPayload({ config: payloadConfig })

    // Create a published product
    const published = await payload.create({
      collection: 'products',
      data: {
        name: '__test_published_product__',
        slug: 'test-ac-published-product',
        _status: 'published',
      },
    })
    publishedProductId = published.id

    // Create a draft product
    const draft = await payload.create({
      collection: 'products',
      data: {
        name: '__test_draft_product__',
        slug: 'test-ac-draft-product',
        _status: 'draft',
      },
    })
    draftProductId = draft.id
  })

  afterAll(async () => {
    // Clean up test data
    await payload.delete({ collection: 'products', id: publishedProductId })
    await payload.delete({ collection: 'products', id: draftProductId })
  })

  it('anonymous query returns only published products', async () => {
    // Local API bỏ qua quyền theo mặc định; tắt overrideAccess, không truyền user
    // để mô phỏng người xem ẩn danh
    const result = await payload.find({
      collection: 'products',
      where: {
        slug: { in: ['test-ac-published-product', 'test-ac-draft-product'] },
      },
      overrideAccess: false,
    })

    const slugs = result.docs.map((doc) => doc.slug)
    expect(slugs).toContain('test-ac-published-product')
    expect(slugs).not.toContain('test-ac-draft-product')
  })

  it('authenticated query returns both published and draft products', async () => {
    // overrideAccess: true simulates authenticated admin access
    const result = await payload.find({
      collection: 'products',
      where: {
        slug: { in: ['test-ac-published-product', 'test-ac-draft-product'] },
      },
      overrideAccess: true,
    })

    const slugs = result.docs.map((doc) => doc.slug)
    expect(slugs).toContain('test-ac-published-product')
    expect(slugs).toContain('test-ac-draft-product')
  })
})
