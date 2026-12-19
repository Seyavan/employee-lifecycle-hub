import type { State } from './model.ts'
import { integrity } from './model.ts'
import { sample } from './sample.ts'
import { tick } from './engine.ts'
import { deferDispatch, drain, upgrade } from './delivery.ts'

export interface Store {
  run<T>(fn: (state: State, now: number) => T): Promise<T>
}
interface Connection {
  query(sql: string, args?: any[]): Promise<{ rows: any[] }>
  release(): void
}

// The prototype has one small directory. Lock the same row for every change
// so two reviewers cannot approve the same revision at once.
export async function postgresStore(
  connect: () => Promise<Connection>,
  clock = Date.now,
  seed: () => State = () => sample(clock()),
): Promise<Store> {
  const client = await connect()
  try {
    await client.query(`CREATE TABLE IF NOT EXISTS hub_state(
      singleton integer PRIMARY KEY CHECK (singleton = 1),
      payload json NOT NULL,
      log_count integer NOT NULL, last_hash text NOT NULL
    )`)
    if (!(await client.query('SELECT 1 FROM hub_state WHERE singleton=1')).rows.length) {
      const s = seed()
      await client.query('INSERT INTO hub_state VALUES (1, $1, $2, $3) ON CONFLICT DO NOTHING', [
        JSON.stringify(s),
        s.log.length,
        s.log.at(-1)?.hash || '0',
      ])
    }
  } finally {
    client.release()
  }

  async function locked<T>(fn: (s: State, now: number) => T) {
    const c = await connect()
    try {
      await c.query('BEGIN')
      const row = (await c.query('SELECT * FROM hub_state WHERE singleton=1 FOR UPDATE')).rows[0]
      const s: State = row.payload
      const gap = integrity(s)
      if (
        s.schema !== 1 ||
        gap !== -1 ||
        s.log.length !== row.log_count ||
        (s.log.at(-1)?.hash || '0') !== row.last_hash
      ) {
        const position = gap === -1 ? Math.min(row.log_count, s.log.length) + 1 : gap + 1
        throw Error('Stored history failed verification near entry ' + position + '.')
      }
      const before = JSON.stringify(s)
      upgrade(s)
      const output = fn(s, clock())
      if (
        s.log.length < row.log_count ||
        (s.log[row.log_count - 1]?.hash || '0') !== row.last_hash ||
        integrity(s) !== -1
      )
        throw Error('Invalid audit change.')
      const encoded = JSON.stringify(s)
      if (encoded !== before)
        await c.query(
          'UPDATE hub_state SET payload=$1, log_count=$2, last_hash=$3 WHERE singleton=1',
          [encoded, s.log.length, s.log.at(-1)?.hash || '0'],
        )
      await c.query('COMMIT')
      return output
    } catch (err) {
      await c.query('ROLLBACK').catch(() => {})
      throw err
    } finally {
      c.release()
    }
  }
  return {
    async run(fn) {
      const { output, queued } = await locked((s, now) => {
        // Recover work from a previous restart, after checking for overdue
        // exits. A delayed hire must never reopen a closed account.
        deferDispatch.add(s)
        tick(s, now)
        drain(s, now)
        const count = s.events.length
        const output = fn(s, now)
        return { output, queued: s.events.length > count }
      })
      // The event now exists on disk. A failed dispatcher must not turn a
      // committed hire into an invitation to register the employee twice.
      if (queued)
        await locked((s, now) => {
          deferDispatch.add(s)
          tick(s, now)
          drain(s, now)
        }).catch(() => console.error('Delivery deferred to the next check.'))
      return output
    },
  }
}
