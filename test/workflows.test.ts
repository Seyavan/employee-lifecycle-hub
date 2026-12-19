import { test } from 'node:test'
import assert from 'node:assert/strict'
import { sample } from '../src/sample.ts'
import { view, tick, perform, transact } from '../src/engine.ts'
import { pastAccess, relevantTools } from '../src/history.ts'
import { day, empty, summary, grantRef, integrity, tools } from '../src/model.ts'
import type { State, Actor, Tool, Profile, Kind } from '../src/model.ts'

const time = Date.parse('2026-12-19T10:00:00+05:30')
const hour = 3600000
const maya: Profile = {
  id: 'E104',
  name: 'Maya Perera',
  email: 'maya@example.test',
  dept: 'Engineering',
  job: 'Developer',
  manager: 'M1',
  project: 'Atlas',
  contract: 'Intern',
  start: day(time),
}
const run = (s: State, user: Actor, action: unknown, at = time) => perform(s, user, action, at)
function start() {
  const s = empty()
  run(s, 'hr', { op: 'hire', fields: maya })
  return s
}
function edit(s: State, fields: Partial<Profile>, id = 'E104', at = time) {
  run(
    s,
    'hr',
    { op: 'edit', id, rev: s.people[id].rev, fields: { ...s.people[id], ...fields } },
    at,
  )
}
function request(s: State, action: Kind, by: Actor = 'hr', expiry?: number) {
  run(s, by, {
    op: 'request',
    id: 'E104',
    rev: s.people.E104.rev,
    action,
    reason: 'Test request',
    expiry,
  })
  return s.requests.at(-1)!.id
}
const decide = (s: State, id: string, approved = true, at = time) =>
  run(s, 'it', { op: 'decide', id, approved, reason: 'Checked with HR' }, at)
const fault = (s: State, values: object) =>
  run(s, 'it', {
    op: 'simulator',
    missingBoard: '',
    missingChannel: '',
    protectedRepo: '',
    ...values,
  })
const power = (s: State, tool: Tool, online: boolean, at = time) =>
  run(s, 'it', { op: 'tool', tool, online }, at)
function copy(s: State, index: number, t: Tool, extra: object = {}) {
  const e = s.events[index]
  const d = e.deliveries.find((d) => d.tool === t)!
  return run(s, 'it', {
    op: 'receive',
    event: e.id,
    tool: t,
    employee: e.employee,
    target: d.target,
    ...extra,
  })
}
function gap() {
  const s = empty()
  run(s, 'it', { op: 'dispatch', paused: true })
  run(s, 'hr', { op: 'hire', fields: maya })
  edit(s, { project: 'Nova' })
  copy(s, 1, 'GitHub')
  return s
}

