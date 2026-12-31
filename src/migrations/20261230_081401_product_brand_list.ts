import { type MigrateUpArgs, sql } from '@payloadcms/db-postgres'
import { createHash } from 'node:crypto'
import { productSkuKeySql as skuKey } from '../lib/payload/productSkuKeySql'
import {
  productAliasDigest,
  readProductMergeManifest,
  type ProductMergeManifest,
} from '../lib/payload/productMergeManifest'

type Db = MigrateUpArgs['db']
type Group = ProductMergeManifest['groups'][number]

export async function inventoryLegacyProductMerges(db: Db) {
  const { rows } = await db.execute<{
    sku: string
    sources: Group['sources']
    snapshot: string
  }>(sql`
    WITH duplicate_skus AS (
      SELECT ${skuKey} AS sku_key FROM products
      WHERE _status = 'published' AND ${skuKey} IS NOT NULL
      GROUP BY 1 HAVING count(*) > 1
    )
    SELECT d.sku_key AS sku,
      jsonb_agg(jsonb_build_object('id', p.id, 'slug', p.slug, 'status', p._status, 'brandId', p.brand_id)
                ORDER BY p.id) AS sources,
      jsonb_agg(jsonb_build_array(
        to_jsonb(p),
        (SELECT jsonb_agg(l ORDER BY l.id) FROM products_locales l WHERE l._parent_id = p.id),
        (SELECT jsonb_agg(r ORDER BY r.id) FROM products_rels r WHERE r.parent_id = p.id),
        (SELECT jsonb_agg(i ORDER BY i.id) FROM products_images i WHERE i._parent_id = p.id),
        (SELECT jsonb_agg(jsonb_build_array(to_jsonb(s),
          (SELECT jsonb_agg(sl ORDER BY sl.id) FROM products_specifications_locales sl
           WHERE sl._parent_id = s.id)) ORDER BY s.id)
         FROM products_specifications s WHERE s._parent_id = p.id),
        (SELECT jsonb_agg(jsonb_build_array(
          to_jsonb(v),
          (SELECT jsonb_agg(l ORDER BY l.id) FROM _products_v_locales l WHERE l._parent_id = v.id),
          (SELECT jsonb_agg(r ORDER BY r.id) FROM _products_v_rels r WHERE r.parent_id = v.id),
          (SELECT jsonb_agg(i ORDER BY i.id) FROM _products_v_version_images i WHERE i._parent_id = v.id),
          (SELECT jsonb_agg(jsonb_build_array(to_jsonb(s),
            (SELECT jsonb_agg(sl ORDER BY sl.id) FROM _products_v_version_specifications_locales sl
              WHERE sl._parent_id = s.id)) ORDER BY s.id)
            FROM _products_v_version_specifications s WHERE s._parent_id = v.id)
        ) ORDER BY v.id) FROM _products_v v WHERE v.parent_id = p.id)
      ) ORDER BY p.id)::text AS snapshot
    FROM duplicate_skus d JOIN products p ON ${skuKey} = d.sku_key
    WHERE p._status = 'published'
    GROUP BY d.sku_key ORDER BY d.sku_key
  `)
  return rows.map(({ sku, sources, snapshot }) => ({
    sku,
    sources,
    fingerprint: createHash('sha256').update(snapshot).digest('hex'),
  }))
}

