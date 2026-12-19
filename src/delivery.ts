import { tools, requireThat as check, equal, record, grants, blocked, defaults } from './model.ts'
import type { State, Person, Change, Delivery, Tool, Profile } from './model.ts'

// A stored event is also the outbox. In PostgreSQL the profile and its four rows
// commit before we send anything. A restart can then pick up the waiting rows.
export const deferDispatch = new WeakSet<State>()

function account(p: Person, t: Tool, active: boolean) {
  const id = p.accounts[t]?.id || t.toLowerCase() + '-' + p.id
  const address = t === 'Workspace' ? p.access.Workspace[0] || p.accounts[t]?.address : undefined
  const repo = t === 'GitHub' ? p.access.GitHub.find((v) => v.startsWith('surge/')) : undefined
  const team = repo ? repo.split(' · ')[0] + ' contributors' : undefined
  p.accounts[t] = { id, active, address, team: repo ? team : undefined }
}

export function upgrade(s: State) {
  s.sim ??= defaults()
  for (const p of Object.values(s.people)) {
    if (p.accounts) continue
    p.accounts = {}
    for (const t of tools) account(p, t, !blocked(p) || p.access[t].length > 0)
  }
}

// Each simulator owns its confirmed state. Successful removals stay removed
// even if the new channel or board has not been created yet.
function attempt(s: State, p: Person, e: Change, row: Delivery, now: number, actor: string) {
  const t = row.tool
  const was = p.access[t].slice()
  const oldTeam = p.accounts[t]?.team
  const target = row.target
  const removed = was.filter((v) => !target.includes(v))
  const added = target.filter((v) => !was.includes(v))
  const changes: string[] = []
  check(
    row.status === 'Waiting' || row.status === 'Failed',
    'This delivery has already been handled.',
  )
  let message = ''
  const sim = s.sim
  if (!s.health[t].online) message = t + ' is offline'
  else if (
    t === 'Workspace' &&
    target.length &&
    Object.values(s.people).some(
      (q) =>
        q.id !== p.id &&
        (q.accounts.Workspace?.address === target[0] || q.access.Workspace[0] === target[0]),
    )
  ) {
    message =
      'Workspace address conflict. Another account uses ' +
      target[0] +
      '. Both addresses were kept.'
  } else if (
    t === 'GitHub' &&
    sim.protectedRepo &&
    removed.some((v) => v.startsWith(sim.protectedRepo + ' · '))
  ) {
    message = 'Could not remove ' + sim.protectedRepo + '. No new grant was issued.'
  } else {
    p.access[t] = was.filter((v) => target.includes(v))
    for (const v of removed) changes.push('Removed ' + v)
    const applied = target.filter((v) => {
      if (!added.includes(v)) return true
      if (t === 'Slack' && sim.missingChannel === v) {
        message = 'Slack channel ' + v + ' does not exist.'
        return false
      }
      if (t === 'Jira' && sim.missingBoard === v.split(' · ')[0]) {
        message = 'Jira project ' + sim.missingBoard + ' does not exist.'
        return false
      }
      changes.push('Added ' + v)
      return true
    })
    p.access[t] = applied
    account(p, t, !['Access frozen', 'Exited', 'Inactivity lock'].includes(e.name))
    const newTeam = p.accounts[t]?.team
    if (oldTeam !== newTeam) {
      if (oldTeam) changes.unshift('Left ' + oldTeam)
      if (newTeam) changes.push('Joined ' + newTeam)
    }
    if (message)
      message +=
        ' ' +
        (removed.length ? 'Removed ' + removed.join(', ') + '. ' : '') +
        'Remaining access: ' +
        (applied.join(', ') || 'none') +
        '.'
  }
  row.status = message ? 'Failed' : 'Confirmed'
  row.reason = message
  row.attempts.push({
    at: now,
    actor,
    outcome: row.status,
    reason: message,
    changes,
    remaining: p.access[t].slice(),
    team: p.accounts[t]?.team,
  })
  record(
    s,
    now,
    actor,
    p.id,
    e.id,
    t + ' · ' + row.status,
    'Attempt ' +
      row.attempts.length +
      ' · ' +
      (was.join(', ') || 'None') +
      ' → ' +
      (p.access[t].join(', ') || 'None') +
      (changes.length ? ' / ' + changes.join(', ') : '') +
      (message ? ' / ' + message : ''),
  )
  if (t === 'Slack' && !message) {
    for (const r of s.reports)
      if (
        r.tool === 'Slack' &&
        r.employee === p.id &&
        ['Open', 'Pending'].includes(r.status) &&
        equal(p.access.Slack, p.desired.Slack)
      ) {
        r.status = 'Corrected'
        r.event = e.id
        record(
          s,
          now,
          'Slack',
          p.id,
          r.id,
          'Slack confirmed',
          e.id + ' matched the required channels.',
        )
      }
  }
}