test('PB01. A launchpad is scoped to the mapped subject, including direct requests', () => {
  const s = sample(time)
  for (const role of ['E104', 'E105'] as const) {
    const result = view(s, role)
    assert.deepEqual(Object.keys(result.people), [role])
    assert.equal(result.sim, undefined)
    assert.equal(result.events.length, 0)
    assert.equal(result.requests.length, 0)
    assert.throws(() => run(s, role, { op: 'leave', id: 'E105', rev: 1 }), /unavailable/)
  }
  assert.equal(view(s, 'security').people.E104.email, undefined)
  assert.throws(() => view(s, 'unmapped' as Actor))
})
test('PB02. Department and job limits, non-retroactive rule edits, withdrawal and safe freeze', () => {
  const s = start(),
    p = s.people.E104
  const permanent = structuredClone(s.rules['Engineering/Permanent'])
  run(s, 'it', {
    op: 'policy',
    dept: 'Engineering',
    contract: 'Intern',
    rule: { ...permanent, jira: 'Viewer' },
  })
  assert.deepEqual(s.rules['Engineering/Permanent'], permanent)
  assert.deepEqual(p.access.Jira, ['ATL · Member'])
  edit(s, { project: 'Nova' })
  assert.deepEqual(p.access.Jira, ['NOV · Viewer'])
  edit(s, { job: 'Reviewer' })
  assert.deepEqual(p.access.GitHub, ['surge/nova · Read'])
  run(s, 'it', { op: 'withdraw', dept: 'Engineering', contract: 'Contract' })
  assert.throws(() => edit(s, { contract: 'Contract' }), /Engineering.*Contract/)
  run(s, 'it', { op: 'withdraw', dept: 'Engineering', contract: 'Intern' })
  decide(s, request(s, 'Freeze'))
  assert.ok(tools.every((t) => !p.access[t].length))
})
test('PB03. A shared name is valid, an unsupported contract or duplicate address is not', () => {
  const s = start()
  const fields = { ...maya, id: 'E106', email: 'maya2@example.test' }
  run(s, 'hr', { op: 'hire', fields })
  for (const change of [
    { contract: 'Temporary' },
    { email: 'MAYA@example.test' },
    { id: 'E104' },
  ]) {
    assert.throws(() =>
      transact(
        s,
        'hr',
        { op: 'hire', fields: { ...fields, id: 'E107', email: 'free@example.test', ...change } },
        time,
      ),
    )
  }
  assert.equal(s.events.length, 2)
  assert.equal(s.people.E106.name, maya.name)
})
test('PB04. A hire has one immutable event and one separate result per subscriber', () => {
  const s = start()
  const e = s.events[0]
  assert.deepEqual(
    [e.name, e.employee, e.rev, e.actor, e.source, e.version, e.due],
    ['Hired', 'E104', 1, 'hr', 'HR', 1, time],
  )
  assert.deepEqual(
    e.deliveries.map((d) => d.tool),
    tools,
  )
  edit(s, {})
  assert.equal(s.events.length, 1)
  edit(s, { manager: 'M2' })
  assert.equal(summary(s.events[1]).total, 0)
  assert.ok(s.events[1].deliveries.every((d) => !d.attempts.length))
})
test('PB05. Workspace keeps its account ID and detects an address reserved only in the simulator', () => {
  const s = sample(time),
    p = s.people.E104
  const id = p.accounts.Workspace?.id
  edit(s, { email: 'm.perera@example.test' })
  edit(s, { dept: 'Design' })
  assert.equal(p.accounts.Workspace?.id, id)
  assert.deepEqual(p.access.Workspace, ['m.perera@example.test', 'Design'])
  run(s, 'it', { op: 'mailbox', id: 'E105', rev: 1, address: 'shared@example.test' })
  edit(s, { email: 'shared@example.test' })
  assert.equal(p.access.Workspace[0], 'm.perera@example.test')
  assert.equal(s.people.E105.access.Workspace[0], 'shared@example.test')
  assert.match(s.events.at(-1)!.deliveries[0].reason, /conflict/)
  assert.equal(summary(s.events.at(-1)!).total, 1)
})
test('PB06. A missing channel leaves only confirmed memberships until retry', () => {
  const s = start()
  fault(s, { missingChannel: '#nova' })
  edit(s, { project: 'Nova' })
  assert.deepEqual(s.people.E104.access.Slack, ['#all', '#engineering'])
  assert.match(s.events[1].deliveries[1].reason, /#nova.*#atlas/)
  fault(s, {})
  run(s, 'it', { op: 'retry', event: s.events[1].id, tool: 'Slack' })
  assert.deepEqual(s.people.E104.access.Slack, ['#all', '#engineering', '#nova'])
})
test('PB07. A missing NOV board cannot create a role or preserve the ATL role', () => {
  const s = start()
  fault(s, { missingBoard: 'NOV' })
  edit(s, { project: 'Nova' })
  assert.match(s.events[1].deliveries[2].reason, /NOV.*ATL/)
  assert.deepEqual(s.people.E104.access.Jira, [])
  fault(s, {})
  run(s, 'it', { op: 'retry', event: s.events[1].id, tool: 'Jira' })
  edit(s, { job: 'Reviewer' })
  assert.deepEqual(s.people.E104.access.Jira, ['NOV · Reviewer'])
})
test('PB08. Remove before granting, including team membership, without affecting another identity', () => {
  const s = sample(time)
  power(s, 'GitHub', true)
  const other = structuredClone(s.people.E108)
  fault(s, { protectedRepo: 'surge/atlas' })
  edit(s, { project: 'Nova' })
  assert.deepEqual(s.people.E104.access.GitHub, ['surge/atlas · Read'])
  const e = s.events.at(-1)!
  assert.match(e.deliveries[3].reason, /No new grant/)
  fault(s, {})
  run(s, 'it', { op: 'retry', event: e.id, tool: 'GitHub' })
  assert.match(
    e.deliveries[3].attempts[1].changes!.join(','),
    /Removed surge\/atlas.*Added surge\/nova/,
  )
  assert.equal(s.people.E104.accounts.GitHub?.team, 'surge/nova contributors')
  decide(s, request(s, 'Production', 'M1', time + hour))
  decide(s, request(s, 'Terminate'))
  assert.equal(s.people.E104.accounts.GitHub?.team, undefined)
  assert.deepEqual(s.people.E104.access.GitHub, [])
  assert.deepEqual(s.people.E108, other)
})
test('PB09. Totals count required tools only and preserve failed attempts', () => {
  const s = sample(time),
    e = s.events.at(-1)!
  assert.deepEqual(summary(e), { total: 4, done: 3, failed: true, waiting: false })
  power(s, 'GitHub', true)
  run(s, 'it', { op: 'retry', event: e.id, tool: 'GitHub' })
  assert.equal(summary(e).done, 4)
  assert.deepEqual(
    e.deliveries[3].attempts.map((a) => a.outcome),
    ['Failed', 'Confirmed'],
  )
})
test('PB10. Per-tool receipts survive reload, duplicates and conflicting messages', () => {
  const s: State = JSON.parse(JSON.stringify(start()))
  for (const t of tools) assert.match(copy(s, 0, t), /Recorded result: Confirmed/)
  assert.match(copy(s, 0, 'Workspace', { employee: 'E105' }), /Conflict/)
  assert.match(copy(s, 0, 'Workspace', { target: [maya.email, 'Design'] }), /Conflict/)
  assert.equal(s.people.E105, undefined)
  assert.ok(s.events[0].deliveries.every((d) => d.attempts.length === 1))
  assert.deepEqual(s.people.E104.access.Workspace, [maya.email, 'Engineering'])
  assert.equal(s.sim.conflicts.length, 2)
})
test('PB11. Only the affected employee and tool wait, then resume in revision order', () => {
  const s = gap()
  const waiting = s.events[1].deliveries[3]
  assert.match(waiting.reason, /revision 1/)
  assert.equal(waiting.attempts.length, 0)
  run(s, 'hr', { op: 'hire', fields: { ...maya, id: 'E105', email: 'next@example.test' } })
  copy(s, 2, 'GitHub')
  assert.equal(s.people.E105.access.GitHub.length, 1)
  copy(s, 0, 'Slack')
  copy(s, 1, 'Slack')
  assert.ok(s.people.E104.access.Slack.includes('#nova'))
  assert.equal(waiting.attempts.length, 0)
  copy(s, 0, 'GitHub')
  assert.equal(waiting.status, 'Confirmed')
  copy(s, 0, 'GitHub')
  assert.deepEqual(s.people.E104.access.GitHub, ['surge/nova · Read'])
  assert.equal(s.events[0].deliveries[3].attempts.length, 1)
})
for (const action of ['Freeze', 'Terminate'] as const)
  test('PB11. ' + action + ' overrides a missing revision', () => {
    const s = gap()
    decide(s, request(s, action))
    assert.equal(s.events[1].deliveries[3].status, 'Superseded')
    copy(s, 0, 'GitHub')
    assert.deepEqual(s.people.E104.access.GitHub, [])
    assert.match(s.log.at(-1)!.details, /Superseded/)
  })
test('PB12. Health alerts retain their first failure time and recover independently', () => {
  const s = start()
  power(s, 'Slack', false)
  power(s, 'Jira', false, time + 30000)
  power(s, 'Slack', false, time + 60000)
  tick(s, time + 60000)
  assert.equal(s.health.Slack.since, time)
  assert.equal(s.health.Slack.checked, time + 60000)
  assert.equal(s.log.filter((a) => a.action === 'Tool offline').length, 2)
  power(s, 'Slack', true, time + 120000)
  assert.equal(s.health.Slack.recovered, time + 120000)
  assert.equal(s.health.Jira.online, false)
})
test('PB13. A stale retry cannot add an attempt, even if the tool remains offline', () => {
  const s = sample(time)
  const action = { op: 'retry', event: s.events.at(-1)!.id, tool: 'GitHub', expected: 1 }
  run(s, 'it', action)
  assert.throws(() => run(s, 'it', action), /already retried/)
  const g = gap()
  assert.throws(() => run(g, 'it', { ...action, event: g.events[1].id }), /revision 1/)
})
test('PB14. Correction history retains old and new values while stale edits are refused', () => {
  const s = start()
  edit(s, { name: 'Maya Silva' })
  assert.match(s.events[1].details, /Maya Perera.*Maya Silva/)
  assert.throws(() => run(s, 'hr', { op: 'edit', id: maya.id, rev: 1, fields: maya }), /changed/)
  assert.equal(s.people.E104.name, 'Maya Silva')
  edit(s, { email: 'ms@example.test' })
  assert.deepEqual(
    s.events[2].deliveries.map((d) => d.status),
    ['Confirmed', 'No change', 'No change', 'No change'],
  )
})
test('PB15. A Design transfer ends all Atlas exceptions in a single revision', () => {
  const s = start()
  decide(s, request(s, 'Production', 'M1', time + hour))
  edit(s, { dept: 'Design', project: 'Nova' })
  assert.deepEqual(s.people.E104.access, {
    Workspace: [maya.email, 'Design'],
    Slack: ['#all', '#design', '#nova'],
    Jira: ['NOV · Viewer'],
    GitHub: [],
  })
  assert.equal(s.people.E104.prodUntil, undefined)
  assert.equal(s.events.at(-1)!.name, 'Team moved')
  assert.equal(s.people.E104.manager, 'M1')
})
test('PB16. Permanent status changes just GitHub, then Reviewer limits Jira and the repository', () => {
  const s = start()
  edit(s, { contract: 'Permanent' })
  assert.equal(summary(s.events[1]).total, 1)
  assert.deepEqual(s.people.E104.access.GitHub, ['surge/atlas · Write'])
  edit(s, { job: 'Reviewer' })
  assert.deepEqual(s.people.E104.access.Jira, ['ATL · Reviewer'])
  assert.deepEqual(s.people.E104.access.GitHub, ['surge/atlas · Read'])
})
test('PB17. A manager change neither grants tools nor allows self-management', () => {
  const s = start()
  assert.throws(() =>
    run(s, 'hr', { op: 'edit', id: maya.id, rev: 1, fields: { ...maya, manager: 'E104' } }),
  )
  edit(s, { manager: 'M2' })
  assert.match(s.events[1].details, /M1.*M2/)
  assert.equal(s.events[1].name, 'Manager changed')
  assert.equal(summary(s.events[1]).total, 0)
  assert.throws(() => request(s, 'Production', 'M1', time + hour))
})
test('PB18. Leave strips access. Return applies the latest rule even if Jira fails', () => {
  const s = start()
  run(s, 'hr', { op: 'leave', id: maya.id, rev: 1 })
  assert.deepEqual(s.people.E104.access, {
    Workspace: [maya.email],
    Slack: ['#all'],
    Jira: [],
    GitHub: [],
  })
  assert.throws(() => run(s, 'hr', { op: 'leave', id: maya.id, rev: 2 }))
  run(s, 'it', {
    op: 'policy',
    dept: 'Engineering',
    contract: 'Intern',
    rule: { ...s.rules['Engineering/Intern'], jira: 'Viewer' },
  })
  power(s, 'Jira', false)
  run(s, 'hr', { op: 'return', id: maya.id, rev: 2 })
  assert.deepEqual(s.people.E104.desired.Jira, ['ATL · Viewer'])
  assert.equal(s.events.at(-1)!.deliveries[2].status, 'Failed')
  assert.equal(s.people.E104.accounts.Jira?.active, true)
})
test('PB19. Review requires a reason, independent reviewer and single valid decision', () => {
  const s = start()
  const id = request(s, 'Freeze', 'security')
  assert.throws(() => request(s, 'Freeze'))
  assert.throws(() => run(s, 'it', { op: 'decide', approved: true, id, reason: ' ' }))
  assert.throws(() => run(s, 'security', { op: 'decide', approved: true, id, reason: 'Again' }))
  decide(s, id, false)
  assert.equal(s.people.E104.status, 'Active')
  assert.throws(() => decide(s, id))
  assert.equal(s.requests[0].reviewer, 'it')
  assert.equal(s.requests[0].decision, 'Checked with HR')
})
test('PB20. Freeze and restoration require separate approvals with no old production grant', () => {
  const s = start()
  decide(s, request(s, 'Production', 'M1', time + hour))
  decide(s, request(s, 'Freeze', 'security'))
  assert.ok(tools.every((t) => s.people.E104.accounts[t]?.active === false))
  decide(s, request(s, 'Restore'), false)
  assert.throws(() => view(s, 'E104'))
  decide(s, request(s, 'Restore'))
  assert.equal(s.people.E104.status, 'Active')
  assert.deepEqual(s.people.E104.access.GitHub, ['surge/atlas · Read'])
})
test('PB21. Immediate termination cancels the notice deadline and cannot run twice', () => {
  const s = start()
  run(s, 'hr', { op: 'resign', id: maya.id, rev: 1, due: time + hour })
  const id = request(s, 'Terminate')
  assert.equal(s.people.E104.status, 'Resigned')
  decide(s, id)
  tick(s, time + hour)
  assert.equal(s.people.E104.exitAt, undefined)
  assert.equal(s.events.filter((e) => e.name === 'Exited').length, 1)
  assert.throws(() => request(s, 'Restore'))
  assert.throws(() => run(s, 'hr', { op: 'return', id: maya.id, rev: s.people.E104.rev }))
})
test('PB22. After an outage both the scheduled exit and actual processing time are retained', () => {
  const s = start()
  assert.throws(() => run(s, 'hr', { op: 'resign', id: maya.id, rev: 1, due: time - 1 }))
  run(s, 'hr', { op: 'resign', id: maya.id, rev: 1, due: time + hour })
  tick(s, time + hour - 1)
  assert.equal(s.people.E104.status, 'Resigned')
  tick(s, time + hour + 480000)
  assert.equal(s.events.at(-1)!.due, time + hour)
  assert.equal(s.events.at(-1)!.at, time + hour + 480000)
})
test('PB23. Late production requests expire and a withdrawn policy cannot prolong a grant', () => {
  const s = start()
  assert.throws(() => request(s, 'Production', 'M1', time - 1))
  const old = request(s, 'Production', 'M1', time + hour)
  tick(s, time + hour)
  assert.throws(() => decide(s, old))
  decide(s, request(s, 'Production', 'M1', time + 2 * hour))
  assert.equal(view(s, 'E104').people.E104.prodUntil, time + 2 * hour)
  delete s.rules['Engineering/Intern']
  tick(s, time + 2 * hour)
  assert.deepEqual(s.people.E104.access.GitHub, ['surge/atlas · Read'])
})
test('PB24. A failed exit is pending until its receipt. Corrections append and gaps are located', () => {
  const s = start()
  power(s, 'GitHub', false)
  const id = request(s, 'Terminate')
  decide(s, id, true, time + hour)
  const e = s.events.at(-1)!
  power(s, 'GitHub', true, time + 2 * hour)
  run(s, 'it', { op: 'retry', event: e.id, tool: 'GitHub' }, time + 2 * hour)
  const when = (at: number) => pastAccess(s.events, s.reports, maya.id, 'GitHub', at)
  assert.equal(when(time + hour + 1).pending, e.id)
  assert.deepEqual(when(time + hour + 1).access, ['surge/atlas · Read'])
  assert.deepEqual(when(time + 2 * hour).access, [])
  assert.equal(when(time + 2 * hour).pending, '')
  assert.ok(
    relevantTools(
      s.log.find((l) => l.ref === id && l.actor === 'it')!,
      s.events,
    ).includes('GitHub'),
  )
  const original = s.log[1].hash
  run(s, 'it', { op: 'note', seq: 2, detail: 'Reviewed later' })
  assert.equal(s.log[1].hash, original)
  assert.equal(integrity(s), -1)
  s.log.splice(3, 1)
  assert.equal(integrity(s), 3)
})
test('PB25. Only the new manager sees the team member and their outstanding removal', () => {
  const s = start()
  power(s, 'GitHub', false)
  edit(s, { project: 'Nova' })
  edit(s, { manager: 'M2' })
  assert.equal(view(s, 'M1').people.E104, undefined)
  assert.equal(Object.keys(view(s, 'M4').people).length, 0)
  const p = view(s, 'M2').people.E104
  assert.deepEqual(p.pending, ['GitHub'])
  assert.deepEqual(p.access.GitHub, ['surge/atlas · Read'])
  assert.throws(() => run(s, 'M2', { op: 'edit', id: maya.id, rev: 3, fields: maya }))
})
test('PB26. Pending removals hide stale links, even with an empty replacement target', () => {
  const s = start()
  const old = grantRef('E104', 'GitHub', s.people.E104.access.GitHub[0])
  power(s, 'GitHub', false)
  edit(s, { project: 'Nova', dept: 'Design' })
  const p = view(s, 'E104').people.E104
  assert.deepEqual(p.access.GitHub, [])
  assert.deepEqual(p.pending, ['GitHub'])
  assert.equal(p.desired, undefined)
  assert.notEqual(old, grantRef('E105', 'GitHub', 'surge/atlas · Read'))
  assert.notEqual(old, grantRef('E104', 'GitHub', 'surge/nova · Read'))
})
test('PB27. Unmatched reports create no staff, and only a matching Slack receipt closes a correction', () => {
  const s = start()
  const report = { op: 'report', id: 'E104', tool: 'Slack', ref: 'S77', detail: '#extra' }
  run(s, 'it', { ...report, id: 'E999', ref: 'S76' })
  assert.equal(s.reports[0].status, 'Unmatched')
  assert.equal(s.people.E999, undefined)
  run(s, 'it', report)
  assert.deepEqual(s.reports[1].reported, ['#all', '#engineering', '#atlas', '#extra'])
  power(s, 'Slack', false)
  run(s, 'it', { op: 'resolve', id: 'Slack/S77', accept: true })
  assert.equal(s.reports[1].status, 'Pending')
  power(s, 'Slack', true)
  run(s, 'it', { op: 'retry', event: s.events[1].id, tool: 'Slack' })
  run(s, 'it', report)
  assert.equal(s.reports[1].status, 'Corrected')
  assert.equal(summary(s.events[1]).total, 1)
  assert.equal(s.events.length, 2)
})
test('PB28. Missing signals are flagged to both teams. Unlock needs HR and preserves the exit', () => {
  const s = start(),
    due = time + 100 * hour
  run(s, 'hr', { op: 'resign', id: 'E104', rev: 1, due })
  run(s, 'it', { op: 'signal', id: 'E104', rev: 2, at: null })
  tick(s, time + 48 * hour)
  assert.equal(view(s, 'it').review.length, 1)
  assert.equal(view(s, 'hr').review.length, 1)
  assert.equal(s.people.E104.status, 'Resigned')
  run(s, 'it', { op: 'signal', id: 'E104', rev: 2, at: time })
  run(s, 'it', { op: 'limit', hours: null })
  tick(s, time + 48 * hour)
  assert.match(view(s, 'hr').review[0], /limit missing/)
  run(s, 'it', { op: 'limit', hours: 48 })
  tick(s, time + 48 * hour)
  assert.throws(() => run(s, 'it', { op: 'unlock', id: 'E104', rev: 3 }))
  run(s, 'hr', { op: 'confirm', id: 'E104', rev: 3 }, time + 49 * hour)
  run(s, 'it', { op: 'unlock', id: 'E104', rev: 3 }, time + 49 * hour)
  assert.equal(s.people.E104.exitAt, due)
  assert.equal(s.people.E104.status, 'Resigned')
  tick(s, due)
  assert.equal(s.people.E104.status, 'Exited')
})

test('PB02 and PB15. The saved transfer must match the permissions that HR reviewed', () => {
  const s = start()
  const fields = { ...s.people.E104, project: 'Nova' }
  const expectedAccess = {
    Workspace: [maya.email, 'Engineering'],
    Slack: ['#all', '#engineering', '#nova'],
    Jira: ['NOV · Member'],
    GitHub: ['surge/nova · Read'],
  }
  const payload = { op: 'edit', fields, id: maya.id, rev: 1, expectedAccess }
  assert.equal(transact(s, 'hr', payload, time).state.people.E104.project, 'Nova')
  run(s, 'it', {
    op: 'policy',
    dept: 'Engineering',
    contract: 'Intern',
    rule: { ...s.rules['Engineering/Intern'], git: 'None' },
  })
  assert.throws(() => transact(s, 'hr', payload, time), /rule changed/)
  assert.equal(s.people.E104.rev, 1)
  assert.equal(s.events.length, 1)
})

test('PB18 and PB20. Lifting a freeze does not also end leave', () => {
  const s = start()
  run(s, 'hr', { op: 'leave', id: maya.id, rev: 1 })
  decide(s, request(s, 'Freeze', 'security'))
  decide(s, request(s, 'Restore'))
  const p = s.people.E104
  assert.equal(p.status, 'On leave')
  assert.deepEqual(p.access.Slack, ['#all'])
  assert.deepEqual(p.access.GitHub, [])
})

test('PB23. A manager cannot substitute another project in a production request', () => {
  const s = start()
  assert.throws(
    () =>
      run(s, 'M1', {
        op: 'request',
        id: maya.id,
        rev: 1,
        action: 'Production',
        target: 'Nova',
        expiry: time + hour,
        reason: 'Release',
      }),
    /assigned project/,
  )
  assert.equal(s.requests.length, 0)
})

test('Separate hire and transfer fixtures cannot affect the shared demonstration', () => {
  const demo = sample(time)
  const blank = sample(time, true, false)
  const ready = sample(time, false, false)
  assert.equal(blank.people.E104, undefined)
  assert.ok(ready.people.E104)
  assert.ok(tools.every((t) => ready.health[t].online))
  assert.equal(
    blank.events.some((e) => summary(e).failed),
    false,
  )
  assert.equal(summary(demo.events.at(-1)!).done, 3)
})