async function verifyManifest(db: Db, manifest: ProductMergeManifest | null) {
  const groups = manifest?.groups ?? []
  const inventory = await inventoryLegacyProductMerges(db)
  if (groups.length !== inventory.length) {
    throw new Error(
      'Published SKU duplicates require an approved product merge manifest covering every group',
    )
  }

  const aliases = new Map(manifest?.aliases.map(({ slug, productId }) => [slug, productId]))
  for (const group of groups) {
    const observed = inventory.find(({ sku }) => sku === group.sku)
    const sources = new Map(observed?.sources.map((source) => [source.id, source]))
    const expectedBrands = new Set(observed?.sources.flatMap(({ brandId }) => brandId ?? []))
    if (
      observed?.fingerprint !== group.fingerprint ||
      sources.size !== group.sources.length ||
      expectedBrands.size !== group.brandIds.length ||
      !group.brandIds.every((brand) => expectedBrands.has(brand))
    ) {
      throw new Error(`Product merge manifest no longer matches inventory for SKU ${group.sku}`)
    }

    for (const source of group.sources) {
      const actual = sources.get(source.id)
      if (
        actual?.slug !== source.slug ||
        actual.status !== source.status ||
        actual.brandId !== source.brandId
      ) {
        throw new Error(`Product merge source ${source.id} differs from the approved manifest`)
      }
      if (source.id !== group.canonicalId && aliases.get(source.slug) !== group.canonicalId) {
        throw new Error(`Missing approved product alias for ${source.slug}`)
      }
    }
  }

  for (const [slug, id] of aliases) {
    const { rows } = await db.execute<{ slug: string }>(sql`
      SELECT slug FROM products WHERE id = ${id} AND _status = 'published'
    `)
    const target = rows[0]
    const retired = groups.some(
      (group) => group.canonicalId !== id && group.sources.some((source) => source.id === id),
    )
    if (!target?.slug || retired || aliases.has(target.slug)) {
      throw new Error(`Invalid product alias target for ${slug}`)
    }
    const collision = await db.execute(sql`
      SELECT 1 FROM products WHERE slug = ${slug} AND _status = 'published'
    `)
    const approvedSource = groups.some(
      (group) => group.canonicalId === id && group.sources.some((source) => source.slug === slug),
    )
    if (collision.rows.length && !approvedSource) {
      throw new Error(`Product alias conflicts with a published slug: ${slug}`)
    }
  }

  if (groups.length) {
    const inbound = await db.execute<{ relation: string }>(sql`
      SELECT conrelid::regclass::text AS relation FROM pg_constraint
      WHERE contype = 'f' AND confrelid = 'products'::regclass
    `)
    const known = new Set([
      'products_images',
      'products_specifications',
      'products_locales',
      'products_rels',
      '_products_v',
      'payload_locked_documents_rels',
    ])
    const unknown = inbound.rows.find(({ relation }) => !known.has(relation))
    if (unknown)
      throw new Error(`Review product references from ${unknown.relation} before merging`)

    const locks = await db.execute(sql`
      SELECT 1 FROM payload_locked_documents_rels
      WHERE products_id IN (${sql.join(
        groups.flatMap(({ sources }) => sources.map(({ id }) => sql`${id}`)),
        sql`, `,
      )})
      LIMIT 1
    `)
    if (locks.rows.length) throw new Error('Clear product editing locks in Payload before merging')
  }
  return groups
}

async function backfillBrands(db: Db, table: string, rels: string, column: string) {
  const source = sql.identifier(table)
  const relation = sql.identifier(rels)
  const brandId = sql.identifier(column)
  const drift = await db.execute(sql`
    SELECT r.parent_id FROM ${relation} r JOIN ${source} s ON s.id = r.parent_id
    WHERE r.path = 'brand'
    GROUP BY r.parent_id, s.${brandId}
    HAVING count(*) <> 1 OR s.${brandId} IS NULL OR
      NOT bool_and(r.brands_id IS NOT DISTINCT FROM s.${brandId} AND r."order" IS NOT DISTINCT FROM 1)
    LIMIT 1
  `)
  if (drift.rows.length) throw new Error(`Existing brand relations differ from ${table}`)

  await db.execute(sql`
    INSERT INTO ${relation} (parent_id, path, "order", brands_id)
    SELECT s.id, 'brand', 1, s.${brandId} FROM ${source} s
    WHERE s.${brandId} IS NOT NULL AND NOT EXISTS (
      SELECT 1 FROM ${relation} r WHERE r.parent_id = s.id AND r.path = 'brand'
    )
  `)
  const missing = await db.execute(sql`
    SELECT s.id FROM ${source} s
    WHERE s.${brandId} IS NOT NULL AND NOT EXISTS (
      SELECT 1 FROM ${relation} r WHERE r.parent_id = s.id AND r.path = 'brand'
      AND r.brands_id = s.${brandId} AND r."order" = 1
    ) LIMIT 1
  `)
  if (missing.rows.length) throw new Error(`Brand backfill incomplete for ${table}`)
}

