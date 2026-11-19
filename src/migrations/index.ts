import * as migration_20260316_030920 from './20260316_030920'
import * as migration_20261119_074235_payload_3_94 from './20261119_074235_payload_3_94'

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
]
