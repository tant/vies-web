import { sql, type PostgresAdapter } from '@payloadcms/db-postgres'
import { APIError, type CollectionBeforeValidateHook } from 'payload'
import { parseQuoteId, quoteFormTitle } from '../quoteForm'

const snapshotFields = new Set(['productId', 'brandId', 'productName', 'productSku', 'brandName'])

function invalid(path: string, message: string): never {
  throw new APIError(message, 400, { errors: [{ path, message }] })
}

export const validateQuoteSubmission: CollectionBeforeValidateHook = async ({
  data,
  operation,
  req,
}) => {
  if (operation !== 'create' || !data?.form) return data

  const formId = parseQuoteId(String(data.form))
  if (!formId) return data
  const configuredId = parseQuoteId(process.env.QUOTE_REQUEST_FORM_ID)
  const form = await req.payload.findByID({
    collection: 'forms',
    id: formId,
    depth: 0,
    disableErrors: true,
    overrideAccess: false,
    req,
  })
  const active = process.env.QUOTE_VALIDATION_ENABLED === '1'
  if (form?.title !== quoteFormTitle && !(active && formId === configuredId)) return data

  const fields: { field: string; value: unknown }[] = Array.isArray(data.submissionData)
    ? data.submissionData
    : []
  const productIds = fields.filter(({ field }) => field === 'productId')
  const brandIds = fields.filter(({ field }) => field === 'brandId')
  if (!active && !productIds.length && !brandIds.length) return data
  if (!active || form?.title !== quoteFormTitle || formId !== configuredId) {
    invalid('form', 'The quote request form is unavailable.')
  }

  const productId = productIds.length === 1 ? parseQuoteId(productIds[0].value) : undefined
  if (!productId) invalid('productId', 'Choose a valid product and try again.')
  const brandValue = brandIds[0]?.value
  const brandId = parseQuoteId(brandValue)
  if (brandIds.length > 1 || (brandIds.length === 1 && brandValue !== '' && !brandId)) {
    invalid('brandId', 'Choose a valid brand and try again.')
  }

  const transactionId = await req.transactionID
  const sessions = (req.payload.db as Pick<PostgresAdapter, 'sessions'>).sessions
  const tx = transactionId && sessions[transactionId]?.db
  if (!tx) throw new APIError('The quote request form is temporarily unavailable.', 503)

  // Hold the parent and existing membership rows until submission commit. The FK blocks
  // new membership rows while the parent is locked, including when it has no brands.
  await tx.execute(sql`SELECT id FROM products WHERE id = ${productId} FOR UPDATE`)
  if (brandId) {
    await tx.execute(sql`SELECT id FROM brands WHERE id = ${brandId} FOR UPDATE`)
  }
  await tx.execute(sql`SELECT id FROM products_rels
    WHERE parent_id = ${productId} AND path = 'brand' FOR UPDATE`)

  const locale = req.locale === 'en' ? 'en' : 'vi'
  const product = await req.payload.findByID({
    collection: 'products',
    id: productId,
    req,
    locale,
    fallbackLocale: 'vi',
    depth: 0,
    draft: false,
    disableErrors: true,
    overrideAccess: false,
  })
  if (product?._status !== 'published') {
    invalid('productId', 'This product is no longer available. Refresh and try again.')
  }

  const brands = product.brand ?? []
  if ((brands.length > 0 && !brandId) || (brandId && !brands.includes(brandId))) {
    invalid('brandId', 'This brand is unavailable for this product. Refresh and choose again.')
  }

  const brand = brandId
    ? await req.payload.findByID({
        collection: 'brands',
        id: brandId,
        req,
        locale,
        fallbackLocale: 'vi',
        depth: 0,
        disableErrors: true,
        overrideAccess: false,
      })
    : null
  if (brandId && !brand) {
    invalid('brandId', 'This brand is unavailable for this product. Refresh and choose again.')
  }

  data.submissionData = [
    ...fields.filter(({ field }) => !snapshotFields.has(field)),
    { field: 'productId', value: String(productId) },
    { field: 'productName', value: product.name },
    ...(product.sku?.trim() ? [{ field: 'productSku', value: product.sku }] : []),
    ...(brand ? [{ field: 'brandId', value: String(brand.id) }] : []),
    { field: 'brandName', value: brand?.name ?? '' },
  ]
  return data
}
