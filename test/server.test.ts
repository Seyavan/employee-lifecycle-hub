import { test } from 'node:test'
import assert from 'node:assert/strict'
import request from 'supertest'
import { PGlite } from '@electric-sql/pglite'
import { makeApp } from '../src/api.ts'
import { subjectMap } from '../src/identity.ts'
import type { Actor } from '../src/model.ts'
import { postgresStore } from '../src/db.ts'
import type { Store } from '../src/db.ts'
import { sample } from '../src/sample.ts'
import { perform } from '../src/engine.ts'

const origin = 'https://hub.example.test'
const time = Date.parse('2026-12-18T09:35:00Z')
const cookie = (r: request.Response, name: string) => {
  const values = r.headers['set-cookie'] as unknown as string[]
  return values.find((x) => x.startsWith('__Host-surge' + name + '='))!.split(';')[0]
}

function setup() {
  let now = time
  let state = sample(now)
  const db: Store = {
    async run(fn) {
      const temp = structuredClone(state)
      const result = fn(temp, now)
      state = temp
      return result
    },
  }
  let role: Actor | undefined
  const app = makeApp(
    origin,
    db,
    {
      async begin(a) {
        return 'https://identity.example.test/?state=' + a.state
      },
      async finish() {
        return role
      },
    },
    () => now,
  )
  const http = request(app)
  async function start(as: Actor | undefined) {
    role = as
    const result = await http.get('/login').expect(303)
    assert.match(result.headers['set-cookie'][0], /HttpOnly; Secure; SameSite=Lax/)
    const state = new URL(result.headers.location).searchParams.get('state')
    const callback = () =>
      http.get('/callback?state=' + state + '&code=sample').set('Cookie', cookie(result, '-login'))
    return callback
  }
  async function signIn(as: Actor) {
    const callback = await start(as)
    const r = await callback().expect(303)
    const session = cookie(r, '')
    const read = () => http.get('/api/state').set('Cookie', session)
    const body = (await read().expect(200)).body
    function post(payload: unknown, csrf = body.csrf, url = origin) {
      return http
        .post('/api/action')
        .set('Cookie', session)
        .set('Origin', url)
        .set('X-CSRF', csrf)
        .send(payload as object)
    }
    return { read, post, body, session, callback }
  }
  return {
    http,
    signIn,
    start,
    db,
    later: () => {
      now += 1800001
    },
  }
}

test('Anonymous requests and an unmapped account disclose no employees', async () => {
  const { http, start } = setup()
  await http.get('/').expect(303).expect('Location', '/login')
  await http.get('/api/state').expect(401)
  await http.post('/api/action').send({ op: 'switch', actor: 'hr' }).expect(401)
  await http.get('/callback?state=unknown').expect(401)
  const unmapped = await start(undefined)
  const res = await unmapped().expect(403)
  assert.doesNotMatch(res.text, /Maya|E104/)
  await unmapped().expect(401)
  await http.get('/health').expect(200, { status: 'ok' })
})
test('The signed-in account determines access. Preview controls never authorise a change', async () => {
  const { signIn } = setup()
  const employee = await signIn('E104')
  assert.deepEqual(Object.keys(employee.body.people), ['E104'])
  assert.equal(employee.body.log.length, 0)
  await employee.callback().expect(401)
  await employee.post({ op: 'switch', actor: 'it' }).expect(400)
  await employee.post({ op: 'reset' }).expect(400)
  await employee.post({ op: 'tool', tool: 'GitHub', online: true, actor: 'it' }).expect(400)
  const manager = await signIn('M2')
  assert.equal(manager.body.people.E104, undefined)
  assert.equal(manager.body.people.E105.name, 'Ravi Kumar')
  const auditor = await signIn('audit')
  assert.ok(auditor.body.log.length > 0)
  await auditor.post({ op: 'tool', tool: 'GitHub', online: true }).expect(400)
})
test('An old session cannot be reused after suspension', async () => {
  const { signIn } = setup()
  const user = await signIn('E104')
  const admin = await signIn('it')
  const hr = await signIn('hr')
  await hr
    .post({ op: 'request', id: 'E104', rev: 1, action: 'Freeze', reason: 'Lost device' })
    .expect(200)
  const req = (await admin.read()).body.requests.at(-1)
  await admin
    .post({ op: 'decide', id: req.id, approved: true, reason: 'Confirmed by HR' })
    .expect(200)
  await user.read().expect(403).expect('X-Hub-Access', 'closed')
  await user.read().expect(401)
  await admin
    .post({ op: 'decide', id: req.id, approved: true, reason: 'Second attempt' })
    .expect(400)
})
test('Origin, CSRF, logout and expiry checks', async () => {
  const { signIn, later } = setup()
  const it = await signIn('it')
  const payload = { op: 'tool', tool: 'GitHub', online: true }
  await it.post(payload, 'wrong').expect(403)
  await it.post(payload, it.body.csrf, 'https://elsewhere.example.test').expect(403)
  await it.post(payload).expect(200)
  assert.ok((await it.read()).body.health.GitHub.online)
  await it.post({ op: 'logout' }).expect(200)
  await it.read().expect(401)
  const hr = await signIn('hr')
  later()
  await hr.read().expect(401)
})
test('Identity provider outage denies sign-in, including when the client asks for a role', async () => {
  const { db } = setup()
  const app = makeApp(origin, db, {
    async begin() {
      throw Error('Offline')
    },
    async finish() {
      return undefined
    },
  })
  await request(app).get('/login?actor=hr').expect(503)
  assert.throws(() => subjectMap('{"short":"it"}'))
  const id = '11111111-1111-4111-8111-111111111111'
  assert.equal(subjectMap(JSON.stringify({ [id]: 'hr' })).get(id), 'hr')
  assert.throws(() => subjectMap(JSON.stringify({ [id]: 'owner' })))
})
test('Embedded PostgreSQL persists a decision across initialisation and rolls back failed writes', async () => {
  const sql = new PGlite()
  const connect = async () => ({
    query: async (q: string, args?: any[]) => sql.query<any>(q, args),
    release() {},
  })
  try {
    const db = await postgresStore(connect, () => time)
    await db.run((s, now) => perform(s, 'it', { op: 'tool', tool: 'GitHub', online: true }, now))
    await assert.rejects(
      db.run((s) => {
        s.people.E104.name = 'Invalid'
        throw Error('Rollback')
      }),
      /Rollback/,
    )
    const again = await postgresStore(connect, () => time + 5000)
    assert.equal(await again.run((s) => s.people.E104.name), 'Maya Perera')
    assert.equal(await again.run((s) => s.health.GitHub.online), true)
    await assert.rejects(
      again.run((s) => s.log.pop()),
      /Invalid audit/,
    )
    await sql.query('UPDATE hub_state SET log_count=0')
    await assert.rejects(
      again.run(() => true),
      /verification/,
    )
  } finally {
    await sql.close()
  }
})

