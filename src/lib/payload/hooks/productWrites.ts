import {
  ValidationError,
  type CollectionBeforeChangeHook,
  type CollectionBeforeDeleteHook,
  type CollectionBeforeOperationHook,
  type RequestContext,
} from 'payload'
import type { Product } from '@/payload-types'
import { readProductMergeManifest } from '../productMergeManifest'
import { assertUniquePublishedProductSku } from '../assertUniquePublishedProductSku'
import { normalizeProductSku } from '../productSku'

const draftOnlyWrites = new WeakMap<RequestContext, boolean>()

export const trackProductDraftWrite: CollectionBeforeOperationHook<'products'> = ({
  args,
  context,
  operation,
}) => {
  if (operation === 'restoreVersion') {
    draftOnlyWrites.set(context, Boolean(args.draft))
  } else if (operation === 'create' || operation === 'update') {
    draftOnlyWrites.set(context, Boolean(args.draft && args.data._status !== 'published'))
  }
}

export const validateProductWrite: CollectionBeforeChangeHook<Product> = async ({
  data,
  originalDoc,
  req,
  context,
}) => {
  const draftOnly = draftOnlyWrites.get(context) ?? false
  const status = data._status === undefined ? originalDoc?._status : data._status
  const slug = data.slug ?? originalDoc?.slug
  const id = originalDoc?.id
  const manifest = await readProductMergeManifest()

  if (
    manifest?.aliases.some((alias) => alias.slug === slug) &&
    (slug !== originalDoc?.slug || (!draftOnly && status === 'published'))
  ) {
    throw new ValidationError({
      collection: 'products',
      errors: [{ path: 'slug', message: 'This slug is reserved for a product redirect.' }],
      req,
    })
  }

  if (
    !draftOnly &&
    status !== 'published' &&
    manifest?.aliases.some((alias) => alias.productId === id)
  ) {
    throw new ValidationError({
      collection: 'products',
      errors: [{ path: '_status', message: 'A product with redirects must remain published.' }],
      req,
    })
  }

  const sku = data.sku === undefined ? originalDoc?.sku : data.sku
  if (!draftOnly && status === 'published' && (typeof sku === 'string' || sku == null)) {
    await assertUniquePublishedProductSku(
      req.payload,
      normalizeProductSku(sku),
      id === undefined ? undefined : { id },
      req,
    )
  }

  return data
}

export const preventDeletingProductWithAliases: CollectionBeforeDeleteHook = async ({
  id,
  req,
}) => {
  const manifest = await readProductMergeManifest()
  if (manifest?.aliases.some((alias) => alias.productId === Number(id))) {
    throw new ValidationError({
      collection: 'products',
      errors: [{ path: 'slug', message: 'A product with redirects cannot be deleted.' }],
      req,
    })
  }
}