function previous(s: State, e: Change, t: Tool) {
  return s.events.find(
    (x) =>
      x.employee === e.employee &&
      x.rev < e.rev &&
      x.deliveries.some((d) => d.tool === t && (d.status === 'Waiting' || d.status === 'Failed')),
  )
}
function runRow(s: State, e: Change, d: Delivery, now: number) {
  const earlier = previous(s, e, d.tool)
  if (earlier) {
    const reason = 'Waiting for revision ' + earlier.rev + ' (' + earlier.id + ').'
    if (d.reason !== reason)
      record(s, now, 'Dispatcher', e.employee, e.id, d.tool + ' · Waiting', reason)
    d.reason = reason
    return
  }
  attempt(s, s.people[e.employee], e, d, now, e.actor)
}
export function drain(s: State, now: number) {
  // Waiting for one employee at one tool must never stall the other deliveries.
  for (const e of s.events)
    for (const d of e.deliveries) {
      if (d.status === 'Waiting' && (!s.sim.paused || d.released || d.urgent)) runRow(s, e, d, now)
    }
}

export function receive(
  s: State,
  id: string,
  t: Tool,
  employee: string,
  target: string[],
  now: number,
) {
  const event = s.events.find((e) => e.id === id)
  const row = event?.deliveries.find((d) => d.tool === t)
  check(
    event && row && row.status !== 'No change',
    'This event has no delivery for the selected tool.',
  )
  // The original payload is immutable. The supplied copy can never replace it.
  if (employee !== event.employee || !equal(target, row.target)) {
    const alert = id + ' / ' + t + ' / expected ' + event.employee + ', received ' + employee
    if (!s.sim.conflicts.includes(alert)) s.sim.conflicts.push(alert)
    record(
      s,
      now,
      'it',
      event.employee,
      id,
      t + ' · ID conflict',
      alert + '. Rejected payload: ' + target.join(', '),
    )
    return 'Conflict. The employee or permissions differ from the original delivery.'
  }
  if (row.status === 'Waiting') {
    row.released = true
    runRow(s, event, row, now)
    drain(s, now)
    return row.reason || 'Delivery processed'
  }
  const outcome = row.status + (row.reason ? ' / ' + row.reason : '')
  const restriction = s.events.findLast(
    (e) =>
      e.employee === employee &&
      event.rev < e.rev &&
      ['Exited', 'Access frozen', 'Inactivity lock'].includes(e.name),
  )
  record(
    s,
    now,
    'it',
    employee,
    id,
    t + ' · Repeat ignored',
    outcome + (restriction ? ' / Superseded by ' + restriction.name + ' ' + restriction.id : ''),
  )
  return 'Recorded result: ' + outcome + '. No second update.'
}

