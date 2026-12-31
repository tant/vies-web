import type { PostgresAdapter } from '@payloadcms/db-postgres'
import { createHash } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import { normalizeProductSku } from './productSku'

type ProductMergeGroup = {
  sku: string
  canonicalId: number
  sources: { id: number; slug: string; status: 'published'; brandId: number | null }[]
  fingerprint: string
  brandIds: number[]
  locales: { vi: number; en: number }
  sharedFields: 'keep-canonical'
  categories: 'keep-canonical' | 'union'
  retirement: 'keep-draft'
  history: 'keep-parent'
  references: 'reviewed'
}

export type ProductMergeManifest = {
  approvedBy: string
  approvedAt: string
  groups: ProductMergeGroup[]
  aliases: { slug: string; productId: number }[]
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value)

const isId = (value: unknown): value is number =>
  typeof value === 'number' && Number.isSafeInteger(value) && value > 0

const isSlug = (value: unknown): value is string =>
  typeof value === 'string' && /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(value)

function isGroup(value: unknown): value is ProductMergeGroup {
  if (
    !isRecord(value) ||
    typeof value.sku !== 'string' ||
    normalizeProductSku(value.sku) !== value.sku ||
    !isId(value.canonicalId) ||
    typeof value.fingerprint !== 'string' ||
    !/^[0-9a-f]{64}$/.test(value.fingerprint) ||
    !Array.isArray(value.sources) ||
    !Array.isArray(value.brandIds) ||
    !value.brandIds.every(isId) ||
    new Set(value.brandIds).size !== value.brandIds.length ||
    !isRecord(value.locales) ||
    value.sharedFields !== 'keep-canonical' ||
    (value.categories !== 'keep-canonical' && value.categories !== 'union') ||
    value.retirement !== 'keep-draft' ||
    value.history !== 'keep-parent' ||
    value.references !== 'reviewed'
  ) {
    return false
  }

  const ids = new Set<number>()
  for (const source of value.sources) {
    if (
      !isRecord(source) ||
      !isId(source.id) ||
      !isSlug(source.slug) ||
      source.status !== 'published' ||
      (source.brandId !== null && !isId(source.brandId)) ||
      ids.has(source.id)
    ) {
      return false
    }
    ids.add(source.id)
  }

  return (
    ids.size >= 2 &&
    ids.has(value.canonicalId) &&
    isId(value.locales.vi) &&
    ids.has(value.locales.vi) &&
    isId(value.locales.en) &&
    ids.has(value.locales.en)
  )
}

function isManifest(value: unknown): value is ProductMergeManifest {
  if (
    !isRecord(value) ||
    typeof value.approvedBy !== 'string' ||
    !value.approvedBy.trim() ||
    typeof value.approvedAt !== 'string' ||
    !Number.isFinite(Date.parse(value.approvedAt)) ||
    !Array.isArray(value.groups) ||
    !value.groups.every(isGroup) ||
    !Array.isArray(value.aliases)
  ) {
    return false
  }

  const ids = value.groups.flatMap((group) => group.sources.map(({ id }) => id))
  if (new Set(ids).size !== ids.length) return false

  const slugs = new Set<string>()
  for (const alias of value.aliases) {
    if (
      !isRecord(alias) ||
      !isSlug(alias.slug) ||
      !isId(alias.productId) ||
      slugs.has(alias.slug)
    ) {
      return false
    }
    slugs.add(alias.slug)
  }

  return new Set(value.groups.map(({ sku }) => sku)).size === value.groups.length
}

export async function readProductMergeManifest(): Promise<ProductMergeManifest | null> {
  const path = process.env.VIES_PRODUCT_MERGE_MANIFEST
  if (!path) return null

  const manifest: unknown = JSON.parse(await readFile(path, 'utf8'))
  if (!isManifest(manifest)) throw new Error('Invalid approved product merge manifest')
  return manifest
}

export function productAliasDigest(manifest: ProductMergeManifest | null): string {
  const aliases = (manifest?.aliases ?? [])
    .map(({ slug, productId }) => [slug, productId] as const)
    .sort(([left], [right]) => (left < right ? -1 : Number(left > right)))
  return createHash('sha256').update(JSON.stringify(aliases)).digest('hex')
}

export async function verifyProductAliasManifest(db: Pick<PostgresAdapter, 'pool'>): Promise<void> {
  const {
    rows: [index],
  } = await db.pool.query<{ exists: boolean; digest: string | null }>(`
    SELECT to_regclass('public.products_published_sku_key_uidx') IS NOT NULL AS exists,
      obj_description(to_regclass('public.products_published_sku_key_uidx'), 'pg_class') AS digest
  `)
  if (!index?.exists) return

  const digest = productAliasDigest(await readProductMergeManifest())
  if (index.digest !== digest)
    throw new Error('Configured product aliases do not match the approved migration manifest')
}
