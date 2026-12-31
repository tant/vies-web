// @vitest-environment node

import { execFile } from 'node:child_process'
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { promisify } from 'node:util'
import type { PostgresAdapter } from '@payloadcms/db-postgres'
import { getPayload, type Migration } from 'payload'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import { migrations } from '@/migrations'
import { inventoryLegacyProductMerges } from '@/migrations/20261230_081401_product_brand_list'
import {
  type ProductMergeManifest,
  verifyProductAliasManifest,
} from '@/lib/payload/productMergeManifest'
import { startDisposablePostgres } from '../helpers/disposablePostgres'

const registeredMigrations = migrations as Migration[]
const legacyMigrations = registeredMigrations.slice(0, 2)
const run = promisify(execFile)

// VIES_TEST_PHASE_2=1 pnpm test:int tests/int/product-schema-phase-2.int.spec.ts
describe.runIf(process.env.VIES_TEST_PHASE_2 === '1')('Phase 2 product schema', () => {
  let postgres: Awaited<ReturnType<typeof startDisposablePostgres>> | undefined
  const instances = new Set<Awaited<ReturnType<typeof getPayload>>>()

  beforeAll(async () => {
    postgres = await startDisposablePostgres()
  }, 60_000)

  afterAll(async () => {
    try {
      await Promise.all(
        Array.from(instances, async (payload) => {
          await payload.destroy()
          await (payload.db as PostgresAdapter & typeof payload.db).pool.end()
        }),
      )
    } finally {
      await postgres?.stop()
    }
  }, 15_000)

  async function connect(database: string, key = database) {
    if (!postgres) throw new Error('The disposable Postgres container did not start')
    const { host, port, user, password } = postgres
    const config = await (await import('@/payload.config')).default
    const payload = await getPayload({
      key: `phase-2-${port}-${key}`,
      config: {
        ...config,
        secret: 'phase-2-disposable-db',
        db: {
          ...config.db,
          init(args) {
            const adapter = config.db.init(args) as PostgresAdapter
            adapter.poolOptions = { host, port, user, password, database }
            adapter.disableCreateDatabase = true
            return adapter
          },
        },
      },
    })
    instances.add(payload)
    return { payload, db: payload.db as PostgresAdapter & typeof payload.db }
  }

  function fixtureEnvironment(manifestPath: string) {
    if (!postgres) throw new Error('The disposable Postgres container did not start')
    const { host, port, user, password } = postgres
    return {
      ...process.env,
      DATABASE_URL: `postgresql://${user}:${password}@${host}:${port}/postgres`,
      PAYLOAD_DROP_DATABASE: 'false',
      PAYLOAD_SECRET: 'phase-2-disposable-db',
      VIES_PRODUCT_MERGE_MANIFEST: manifestPath,
    }
  }

  async function migrateLegacyFixture(manifestPath: string) {
    return run('pnpm', ['migrate'], {
      env: fixtureEnvironment(manifestPath),
      timeout: 10_000,
    })
  }

  it('requires approval on legacy data, merges once, and preserves history and reviewed references on rerun', async () => {
    const { payload, db } = await connect('postgres')
    await db.migrate({ migrations: legacyMigrations })
    await db.pool.query(
      await readFile(new URL('../fixtures/phase-2-legacy-products.sql', import.meta.url), 'utf8'),
    )

    const products = await db.pool.query(
      'SELECT id, sku, brand_id AS brand FROM products WHERE _status = $1 ORDER BY id',
      ['published'],
    )
    expect(products.rows).toEqual([
      { id: 101, sku: '6205', brand: 11 },
      { id: 102, sku: ' 6205 ', brand: 12 },
      { id: 103, sku: '\t6205\n', brand: 11 },
      { id: 104, sku: '  ', brand: null },
    ])

    const versions = await db.pool.query(`
      SELECT v.id, v.parent_id AS parent, v.version_brand_id AS brand,
             r.categories_id AS category, i.image_id AS image
      FROM _products_v v
      LEFT JOIN _products_v_rels r ON r.parent_id = v.id AND r.path = 'categories'
      LEFT JOIN _products_v_version_images i ON i._parent_id = v.id
      ORDER BY v.id
    `)
    expect(versions.rows).toEqual([
      { id: 201, parent: 102, brand: 13, category: 21, image: 31 },
      { id: 202, parent: 102, brand: null, category: null, image: null },
    ])
    const [inventory] = await inventoryLegacyProductMerges(db.drizzle)
    expect(inventory?.sku).toBe('6205')
    const preflight = await run('pnpm', ['exec', 'tsx', 'scripts/preflightProductMerge.ts'], {
      env: fixtureEnvironment(''),
      timeout: 10_000,
    })
    expect(preflight.stdout).toContain(inventory.fingerprint)
    const manifest: ProductMergeManifest = {
      approvedBy: 'Fixture data reviewer',
      approvedAt: '2026-12-30T00:00:00Z',
      aliases: [
        { slug: '6205-skf', productId: 101 },
        { slug: '6205-fag-cu', productId: 101 },
      ],
      groups: [
        {
          ...inventory,
          canonicalId: 101,
          brandIds: [11, 12],
          locales: { vi: 101, en: 102 },
          sharedFields: 'keep-canonical',
          categories: 'union',
          retirement: 'keep-draft',
          history: 'keep-parent',
          references: 'reviewed',
        },
      ],
    }
    const tempDir = await mkdtemp(join(tmpdir(), 'vies-phase-2-'))
    try {
      const manifestPath = join(tempDir, 'approved-merge.json')
      await expect(migrateLegacyFixture('')).rejects.toMatchObject({
        stdout: expect.stringContaining('require an approved product merge manifest'),
      })
      await writeFile(manifestPath, JSON.stringify(manifest))
      await db.pool.query(
        "UPDATE _products_v_locales SET version_name = 'Edited' WHERE _parent_id = 201 AND _locale = 'vi'",
      )
      await expect(migrateLegacyFixture(manifestPath)).rejects.toMatchObject({
        stdout: expect.stringContaining('no longer matches inventory'),
      })
      await db.pool.query(
        "UPDATE _products_v_locales SET version_name = 'Vòng bi NTN' WHERE _parent_id = 201 AND _locale = 'vi'",
      )
      await db.pool.query("UPDATE products_images SET image_id = NULL WHERE id = 'retired-bearing'")
      await expect(migrateLegacyFixture(manifestPath)).rejects.toMatchObject({
        stdout: expect.stringContaining('no longer matches inventory'),
      })
      await db.pool.query("UPDATE products_images SET image_id = 31 WHERE id = 'retired-bearing'")
      expect(
        (await db.pool.query('SELECT id, brand_id AS brand FROM products ORDER BY id')).rows,
      ).toEqual(products.rows.map(({ id, brand }) => ({ id, brand })))

      await db.pool.query(`
        CREATE FUNCTION fail_fixture_retirement() RETURNS trigger LANGUAGE plpgsql AS $$
        BEGIN RAISE EXCEPTION 'Fixture retirement interrupted'; END
        $$;
        CREATE TRIGGER fail_fixture_retirement BEFORE UPDATE OF _status ON products
          FOR EACH ROW WHEN (OLD.id = 102) EXECUTE FUNCTION fail_fixture_retirement();
      `)
      await expect(migrateLegacyFixture(manifestPath)).rejects.toMatchObject({
        stdout: expect.stringContaining('Fixture retirement interrupted'),
      })
      expect(await inventoryLegacyProductMerges(db.drizzle)).toEqual([inventory])
      expect(
        (
          await db.pool.query(
            "SELECT 1 FROM information_schema.columns WHERE table_name = 'products_rels' AND column_name = 'brands_id'",
          )
        ).rows,
      ).toEqual([])
      await db.pool.query(
        'DROP TRIGGER fail_fixture_retirement ON products; DROP FUNCTION fail_fixture_retirement();',
      )

      await migrateLegacyFixture(manifestPath)
      vi.stubEnv('VIES_PRODUCT_MERGE_MANIFEST', '')
      await expect(connect('postgres', 'runtime')).rejects.toThrow('do not match')
      vi.stubEnv('VIES_PRODUCT_MERGE_MANIFEST', manifestPath)
      await expect(verifyProductAliasManifest(db)).resolves.toBeUndefined()
      await writeFile(
        manifestPath,
        JSON.stringify({ ...manifest, aliases: [{ slug: 'wrong', productId: 101 }] }),
      )
      await expect(connect('postgres', 'runtime')).rejects.toThrow('do not match')
      await writeFile(manifestPath, JSON.stringify(manifest))
      await expect(connect('postgres', 'runtime')).resolves.toBeDefined()
      const canonical = await payload.findByID({
        collection: 'products',
        id: 101,
        depth: 0,
        locale: 'en',
      })
      expect(canonical).toMatchObject({
        slug: '6205-chinh',
        sku: '6205',
        brand: [11, 12],
        categories: [21],
        name: 'SKF bearing',
        _status: 'published',
      })
      const populated = await payload.findByID({
        collection: 'products',
        id: 101,
        depth: 1,
        locale: 'vi',
      })
      expect(populated).toMatchObject({ name: 'Vòng bi FAG', brand: [{ id: 11 }, { id: 12 }] })
      expect(await payload.findByID({ collection: 'products', id: 104, depth: 0 })).toMatchObject({
        sku: null,
        brand: [],
      })
      const retired = await db.pool.query(
        'SELECT id, _status FROM products WHERE id IN (102, 103) ORDER BY id',
      )
      expect(retired.rows).toEqual([
        { id: 102, _status: 'draft' },
        { id: 103, _status: 'draft' },
      ])
      const images = await db.pool.query('SELECT _parent_id, image_id FROM products_images')
      expect(images.rows).toEqual([{ _parent_id: 102, image_id: 31 }])
      const history = await db.pool.query(`
        SELECT v.id, v.parent_id AS parent, r.brands_id AS brand, r."order",
               c.categories_id AS category, i.image_id AS image, v.version_sku AS sku
        FROM _products_v v
        LEFT JOIN _products_v_rels r ON r.parent_id = v.id AND r.path = 'brand'
        LEFT JOIN _products_v_rels c ON c.parent_id = v.id AND c.path = 'categories'
        LEFT JOIN _products_v_version_images i ON i._parent_id = v.id
        ORDER BY v.id
      `)
      expect(history.rows).toEqual([
        { id: 201, parent: 102, brand: 13, order: 1, category: 21, image: 31, sku: ' 6205 ' },
        {
          id: 202,
          parent: 102,
          brand: null,
          order: null,
          category: null,
          image: null,
          sku: ' 6205 ',
        },
      ])
      expect(
        (
          await db.pool.query(
            'SELECT field, value FROM form_submissions_submission_data ORDER BY "_order"',
          )
        ).rows,
      ).toEqual([
        { field: 'productName', value: 'Vòng bi SKF' },
        { field: 'productSku', value: ' 6205 ' },
      ])

      const snapshot = () =>
        db.pool
          .query(
            `
        SELECT (SELECT jsonb_agg(p ORDER BY p.id) FROM products p) AS products,
          (SELECT jsonb_agg(r ORDER BY r.id) FROM products_rels r) AS rels,
          (SELECT jsonb_agg(v ORDER BY v.id) FROM _products_v v) AS versions,
          (SELECT jsonb_agg(r ORDER BY r.id) FROM _products_v_rels r) AS version_rels,
          (SELECT jsonb_agg(m ORDER BY m.id) FROM payload_migrations m) AS migrations
      `,
          )
          .then(({ rows }) => rows)
      const beforeRerun = await snapshot()
      await migrateLegacyFixture(manifestPath)
      expect(await snapshot()).toEqual(beforeRerun)

      await expect(
        payload.update({
          collection: 'products',
          id: 104,
          data: { name: 'Vòng bi', brand: [12, 11, 12] },
          depth: 0,
        }),
      ).resolves.toMatchObject({ brand: [12, 11] })
      await expect(
        payload.findByID({ collection: 'products', id: 104, depth: 0 }),
      ).resolves.toMatchObject({ brand: [12, 11] })
      await expect(
        payload.update({ collection: 'products', id: 104, data: { brand: [999] } }),
      ).rejects.toThrow()
      await expect(
        payload.findByID({ collection: 'products', id: 104, depth: 0 }),
      ).resolves.toMatchObject({ brand: [12, 11] })
    } finally {
      vi.unstubAllEnvs()
      await rm(tempDir, { recursive: true, force: true })
    }
  }, 40_000)

  it('accepts two drafts for the same trimmed SKU and lets only one publish', async () => {
    const { db: admin } = await connect('postgres')
    await admin.pool.query('CREATE DATABASE phase_2_publish')
    const { payload, db } = await connect('phase_2_publish')
    await db.migrate({ migrations: registeredMigrations })

    const drafts = await Promise.all(
      ['\t6205', '6205\u00a0'].map((sku, index) =>
        payload.create({
          collection: 'products',
          data: { name: `Race fixture ${index}`, slug: `race-fixture-${index}`, sku },
          draft: true,
        }),
      ),
    )
    expect(drafts.map((doc) => doc._status)).toEqual(['draft', 'draft'])

    const results = await Promise.allSettled(
      drafts.map(({ id }) =>
        payload.update({
          collection: 'products',
          id,
          draft: false,
          data: { _status: 'published' },
        }),
      ),
    )
    const published = results.filter((result) => result.status === 'fulfilled')
    const rejected = results.filter((result) => result.status === 'rejected')
    expect(published).toHaveLength(1)
    expect(published[0]?.value).toMatchObject({ sku: '6205', _status: 'published' })
    expect(rejected).toHaveLength(1)
    const error = rejected[0]?.reason
    const conflict = JSON.stringify({ message: error?.message, data: error?.data })
    expect(conflict).toMatch(/sku/i)
    expect(conflict).not.toMatch(/23505|failed query|duplicate key value/i)

    const rows = await db.pool.query("SELECT sku FROM products WHERE _status = 'published'")
    expect(rows.rows).toEqual([{ sku: '6205' }])

    const another = await payload.create({
      collection: 'products',
      data: {
        name: 'Existing product',
        slug: 'existing-product',
        sku: 'existing',
        _status: 'published',
      },
    })
    await expect(
      payload.update({
        collection: 'products',
        id: another.id,
        draft: true,
        data: { sku: ' 6205 ' },
      }),
    ).resolves.toMatchObject({ sku: '6205', _status: 'draft' })
    await expect(
      payload.findByID({
        collection: 'products',
        id: another.id,
        draft: false,
      }),
    ).resolves.toMatchObject({ sku: 'existing', _status: 'published' })

    for (const sku of ['\t6205', '\n6205', '\u00a06205', '6205\uFEFF']) {
      await expect(
        db.pool.query("INSERT INTO products (sku, _status) VALUES ($1, 'published')", [sku]),
      ).rejects.toMatchObject({ code: '23505', constraint: 'products_published_sku_key_uidx' })
    }
    for (const sku of [
      'AB',
      'ab',
      'TMFT 36',
      'TMFT36',
      '6205-Z',
      '6205-2RS',
      ' ',
      '\u00a0',
      null,
    ]) {
      await expect(
        db.pool.query("INSERT INTO products (sku, _status) VALUES ($1, 'published')", [sku]),
      ).resolves.toMatchObject({ rowCount: 1 })
    }
  }, 20_000)
})
