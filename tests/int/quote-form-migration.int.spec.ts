// @vitest-environment node

import type { PostgresAdapter } from '@payloadcms/db-postgres'
import {
  commitTransaction,
  createLocalReq,
  getPayload,
  initTransaction,
  killTransaction,
  type Migration,
  type Payload,
} from 'payload'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { quoteFormFields, quoteFormTitle } from '@/lib/payload/quoteForm'
import { migrations } from '@/migrations'
import type { Form } from '@/payload-types'
import { startDisposablePostgres } from '../helpers/disposablePostgres'

const baseline = migrations.filter(({ name }) => name <= '20261230_081401_product_brand_list')
const quoteMigration = migrations.find(({ name }) => name.endsWith('_quote_form_fields'))
const confirmationMessage = {
  root: {
    type: 'root',
    children: [{ type: 'paragraph', version: 1, children: [{ type: 'text', text: 'Thank you', version: 1 }] }],
    direction: null,
    format: '' as const,
    indent: 0,
    version: 1,
  },
}

// VIES_TEST_QUOTE_MIGRATION=1 pnpm test:int tests/int/quote-form-migration.int.spec.ts
describe.runIf(process.env.VIES_TEST_QUOTE_MIGRATION === '1')('Quote form deployment migration', () => {
  let postgres: Awaited<ReturnType<typeof startDisposablePostgres>> | undefined
  let payload: Payload
  let db: PostgresAdapter & Payload['db']

  async function connect(key: string) {
    if (!postgres) throw new Error('The disposable Postgres container did not start')
    const { host, port, user, password } = postgres
    const config = await (await import('@/payload.config')).default
    return getPayload({
      key: `quote-migration-${port}-${key}`,
      config: {
        ...config,
        secret: 'quote-migration-disposable-db',
        db: {
          ...config.db,
          init(args) {
            const adapter = config.db.init(args) as PostgresAdapter
            adapter.poolOptions = { host, port, user, password, database: 'postgres' }
            adapter.disableCreateDatabase = true
            return adapter
          },
        },
      },
    })
  }

  beforeAll(async () => {
    postgres = await startDisposablePostgres()
    payload = await connect('baseline')
    db = payload.db as typeof db
    await db.migrate({ migrations: baseline as Migration[] })
  }, 60_000)

  afterAll(async () => {
    try {
      await payload?.destroy()
      await db?.pool.end()
    } finally {
      await postgres?.stop()
    }
  }, 15_000)

  async function rerunUpgrade() {
    if (!quoteMigration) throw new Error('Quote form migration is not registered')
    const req = await createLocalReq({}, payload)
    await initTransaction(req)
    try {
      await quoteMigration.up({ db: db.sessions[(await req.transactionID)!].db, payload, req })
      await commitTransaction(req)
    } catch (error) {
      await killTransaction(req)
      throw error
    }
  }

  const createForm = (title: string, fields: NonNullable<Form['fields']>) =>
    payload.create({
      collection: 'forms',
      data: {
        title,
        fields,
        confirmationMessage,
        emails: [{ subject: 'Existing email subject', emailTo: 'quotes@example.invalid', message: confirmationMessage }],
      },
    })

  it('upgrades the existing form through the registered deploy migrations and preserves existing data', async () => {
    const contact = await createForm('Contact', [{ blockType: 'email', name: 'email' }])
    const created = await createForm(quoteFormTitle, [
      { blockType: 'text', name: 'name', label: 'Tên', defaultValue: 'Tên tiếng Việt', required: true },
      { blockType: 'textarea', name: 'note', label: 'Ghi chú' },
    ])
    const originalVi = await payload.findByID({ collection: 'forms', id: created.id, locale: 'vi' })
    await db.pool.query(
      "INSERT INTO forms_blocks_text_locales (_parent_id, _locale, label, default_value) VALUES ($1, 'en', 'Name', 'English value')",
      [created.fields?.[0].id],
    )
    const originalEn = await payload.findByID({ collection: 'forms', id: created.id, locale: 'en' })
    const { rows: [historicalQuote] } = await db.pool.query<{ id: number; form_id: number }>(
      'INSERT INTO form_submissions (form_id) VALUES ($1) RETURNING id, form_id',
      [created.id],
    )

    const originalNodeEnv = process.env.NODE_ENV
    let deployed: Payload | undefined
    try {
      Object.assign(process.env, { NODE_ENV: 'production' })
      deployed = await connect('production')
    } finally {
      Object.assign(process.env, { NODE_ENV: originalNodeEnv })
      if (deployed) {
        await deployed.destroy()
        await (deployed.db as typeof db).pool.end()
      }
    }
    const readQuote = () =>
      payload.findByID({ collection: 'forms', id: created.id, locale: 'vi' })
    const upgraded = await readQuote()
    expect(upgraded.fields?.slice(0, 2)).toEqual(originalVi.fields)
    expect(upgraded.fields?.slice(2)).toMatchObject(quoteFormFields)
    expect(upgraded.emails).toEqual(originalVi.emails)
    const en = await payload.findByID({ collection: 'forms', id: created.id, locale: 'en' })
    expect(en.fields?.slice(0, 2)).toEqual(originalEn.fields)
    expect(
      (await db.pool.query('SELECT id, form_id FROM form_submissions WHERE id = $1', [historicalQuote.id])).rows,
    ).toEqual([historicalQuote])
    expect(await payload.findByID({ collection: 'forms', id: contact.id })).toEqual(contact)

    await rerunUpgrade()
    expect(await readQuote()).toEqual(upgraded)
    await payload.delete({ collection: 'form-submissions', id: historicalQuote.id })
    await payload.delete({ collection: 'forms', id: created.id })
  })

  it('accepts a database with no quote form', async () => {
    await expect(rerunUpgrade()).resolves.toBeUndefined()
    expect(
      (await payload.count({ collection: 'forms', where: { title: { equals: quoteFormTitle } } })).totalDocs,
    ).toBe(0)
  })

  it('rejects ambiguous or incompatible form configuration before writing', async () => {
    const quote = await createForm(quoteFormTitle, [{ blockType: 'number', name: 'brandId' }])
    const duplicate = await createForm(quoteFormTitle, [{ blockType: 'text', name: 'name' }])
    await expect(rerunUpgrade()).rejects.toThrow(/multiple.*Quote Request/i)
    await payload.delete({ collection: 'forms', id: duplicate.id })
    await expect(rerunUpgrade()).rejects.toThrow(/incompatible.*brandId/i)
    expect(await payload.findByID({ collection: 'forms', id: quote.id })).toEqual(quote)
  })
})
