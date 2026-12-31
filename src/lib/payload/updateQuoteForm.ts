import type { Payload } from 'payload'
import { quoteFormFields, quoteFormTitle } from './quoteForm'

export async function updateQuoteForm(payload: Payload, id: number, apply: boolean) {
  const form = await payload.findByID({ collection: 'forms', id, depth: 0 })
  if (form.title !== quoteFormTitle)
    throw new Error(`Form ${id} is not titled "${quoteFormTitle}".`)

  const fields = form.fields ?? []
  const missing = quoteFormFields.filter(({ name }) => {
    const matches = fields.filter((field) => 'name' in field && field.name === name)
    if (matches.length > 1 || (matches.length === 1 && matches[0].blockType !== 'text')) {
      throw new Error(`Form ${id} has an incompatible field named "${name}".`)
    }
    return matches.length === 0
  })

  if (apply && missing.length) {
    await payload.update({
      collection: 'forms',
      id,
      depth: 0,
      data: { fields: [...fields, ...missing] },
    })
  }

  return {
    id,
    title: form.title,
    fields: fields.flatMap((field) =>
      'name' in field ? [{ name: field.name, label: field.label }] : [],
    ),
    missing: missing.map(({ name }) => name),
    emailTemplateCount: form.emails?.length ?? 0,
  }
}
