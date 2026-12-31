import 'dotenv/config'
import { getPayload } from 'payload'
import type { PostgresAdapter } from '@payloadcms/db-postgres'
import { parseQuoteId } from '../src/lib/payload/quoteForm'
import { updateQuoteForm } from '../src/lib/payload/updateQuoteForm'

async function main() {
  const id = parseQuoteId(process.env.QUOTE_REQUEST_FORM_ID)
  if (!id)
    throw new Error('Set QUOTE_REQUEST_FORM_ID to the confirmed form ID for this environment.')
  const args = process.argv.slice(2)
  if (args.some((arg) => arg !== '--apply'))
    throw new Error('Usage: tsx scripts/updateQuoteForm.ts [--apply]')

  const { default: config } = await import('../src/payload.config')
  const payload = await getPayload({ config })
  try {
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
