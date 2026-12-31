import type { Form } from '@/payload-types'

export const quoteFormTitle = 'Quote Request'
export const quoteFormFields = [
  { blockType: 'text', name: 'productId', label: 'Product ID', required: true },
  { blockType: 'text', name: 'brandId', label: 'Brand ID' },
  { blockType: 'text', name: 'brandName', label: 'Brand Name' },
] satisfies NonNullable<Form['fields']>

export function parseQuoteId(value: unknown): number | undefined {
  if (typeof value !== 'string' || !/^[1-9]\d*$/.test(value)) return
  const id = Number(value)
  if (id <= 2147483647) return id
}
