import { test } from 'node:test'
import assert from 'node:assert/strict'
import { day, integrity, summary, tools, empty } from '../src/model.ts'
import { sample } from '../src/sample.ts'
import { perform, transact, view, tick } from '../src/engine.ts'
const now = Date.parse('2026-12-18T10:00:00Z')
const maya = {
  id: 'E104',
  name: 'Maya Perera',
  email: 'maya@example.test',
  dept: 'Engineering',
  job: 'Developer',
  manager: 'M1',
  project: 'Atlas',
  contract: 'Intern',
  start: day(now),
}
test('Hire, validation and duplicates leave no partial changes', () => {
  const s = empty()
  for (const key of Object.keys(maya))
    assert.throws(() => transact(s, 'hr', { op: 'hire', fields: { ...maya, [key]: '' } }, now))
  perform(s, 'hr', { op: 'hire', fields: maya }, now)
  assert.equal(s.events.length, 1)
  assert.equal(summary(s.events[0]).done, 4)
  assert.throws(() => perform(s, 'hr', { op: 'hire', fields: maya }, now), /exists/)
  assert.throws(
    () =>
      perform(
        s,
        'hr',
        { op: 'hire', fields: { ...maya, id: 'E106', email: 'MAYA@example.test' } },
        now,
      ),
    /email/,
  )
  assert.deepEqual(s.people.E104.access.Slack, ['#all', '#engineering', '#atlas'])
  assert.equal(s.events.length, 1)
})
test('PB13 offline retry, recovery and stale retry', () => {
  const s = sample(now)
  const e = s.events.at(-1)!
  const action = { op: 'retry', event: e.id, tool: 'GitHub' }
  assert.equal(summary(e).done, 3)
  assert.throws(() => perform(s, 'hr', action, now), /Only IT/)
  perform(s, 'it', action, now)
  perform(s, 'it', { op: 'tool', tool: 'GitHub', online: true }, now)
  assert.equal(summary(e).done, 3)
  perform(s, 'it', action, now)
  assert.equal(summary(e).done, 4)
  assert.throws(() => perform(s, 'it', action, now), /Only a failed/)
  assert.deepEqual(
    e.deliveries.map((r) => r.attempts.length),
    [1, 1, 1, 3],
  )
  assert.equal(s.people.E114.status, 'Exited')
  assert.equal(integrity(s), -1)
  s.log[3].details = 'changed'
  assert.equal(integrity(s), 3)
})
test('Stale approvals expire and a missing rule fails atomically', () => {
  const s = sample(now)
  const p = s.people.E108
  perform(s, 'hr', { op: 'edit', id: p.id, rev: 1, fields: { ...p, project: 'Nova' } }, now)
  assert.equal(s.requests.find((x) => x.employee === p.id)?.status, 'Expired')
  assert.throws(() =>
    perform(s, 'it', { op: 'decide', id: 'RQ-302', approved: true, reason: 'OK' }, now),
  )
  delete s.rules['Design/Intern']
  assert.throws(() =>
    transact(
      s,
      'hr',
      { op: 'edit', id: 'E104', rev: 1, fields: { ...s.people.E104, dept: 'Design' } },
      now,
    ),
  )
  assert.equal(s.people.E104.dept, 'Engineering')
})
test('Suspension and exit prevent staff access even with a tool down', () => {
  const s = sample(now)
  perform(s, 'hr', { op: 'request', action: 'Freeze', id: 'E104', rev: 1, reason: 'Review' }, now)
  assert.equal(s.people.E104.status, 'Active')
  const id = s.requests.at(-1)!.id
  assert.throws(() => perform(s, 'hr', { op: 'decide', id, reason: 'OK', approved: true }, now))
  perform(s, 'it', { op: 'decide', id, reason: 'OK', approved: true }, now)
  assert.throws(() => view(s, 'E104'))
  assert.equal(summary(s.events.at(-1)!).done, 3)
  assert.throws(() => perform(s, 'it', { op: 'decide', id, reason: 'OK', approved: true }, now))
})
test('Transfer, current manager visibility, stale record and read-only users', () => {
  const s = sample(now)
  perform(s, 'it', { op: 'tool', tool: 'GitHub', online: true }, now)
  const a = {
    op: 'edit',
    id: 'E104',
    rev: 1,
    fields: { ...s.people.E104, manager: 'M2', project: 'Nova' },
  }
  assert.throws(() => perform(s, 'M1', a, now))
  perform(s, 'hr', a, now)
  assert.deepEqual(s.people.E104.access.GitHub, ['surge/nova · Read'])
  assert.throws(() => perform(s, 'hr', a, now), /changed/)
  assert.ok(!view(s, 'M1').people.E104)
  assert.ok(view(s, 'M2').people.E104)
  assert.deepEqual(Object.keys(view(s, 'E104').people), ['E104'])
  assert.throws(() => view(s, 'invalid' as any))
})
test('Notice lock at 48 hours and overdue exit processed just once', () => {
  const s = sample(now)
  const p = s.people.E112
  p.lastActivity = now
  tick(s, now + 48 * 3600000 - 1)
  assert.equal(p.status, 'Resigned')
  tick(s, now + 48 * 3600000)
  assert.equal(p.status, 'Locked')
  assert.throws(() => perform(s, 'it', { op: 'unlock', id: p.id, rev: p.rev }, now))
  const due = p.exitAt!
  tick(s, due + 480000)
  tick(s, due + 540000)
  const ev = s.events.filter((e) => e.employee === p.id && e.name === 'Exited')
  assert.equal(ev.length, 1)
  assert.equal(ev[0].due, due)
  assert.equal(ev[0].at, due + 480000)
})
test('Reconciliation affects Slack once, HR must accept the name', () => {
  const s = sample(now)
  const a = { op: 'report', tool: 'Slack', ref: 'S77', id: 'E104', detail: '#extra' }
  perform(s, 'it', a, now)
  perform(s, 'it', { op: 'resolve', id: 'Slack/S77', accept: true }, now)
  perform(s, 'it', a, now)
  assert.equal(s.reports.length, 1)
  assert.ok(!s.people.E104.access.Slack.includes('#extra'))
  perform(s, 'it', { ...a, tool: 'Workspace', detail: 'Maya Silva' }, now)
  assert.equal(s.people.E104.name, 'Maya Perera')
  perform(s, 'hr', { op: 'resolve', id: 'Workspace/S77', accept: true }, now)
  assert.equal(s.people.E104.name, 'Maya Silva')
})
test('Production expiry and ordinary grants remain independent', () => {
  const s = sample(now)
  perform(s, 'it', { op: 'tool', tool: 'GitHub', online: true }, now)
  perform(s, 'it', { op: 'decide', id: 'RQ-302', approved: true, reason: 'Release support' }, now)
  assert.equal(s.people.E108.access.GitHub.length, 2)
  tick(s, now + 86400000)
  assert.deepEqual(s.people.E108.access.GitHub, ['surge/pulse · Write'])
})
