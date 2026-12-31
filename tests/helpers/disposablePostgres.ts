import { execFile } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { promisify } from 'node:util'
import { vi } from 'vitest'

const run = promisify(execFile)

export async function startDisposablePostgres() {
  const container = `vies-test-${randomUUID()}`
  const host = '127.0.0.1'
  const user = 'postgres'
  const password = randomUUID()
  const stop = async () => {
    await run('docker', ['rm', '-f', '-v', container], { timeout: 10_000 })
  }

  try {
    await run(
      'docker',
      [
        'run',
        '--detach',
        '--rm',
        '--name',
        container,
        '--env',
        `POSTGRES_PASSWORD=${password}`,
        '--publish',
        `${host}::5432`,
        'postgres:16-alpine',
      ],
      { timeout: 40_000 },
    )
    await vi.waitFor(
      () => run('docker', ['exec', container, 'pg_isready', '-h', host], { timeout: 2_000 }),
      { interval: 250, timeout: 10_000 },
    )
    const { stdout } = await run('docker', ['port', container, '5432/tcp'], { timeout: 2_000 })
    const port = Number(stdout.trim().split(':').at(-1))
    if (!Number.isInteger(port) || port < 1)
      throw new Error('Docker did not publish a Postgres port')
    return { host, port, user, password, stop }
  } catch (error) {
    await stop().catch(() => {})
    throw error
  }
}