async function mergeGroup(db: Db, group: Group) {
  const { canonicalId } = group
  const sourceIds = sql.join(
    group.sources.map(({ id }) => sql`${id}`),
    sql`, `,
  )
  for (const [locale, id] of Object.entries(group.locales)) {
    const localeCopy = await db.execute(sql`
      INSERT INTO products_locales
        (_parent_id, _locale, name, short_description, description, meta_title, meta_description)
      SELECT ${canonicalId}, _locale, name, short_description, description, meta_title, meta_description
      FROM products_locales WHERE _parent_id = ${id} AND _locale = ${locale}
      ON CONFLICT (_locale, _parent_id) DO UPDATE SET
        name = excluded.name, short_description = excluded.short_description,
        description = excluded.description, meta_title = excluded.meta_title,
        meta_description = excluded.meta_description
      RETURNING id
    `)
    if (localeCopy.rows.length !== 1)
      throw new Error(`Missing approved ${locale} product content for ${id}`)
  }

  if (group.categories === 'union') {
    await db.execute(sql`
      WITH missing AS (
        SELECT DISTINCT categories_id FROM products_rels r
        WHERE r.parent_id IN (${sourceIds}) AND r.path = 'categories' AND r.categories_id IS NOT NULL
        AND NOT EXISTS (
          SELECT 1 FROM products_rels c WHERE c.parent_id = ${canonicalId}
          AND c.path = 'categories' AND c.categories_id = r.categories_id
        )
      )
      INSERT INTO products_rels (parent_id, path, "order", categories_id)
      SELECT ${canonicalId}, 'categories', (
        SELECT COALESCE(max("order"), 0) FROM products_rels
        WHERE parent_id = ${canonicalId} AND path = 'categories'
      ) + row_number() OVER (ORDER BY categories_id), categories_id FROM missing
    `)
  }

  await db.execute(
    sql`DELETE FROM products_rels WHERE parent_id = ${canonicalId} AND path = 'brand'`,
  )
  for (const [index, id] of group.brandIds.entries()) {
    await db.execute(sql`
      INSERT INTO products_rels (parent_id, path, "order", brands_id)
      VALUES (${canonicalId}, 'brand', ${index + 1}, ${id})
    `)
  }
  await db.execute(sql`
    UPDATE products SET _status = 'draft' WHERE id IN (${sourceIds}) AND id <> ${canonicalId}
  `)
}

export async function up({ db }: MigrateUpArgs): Promise<void> {
  const manifest = await readProductMergeManifest()
  await db.execute(sql`
    SET LOCAL TIME ZONE 'UTC';
    LOCK TABLE brands, products, products_locales, products_rels, products_images,
      products_specifications, products_specifications_locales, _products_v, _products_v_rels,
      _products_v_locales, _products_v_version_images, _products_v_version_specifications,
      _products_v_version_specifications_locales,
      payload_locked_documents_rels IN SHARE ROW EXCLUSIVE MODE;
  `)
  const groups = await verifyManifest(db, manifest)

  await db.execute(sql`
    ALTER TABLE "products_rels" ADD COLUMN "brands_id" integer;
    ALTER TABLE "_products_v_rels" ADD COLUMN "brands_id" integer;
    ALTER TABLE "products_rels" ADD CONSTRAINT "products_rels_brands_fk" FOREIGN KEY ("brands_id") REFERENCES "public"."brands"("id") ON DELETE cascade ON UPDATE no action;
    ALTER TABLE "_products_v_rels" ADD CONSTRAINT "_products_v_rels_brands_fk" FOREIGN KEY ("brands_id") REFERENCES "public"."brands"("id") ON DELETE cascade ON UPDATE no action;
    CREATE INDEX "products_rels_brands_id_idx" ON "products_rels" USING btree ("brands_id");
    CREATE INDEX "_products_v_rels_brands_id_idx" ON "_products_v_rels" USING btree ("brands_id");
  `)

  await backfillBrands(db, 'products', 'products_rels', 'brand_id')
  await backfillBrands(db, '_products_v', '_products_v_rels', 'version_brand_id')
  for (const group of groups) await mergeGroup(db, group)

  await db.execute(sql`
    UPDATE products SET sku = ${skuKey} WHERE sku COLLATE "C" IS DISTINCT FROM ${skuKey};
    CREATE UNIQUE INDEX products_published_sku_key_uidx ON products ((${skuKey}))
      WHERE _status = 'published' AND ${skuKey} IS NOT NULL;
    ALTER TABLE "products" DROP COLUMN "brand_id";
    ALTER TABLE "_products_v" DROP COLUMN "version_brand_id";
  `)
  const digest = sql.raw(`'${productAliasDigest(manifest)}'`)
  await db.execute(sql`COMMENT ON INDEX products_published_sku_key_uidx IS ${digest}`)
}

export async function down(): Promise<void> {
  throw new Error(
    'Restore the verified pre-migration backup with the matching app version to roll back product merges',
  )
}
