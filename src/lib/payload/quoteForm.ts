import type { Payload, PayloadRequest } from 'payload'
import type { Form } from '@/payload-types'

export const quoteFormTitle = 'Quote Request'
export const quoteFormFields = [
  { blockType: 'text', name: 'productId', label: 'Product ID', required: true },
  { blockType: 'text', name: 'brandId', label: 'Brand ID' },
  { blockType: 'text', name: 'brandName', label: 'Brand Name' },
] satisfies NonNullable<Form['fields']>

export async function findQuoteFormId(payload: Payload, req?: PayloadRequest) {
  const { docs } = await payload.find({
    collection: 'forms',
    where: { title: { equals: quoteFormTitle } },
    depth: 0,
    limit: 2,
    select: { title: true },
    overrideAccess: false,
    req,
  })

  return docs.length === 1 ? docs[0].id : undefined
}

export function parseQuoteId(value: unknown): number | undefined {
  if (typeof value !== 'string' || !/^[1-9]\d*$/.test(value)) return
  const id = Number(value)
  if (id <= 2147483647) return id
}
