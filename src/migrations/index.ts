import * as migration_20260316_030920 from './20260316_030920'
import * as migration_20261119_074235_payload_3_94 from './20261119_074235_payload_3_94'
import * as migration_20261230_081401_product_brand_list from './20261230_081401_product_brand_list'
import * as migration_20270101_000000_quote_form_fields from './20270101_000000_quote_form_fields'

export const migrations = [
  {
    up: migration_20260316_030920.up,
    down: migration_20260316_030920.down,
    name: '20260316_030920',
  },
  {
    up: migration_20261119_074235_payload_3_94.up,
    down: migration_20261119_074235_payload_3_94.down,
    name: '20261119_074235_payload_3_94',
  },
  {
    up: migration_20261230_081401_product_brand_list.up,
    down: migration_20261230_081401_product_brand_list.down,
    name: '20261230_081401_product_brand_list',
  },
  {
    up: migration_20270101_000000_quote_form_fields.up,
    down: migration_20270101_000000_quote_form_fields.down,
    name: '20270101_000000_quote_form_fields',
  },
]
