import { sample } from './sample.ts'
import { Pool } from 'pg'
import { postgresStore } from './db.ts'
import { keycloak, subjectMap } from './identity.ts'
import { makeApp } from './api.ts'

function setting(name: string) {
  const value = process.env[name]
  if (!value) throw Error('Missing ' + name)
  return value
}
const origin = setting('ORIGIN')
if (new URL(origin).origin !== origin || !origin.startsWith('https://'))
  throw Error('Use the exact HTTPS origin.')
const provider = keycloak(origin, setting('OIDC_SECRET'), subjectMap(setting('HUB_SUBJECTS')))
const pool = new Pool({
  connectionString: setting('DATABASE_URL'),
  max: 6,
  connectionTimeoutMillis: 5000,
  statement_timeout: 10000,
})
pool.on('error', () => console.error('Database pool connection lost.'))
const seed = process.env.HUB_SEED || 'demo'
if (!['demo', 'hire', 'maya'].includes(seed)) throw Error('Unknown fixture')
const store = await postgresStore(
  () => pool.connect(),
  Date.now,
  () => sample(Date.now(), seed === 'hire', seed === 'demo'),
)
await store.run(() => true)
const timer = setInterval(() => {
  store.run(() => true).catch(() => console.error('Scheduled check failed. Will retry.'))
}, 10000)
const server = makeApp(origin, store, provider).listen(3000, '0.0.0.0', () =>
  console.log('Hub listening on port 3000.'),
)
function stop() {
  clearInterval(timer)
  server.close(() => void pool.end())
}
process.once('SIGTERM', stop)
process.once('SIGINT', stop)