export function publish(
  s: State,
  p: Person,
  name: string,
  now: number,
  actor: string,
  details: string,
  options: {
    request?: string
    due?: number
    keep?: boolean
    only?: Tool
    target?: Person['desired']
  } = {},
) {
  const target = options.target ?? (options.keep ? p.desired : grants(s, p))
  p.rev++
  const event: Change = {
    id: 'EV-' + String(1001 + s.events.length),
    employee: p.id,
    rev: p.rev,
    name,
    actor,
    at: now,
    due: options.due ?? now,
    version: 1,
    source: options.request
      ? 'Approval'
      : actor === 'Clock'
        ? 'Scheduler'
        : actor === 'it'
          ? 'IT'
          : 'HR',
    request: options.request,
    details,
    deliveries: [],
  }
  s.events.push(event)
  record(
    s,
    now,
    actor,
    p.id,
    event.id,
    name,
    details + (options.request ? ' · ' + options.request : ''),
  )
  for (const request of s.requests)
    if (request.employee === p.id && request.status === 'Pending' && request.rev !== p.rev) {
      request.status = 'Expired'
      record(
        s,
        now,
        actor,
        p.id,
        request.id,
        'Request expired',
        'Profile changed at revision ' + p.rev,
      )
    }
  for (const report of s.reports) {
    if (report.employee !== p.id || report.status !== 'Open') continue
    if (report.tool === 'Workspace' || blocked(p)) {
      report.status = 'Superseded'
      record(s, now, actor, p.id, report.id, 'Report superseded', event.id)
    }
  }
  for (const tool of tools) {
    const interested = !options.keep && (!options.only || options.only === tool)
    const changed =
      interested &&
      (!equal(target[tool], p.desired[tool]) ||
        blocked(p) ||
        !!options.only ||
        name === 'Hired' ||
        name === 'Access restored' ||
        name === 'Inactivity lock lifted')
    const row: Delivery = {
      tool,
      before: p.access[tool].slice(),
      target: interested ? target[tool].slice() : p.desired[tool].slice(),
      attempts: [],
      status: 'No change',
      reason: '',
    }
    event.deliveries.push(row)
    if (!changed) continue
    const revokesProduction =
      tool === 'GitHub' && p.desired.GitHub.some((g) => g.endsWith(' production')) && !p.prodUntil
    const failed = s.events.some(
      (x) =>
        x.employee === p.id &&
        x.rev < p.rev &&
        x.deliveries.some((r) => r.tool === tool && r.status === 'Failed'),
    )
    row.urgent = blocked(p) || name === 'Leave started' || revokesProduction || failed
    p.desired[tool] = row.target.slice()
    for (const prior of s.events) {
      if (prior.employee !== p.id || prior.rev >= p.rev) continue
      const old = prior.deliveries.find((d) => d.tool === tool)!
      // A failed change has already reached the tool. Replace it with the new
      // complete target. Unsent ordinary changes still run in revision order.
      if (!row.urgent || !['Waiting', 'Failed'].includes(old.status)) continue
      old.status = 'Superseded'
      old.skippedAt = now
      old.reason = 'Replaced by ' + name + ' (' + event.id + ').'
      record(s, now, actor, p.id, prior.id, tool + ' · Superseded', old.reason)
    }
    row.status = 'Waiting'
    row.reason = 'Queued for delivery.'
  }
  if (!deferDispatch.has(s)) drain(s, now)
  return event
}

export function retry(s: State, eventId: string, tool: Tool, now: number, expected?: number) {
  const event = s.events.find((e) => e.id === eventId)
  const d = event?.deliveries.find((r) => r.tool === tool)
  check(event && d, 'Unknown delivery.')
  check(d.status === 'Failed', d.reason || 'Only a failed delivery can be retried.')
  check(
    expected === undefined || expected === d.attempts.length,
    'Another reviewer already retried this update. Refresh the results.',
  )
  const p = s.people[event.employee]
  check(
    equal(p.desired[tool], d.target) && (!blocked(p) || !d.target.length),
    'A newer change replaced this request.',
  )
  attempt(s, p, event, d, now, 'it')
  drain(s, now)
}
export function hire(s: State, data: Profile, now: number) {
  check(!s.people[data.id], 'Employee ID ' + data.id + ' already exists.')
  check(
    !Object.values(s.people).some((q) => q.email === data.email),
    'That work email is already in use.',
  )
  check(
    s.rules[data.dept + '/' + data.contract],
    'Missing access rule for ' + data.dept + ' / ' + data.contract + '. Contact IT.',
  )
  const p: Person = {
    ...data,
    accounts: {},
    status: 'Active',
    rev: 0,
    lastActivity: now,
    access: { Workspace: [], Slack: [], Jira: [], GitHub: [] },
    desired: { Workspace: [], Slack: [], Jira: [], GitHub: [] },
  }
  s.people[p.id] = p
  return publish(s, p, 'Hired', now, 'hr', data.dept + ' · ' + data.project + ' · ' + data.contract)
}
export function setHealth(s: State, t: Tool, on: boolean, now: number) {
  if (s.health[t].online === on) {
    s.health[t].checked = now
    return
  }
  const before = s.health[t].since
  s.health[t] = {
    online: on,
    checked: now,
    recovered: on ? now : undefined,
    since: on ? undefined : now,
  }
  record(
    s,
    now,
    'it',
    '',
    t,
    on ? 'Tool recovered' : 'Tool offline',
    on && before
      ? 'Offline for ' + Math.round((now - before) / 1000) + 's. Failed work requires a retry.'
      : 'New deliveries will fail.',
  )
}