test('Public discovery pages include only the public help page, with no staff or private API data', async () => {
  const { http } = setup()
  for (const path of ['/sitemap.xml', '/robots.txt', '/llms.txt']) {
    const result = await http.get(path).expect(200)
    assert.doesNotMatch(result.text, /E104|E105|Maya|\/api\/|@example\.test|RQ-30/)
    if (path === '/sitemap.xml') {
      assert.equal(result.text.match(/<loc>/g)?.length, 1)
      assert.ok(result.text.includes(origin + '/help.html'))
    }
    if (path === '/robots.txt') assert.match(result.text, /Disallow: \//)
  }
  await http
    .get('/api/state')
    .expect(401)
    .expect('Cache-Control', 'no-store')
    .expect('X-Robots-Tag', /noindex/)
})

test('PB04, PB10. PostgreSQL restores partial dispatch and rejects a late duplicate after restart', async () => {
  const sql = new PGlite()
  const connect = async () => ({
    query: async (q: string, args?: any[]) => sql.query<any>(q, args),
    release() {},
  })
  try {
    const first = await postgresStore(connect, () => time)
    const id = await first.run((s, now) => {
      perform(s, 'it', { op: 'dispatch', paused: true }, now)
      perform(
        s,
        'hr',
        { op: 'edit', id: 'E104', rev: 1, fields: { ...s.people.E104, project: 'Nova' } },
        now,
      )
      return s.events.at(-1)!.id
    })
    const message = {
      op: 'receive',
      event: id,
      employee: 'E104',
      tool: 'Slack',
      target: ['#all', '#engineering', '#nova'],
    }
    await first.run((s, now) => perform(s, 'it', message, now))
    const second = await postgresStore(connect, () => time + 10000)
    const before = await second.run((s) => s.events.at(-1)!)
    assert.equal(before.id, id)
    assert.deepEqual(
      before.deliveries.map((d) => d.status),
      ['No change', 'Confirmed', 'Waiting', 'Waiting'],
    )
    await second.run((s, now) => perform(s, 'it', { op: 'dispatch', paused: false }, now))
    assert.match(await second.run((s, now) => perform(s, 'it', message, now)), /Recorded result/)
    const after = await second.run((s) => s.events.at(-1)!)
    assert.equal(after.id, id)
    assert.deepEqual(
      after.deliveries.map((d) => d.attempts.length),
      [0, 1, 1, 1],
    )
    await second.run((s, now) => perform(s, 'hr', { op: 'leave', id: 'E104', rev: 2 }, now))
    const raw = (await sql.query<any>('SELECT payload FROM hub_state')).rows[0].payload
    assert.equal(raw.events.at(-1).deliveries[1].status, 'Confirmed')
    const third = await postgresStore(connect, () => time + 20000)
    assert.deepEqual(await third.run((s) => s.people.E104.access.Slack), ['#all'])
    assert.equal(await third.run((s) => s.events.at(-1)!.deliveries[1].attempts.length), 1)
  } finally {
    await sql.close()
  }
})

test('PB04. A dispatcher interruption after commit keeps the saved event for restart', async () => {
  const sql = new PGlite()
  let opens = 0
  const connect = async () => {
    opens++
    if (opens === 3) throw Error('Dispatcher stopped')
    return { query: async (q: string, args?: any[]) => sql.query<any>(q, args), release() {} }
  }
  try {
    const first = await postgresStore(connect, () => time)
    const id = await first.run((s, now) => {
      perform(
        s,
        'hr',
        { op: 'edit', id: 'E104', rev: 1, fields: { ...s.people.E104, project: 'Nova' } },
        now,
      )
      return s.events.at(-1)!.id
    })
    const stored = (await sql.query<any>('SELECT payload FROM hub_state')).rows[0].payload
    assert.equal(stored.people.E104.project, 'Nova')
    assert.equal(stored.events.at(-1).deliveries[1].status, 'Waiting')
    const next = await postgresStore(connect, () => time + 10000)
    const resumed = await next.run((s) => s.events.at(-1)!)
    assert.equal(resumed.id, id)
    assert.equal(resumed.deliveries[1].status, 'Confirmed')
    assert.equal(resumed.deliveries[1].attempts.length, 1)
    assert.equal(await next.run((s) => s.events.at(-1)!.deliveries[1].attempts.length), 1)
  } finally {
    await sql.close()
  }
})
