import { sql, type PostgresAdapter } from '@payloadcms/db-postgres'
import { getPayload } from 'payload'
import config from '../src/payload.config'
import { inventoryLegacyProductMerges } from '../src/migrations/20261230_081401_product_brand_list'

async function main() {
  if (!process.env.DATABASE_URL) throw new Error('Set DATABASE_URL for the database being reviewed')
  if (process.env.PAYLOAD_DROP_DATABASE === 'true') {
    throw new Error('PAYLOAD_DROP_DATABASE must be off for a read-only preflight')
  }
  const payload = await getPayload({ config, disableOnInit: true })
  const db = payload.db as Pick<PostgresAdapter, 'drizzle' | 'pool'>
  try {
    const groups = await db.drizzle.transaction(
      async (transaction) => {
        await transaction.execute(sql`SET LOCAL TIME ZONE 'UTC'`)
        return inventoryLegacyProductMerges(transaction)
      },
      { accessMode: 'read only', isolationLevel: 'repeatable read' },
    )
    console.log(JSON.stringify(groups, null, 2))
  } finally {
    await payload.destroy()
    await db.pool.end()
  }
}

main().catch((error: unknown) => {
  console.error(error)
  process.exitCode = 1
})
