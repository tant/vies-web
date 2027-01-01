import { randomBytes } from 'node:crypto'
import { sql, type MigrateDownArgs, type MigrateUpArgs } from '@payloadcms/db-postgres'
import { quoteFormFields, quoteFormTitle } from '../lib/payload/quoteForm'

const otherBlockTypes = ['checkbox', 'country', 'email', 'message', 'number', 'select', 'state', 'textarea']

export async function up({ db }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`LOCK TABLE forms IN SHARE ROW EXCLUSIVE MODE`)
  const { rows: forms } = await db.execute<{ id: number }>(sql`
    SELECT id FROM forms WHERE title = ${quoteFormTitle} ORDER BY id LIMIT 2
  `)
  if (forms.length > 1) {
    throw new Error(`Multiple "${quoteFormTitle}" forms found (IDs ${forms.map(({ id }) => id).join(', ')})`)
  }
  if (!forms.length) return

  const { id: formId } = forms[0]
  const otherBlocks = otherBlockTypes.map((type) => sql`
    SELECT _order, ${type === 'message' ? sql`NULL` : sql`name`} AS name,
           NULL AS required, FALSE AS is_text
    FROM ${sql.identifier(`forms_blocks_${type}`)} WHERE _parent_id = ${formId} AND _path = 'fields'
  `)
  const { rows: fields } = await db.execute<{
    _order: number
    name: string | null
    required: boolean | null
    is_text: boolean
  }>(sql`
    SELECT _order, name, required, TRUE AS is_text
    FROM forms_blocks_text WHERE _parent_id = ${formId} AND _path = 'fields'
    UNION ALL ${sql.join(otherBlocks, sql` UNION ALL `)}
  `)

  const missing = quoteFormFields.filter(({ name, required }) => {
    const matches = fields.filter((field) => field.name === name)
    if (
      matches.length > 1 ||
      (matches[0] && (!matches[0].is_text || Boolean(matches[0].required) !== Boolean(required)))
    ) {
      throw new Error(`Form ${formId} has an incompatible field named "${name}".`)
    }
    return matches.length === 0
  })

  let order = Math.max(0, ...fields.map((field) => field._order))
  // Append only to preserve existing block IDs and their localized content.
  for (const { name, label, required } of missing) {
    const id = randomBytes(12).toString('hex')
    await db.execute(sql`
      INSERT INTO forms_blocks_text (_order, _parent_id, _path, id, name, required)
      VALUES (${++order}, ${formId}, 'fields', ${id}, ${name}, ${required ?? false})
    `)
    await db.execute(sql`
      INSERT INTO forms_blocks_text_locales (_parent_id, _locale, label)
      VALUES (${id}, 'vi', ${label}), (${id}, 'en', ${label})
    `)
  }
}

export async function down(_args: MigrateDownArgs): Promise<void> {
  // Older app versions can use the same form, and saved quotes retain the added fields.
}
