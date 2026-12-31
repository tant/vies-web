import { sql, type PostgresAdapter } from '@payloadcms/db-postgres'
import { ValidationError, type Payload, type PayloadRequest } from 'payload'
import { productSkuKeySql } from './productSkuKeySql'

export const assertUniquePublishedProductSku = async (
  payload: Payload,
  sku: string | null,
  except?: { id: number } | { slug: string },
  req?: PayloadRequest,
) => {
  if (sku === null) return

  const adapter = payload.db as Pick<PostgresAdapter, 'drizzle' | 'sessions'>
  const transactionID = await req?.transactionID
  const db =
    (transactionID == null ? undefined : adapter.sessions[transactionID]?.db) ??
    adapter.drizzle
  const excluded =
    except === undefined
      ? sql` `
      : 'id' in except
        ? sql`AND id <> ${except.id}`
        : sql`AND slug COLLATE "C" <> ${except.slug}`

  const { rows } = await db.execute(sql`
    SELECT id FROM products
    WHERE _status = 'published'
      AND ${productSkuKeySql} = ${sku}
      ${excluded}
    LIMIT 1
  `)

  if (rows.length) {
    throw new ValidationError({
      collection: 'products',
      errors: [{ path: 'sku', message: `SKU "${sku}" is already used by a published product.` }],
      req,
    })
  }
}
