import 'dotenv/config'
import { getPayload } from 'payload'
import type { PostgresAdapter } from '@payloadcms/db-postgres'
import { findQuoteFormId } from '../src/lib/payload/quoteForm'
import { updateQuoteForm } from '../src/lib/payload/updateQuoteForm'

async function main() {
  const args = process.argv.slice(2)
  if (args.some((arg) => arg !== '--apply'))
    throw new Error('Usage: tsx scripts/updateQuoteForm.ts [--apply]')

  const { default: config } = await import('../src/payload.config')
  const payload = await getPayload({ config })
  try {
    const id = await findQuoteFormId(payload)
    if (id === undefined) throw new Error('Expected exactly one form titled "Quote Request".')

    const apply = args.includes('--apply')
    const report = await updateQuoteForm(payload, id, apply)
    console.log(JSON.stringify({ applied: apply, ...report }, null, 2))
  } finally {
    await payload.destroy()
    await (payload.db as Pick<PostgresAdapter, 'pool'>).pool.end()
  }
}

main().catch((error: unknown) => {
  console.error(error)
  process.exitCode = 1
})
