import { profiles } from './accounts.ts'
import { z } from 'zod'
import {
  parse,
  staffSchema,
  contracts,
  departments,
  ruleSchema,
  day,
  equal,
  tools,
  grants,
  requireThat as check,
  record,
  blocked,
  manager,
  integrity,
} from './model.ts'
import type { State, Person, Actor, Review, Report } from './model.ts'
import { publish, retry, hire, setHealth, receive, drain, deferDispatch } from './delivery.ts'

const text = z.string().trim().min(1).max(180)
const kind = z.enum(['Freeze', 'Restore', 'Terminate', 'Production'])
const editable = { id: z.string().regex(/^E\d{3,7}$/), rev: z.number().int().positive() }
const moment = z.number().int().min(0).max(253402214399999)
const expectedAccess = z.record(z.enum(tools), z.array(text).max(16)).optional()
const schema = z.discriminatedUnion('op', [
  z.object({ op: z.literal('hire'), fields: staffSchema, expectedAccess }),
  z.object({ op: z.literal('edit'), ...editable, fields: staffSchema, expectedAccess }),
  z.object({ op: z.literal('leave'), ...editable }),
  z.object({ op: z.literal('return'), ...editable }),
  z.object({ op: z.literal('resign'), ...editable, due: moment }),
  z.object({ op: z.literal('confirm'), ...editable }),
  z.object({ op: z.literal('unlock'), ...editable }),
  z.object({
    op: z.literal('request'),
    ...editable,
    action: kind,
    reason: text,
    target: z.string().max(48).optional(),
    expiry: moment.optional(),
  }),
  z.object({ op: z.literal('decide'), id: text, approved: z.boolean(), reason: text }),
  z.object({
    op: z.literal('retry'),
    event: text,
    tool: z.enum(tools),
    expected: z.number().int().positive().optional(),
  }),
  z.object({
    op: z.literal('receive'),
    event: text,
    tool: z.enum(tools),
    employee: editable.id,
    target: z.array(text).max(16),
  }),
  z.object({ op: z.literal('dispatch'), paused: z.boolean() }),
  z.object({
    op: z.literal('simulator'),
    missingBoard: z.string().regex(/^(?:[A-Z]{2,8})?$/),
    missingChannel: z.string().regex(/^(?:#[a-z0-9-]{1,32})?$/),
    protectedRepo: z.string().regex(/^(?:surge\/[a-z0-9_-]{1,40})?$/),
  }),
  z.object({
    op: z.literal('mailbox'),
    ...editable,
    address: z.string().trim().email().max(150).toLowerCase(),
  }),
  z.object({ op: z.literal('withdraw'), dept: z.enum(departments), contract: z.enum(contracts) }),
  z.object({ op: z.literal('limit'), hours: z.number().int().min(1).max(720).nullable() }),
  z.object({ op: z.literal('signal'), ...editable, at: moment.nullable() }),
  z.object({ op: z.literal('tool'), tool: z.enum(tools), online: z.boolean() }),
  z.object({
    op: z.literal('policy'),
    dept: z.enum(departments),
    contract: z.enum(contracts),
    rule: ruleSchema,
  }),
  z.object({
    op: z.literal('report'),
    id: z.string().regex(/^E\d{3,7}$/),
    ref: z
      .string()
      .trim()
      .regex(/^[A-Za-z0-9_-]{1,32}$/),
    tool: z.enum(['Slack', 'Workspace']),
    detail: z.string().trim().min(2).max(72),
  }),
  z.object({ op: z.literal('resolve'), id: text, accept: z.boolean() }),
  z.object({ op: z.literal('note'), seq: z.number().int().positive(), detail: text }),
])

function exit(s: State, p: Person, now: number, actor: string, reason: string, request?: string) {
  const due = actor === 'Clock' ? p.exitAt : now
  p.status = 'Exited'
  delete p.prodUntil
  delete p.exitAt
  delete p.hrConfirmed
  publish(s, p, 'Exited', now, actor, reason, { request, due })
}
// Check exit deadlines first so overdue work cannot restore access after a final exit.
export function tick(s: State, now: number) {
  const changed = s.log.length
  for (const t of tools) if (now - s.health[t].checked >= 60000) s.health[t].checked = now
  for (const r of s.requests)
    if (r.status === 'Pending' && r.expiry && r.expiry <= now) {
      r.status = 'Expired'
      record(s, now, 'Clock', r.employee, r.id, 'Request expired', 'Expiry reached before approval')
    }
  for (const p of Object.values(s.people)) {
    if (p.status === 'Exited') continue
    if (p.exitAt && now >= p.exitAt) {
      exit(s, p, now, 'Clock', 'Scheduled resignation')
      continue
    }
    if (p.status === 'Resigned') {
      if (p.lastActivity == null || s.threshold == null) {
        if (!s.log.some((x) => x.employee === p.id && x.action === 'Review inactivity data'))
          record(
            s,
            now,
            'Clock',
            p.id,
            'Policy',
            'Review inactivity data',
            'Missing activity or time limit',
          )
      } else if (now - p.lastActivity >= s.threshold * 3600000) {
        p.status = 'Locked'
        delete p.prodUntil
        publish(
          s,
          p,
          'Inactivity lock',
          now,
          'Clock',
          s.threshold + ' hours · Last activity ' + new Date(p.lastActivity).toISOString(),
        )
        continue
      }
    }
    if (p.prodUntil && now >= p.prodUntil) {
      const due = p.prodUntil
      delete p.prodUntil
      // Expiry still removes the exception if IT retired the assignment rule.
      const target = {
        ...p.desired,
        GitHub: p.desired.GitHub.filter((v) => !v.endsWith(' production')),
      }
      publish(s, p, 'Production expired', now, 'Clock', p.project + ' production access ended', {
        due,
        only: 'GitHub',
        target,
      })
    }
  }
  if (!deferDispatch.has(s)) drain(s, now)
  return changed !== s.log.length
}

function eligible(p: Person, r: Review, now: number) {
  if (r.action === 'Restore') return p.status === 'Suspended'
  if (r.action === 'Terminate') return p.status !== 'Exited'
  if (r.action === 'Freeze') return !blocked(p)
  return (
    p.status === 'Active' &&
    p.manager === r.by &&
    r.target === p.project &&
    !p.prodUntil &&
    !!r.expiry &&
    r.expiry > now &&
    p.access.GitHub.some((v) => v.startsWith('surge/' + p.project.toLowerCase() + ' · ')) &&
    equal(p.access.GitHub, p.desired.GitHub)
  )
}

export function authorise(s: State, actor: Actor) {
  check(Object.hasOwn(profiles, actor), 'No account is mapped to this sign-in.')
  if (actor.startsWith('E'))
    check(s.people[actor] && !blocked(s.people[actor]), 'This employee has no active access.')
}

// Filter in the API. Hiding a menu item alone would still send the underlying staff records.
export function view(s: State, actor: Actor) {
  authorise(s, actor)
  const admin = actor === 'it' || actor === 'hr'
  const management = manager(actor)
  const employee = actor.startsWith('E')
  const people = Object.values(s.people).filter((p) =>
    employee ? p.id === actor : management ? p.manager === actor : true,
  )
  const visible = new Set(people.map((p) => p.id))
  const showLog = actor === 'audit' || admin
  // Hide a link during a removal, even if the destination is still online.
  const directory = people.map((p) => {
    const pending = tools.filter(
      (t) =>
        !equal(p.access[t], p.desired[t]) ||
        s.events.some(
          (e) =>
            e.employee === p.id &&
            e.deliveries.some((d) => d.tool === t && ['Failed', 'Waiting'].includes(d.status)),
        ),
    )
    if (employee) {
      const access = Object.fromEntries(
        tools.map((t) => [t, pending.includes(t) ? [] : p.access[t]]),
      )
      return [
        p.id,
        {
          id: p.id,
          name: p.name,
          email: p.email,
          job: p.job,
          project: p.project,
          status: p.status,
          access,
          pending,
          prodUntil: pending.includes('GitHub') ? undefined : p.prodUntil,
        },
      ]
    }
    if (actor === 'security')
      return [
        p.id,
        {
          id: p.id,
          name: p.name,
          dept: p.dept,
          project: p.project,
          job: p.job,
          status: p.status,
          rev: p.rev,
        },
      ]
    if (actor === 'audit') return [p.id, { id: p.id, name: p.name }]
    const { lastActivity, hrConfirmed, accounts, ...teamInfo } = p
    return [p.id, { ...(management ? teamInfo : p), pending }]
  })
  return {
    people: Object.fromEntries(directory),
    sim: actor === 'it' ? s.sim : undefined,
    threshold: admin ? s.threshold : undefined,
    review: admin
      ? people
          .filter((p) => p.status === 'Resigned' && (p.lastActivity == null || s.threshold == null))
          .map(
            (p) =>
              p.id +
              ' / ' +
              (p.lastActivity == null ? 'Last activity unknown' : 'Inactivity limit missing'),
          )
      : [],
    events: admin || actor === 'audit' ? s.events : [],
    health: admin || actor === 'audit' ? s.health : {},
    rules: admin ? s.rules : {},
    requests: s.requests.filter(
      (r) => admin || actor === 'audit' || (r.by === actor && visible.has(r.employee)),
    ),
    reports: s.reports.filter(
      (r) => actor === 'it' || actor === 'audit' || (actor === 'hr' && r.tool === 'Workspace'),
    ),
    log: showLog ? s.log : [],
    badEntry: showLog ? integrity(s) : -1,
    me: {
      role: profiles[actor].role,
      name: employee ? s.people[actor].name : profiles[actor].name,
    },
    staff:
      admin || actor === 'audit'
        ? Object.fromEntries(Object.entries(profiles).filter(([key]) => !key.startsWith('E')))
        : {},
    actor,
  }
}

export function perform(s: State, actor: Actor, raw: unknown, now: number) {
  authorise(s, actor)
  const a = parse(schema, raw)
  const hr = () => check(actor === 'hr', 'Only HR can make this change.')
  const it = () => check(actor === 'it', 'Only IT can make this change.')
  if (a.op === 'receive') {
    it()
    return receive(s, a.event, a.tool, a.employee, a.target, now)
  }
  if (a.op === 'dispatch') {
    it()
    s.sim.paused = a.paused
    record(
      s,
      now,
      actor,
      '',
      'Outbox',
      a.paused ? 'Dispatcher paused' : 'Dispatcher resumed',
      'Urgent restrictions still run.',
    )
    if (!a.paused) drain(s, now)
    return a.paused ? 'Ordinary deliveries paused' : 'Queued work processed'
  }
  if (a.op === 'simulator') {
    it()
    const { op, ...faults } = a
    Object.assign(s.sim, faults)
    record(s, now, actor, '', 'Tools', 'Simulator settings', JSON.stringify(faults))
    return 'Test conditions saved. Retry failed deliveries separately.'
  }
  if (a.op === 'limit') {
    it()
    s.threshold = a.hours
    record(
      s,
      now,
      actor,
      '',
      'Policy',
      'Notice period check',
      a.hours == null ? 'No time limit' : a.hours + ' hours',
    )
    return 'Inactivity limit updated'
  }
  if (a.op === 'withdraw') {
    it()
    const key = a.dept + '/' + a.contract
    check(s.rules[key], 'This rule is already unavailable.')
    delete s.rules[key]
    record(s, now, actor, '', key, 'Rule withdrawn', 'Existing access unchanged.')
    return 'Rule withdrawn'
  }
  if (a.op === 'hire') {
    hr()
    check(a.fields.start === day(now), 'Use today’s date for a confirmed starter in Sri Lanka.')
    if (a.expectedAccess) {
      const target = grants(s, { ...a.fields, status: 'Active' })
      check(
        tools.every((t) => equal(target[t], a.expectedAccess![t])),
        'The access rule changed. Open a fresh preview.',
      )
    }
    hire(s, a.fields, now)
    return 'Employee registered'
  }
  if (a.op === 'tool') {
    it()
    setHealth(s, a.tool, a.online, now)
    return a.tool + (a.online ? ' is online' : ' is offline')
  }
  if (a.op === 'retry') {
    it()
    retry(s, a.event, a.tool, now, a.expected)
    return s.events.find((e) => e.id === a.event)!.deliveries.find((d) => d.tool === a.tool)!
      .status === 'Failed'
      ? 'Retry failed. Check tool health.'
      : a.tool + ' confirmed the change'
  }
  if (a.op === 'policy') {
    it()
    const key = a.dept + '/' + a.contract
    check(
      new Set(a.rule.channels).size === a.rule.channels.length,
      'Enter each Slack channel once.',
    )
    s.rules[key] = a.rule
    record(s, now, actor, '', key, 'Rule saved', 'Applies at the next relevant assignment')
    return 'Rule saved for future changes'
  }
  if (a.op === 'note') {
    it()
    const prev = s.log[a.seq - 1]
    check(prev, 'Unknown audit entry.')
    record(s, now, actor, prev.employee, 'Entry ' + prev.seq, 'Correction', a.detail)
    return 'Linked correction added'
  }
  if (a.op === 'report') {
    it()
    const id = a.tool + '/' + a.ref
    const prior = s.reports.find((r) => r.id === id)
    if (prior) {
      check(
        prior.detail === a.detail && a.id === prior.employee,
        'This reference has different contents.',
      )
      return 'Already received. No new change.'
    }
    const p = s.people[a.id]
    if (a.tool === 'Slack')
      check(/^#[a-z0-9-]{1,32}$/.test(a.detail), 'Enter a channel such as #extra.')
    const r: Report = {
      id,
      at: now,
      employee: a.id,
      tool: a.tool,
      detail: a.detail,
      status: p ? 'Open' : 'Unmatched',
      rev: p?.rev ?? 0,
    }
    if (p && a.tool === 'Workspace' && a.detail === p.name) r.status = 'Matched'
    if (p && a.tool === 'Slack') {
      check(
        !blocked(p) && equal(p.desired.Slack, p.access.Slack),
        'Resolve any pending Slack change first.',
      )
      if (p.access.Slack.includes(a.detail)) r.status = 'Matched'
      else p.access.Slack = [...p.access.Slack, a.detail]
      r.reported = p.access.Slack.slice()
    }
    s.reports.push(r)
    record(s, now, actor, a.id, id, 'Incoming ' + a.tool, a.detail)
    if (r.status === 'Matched') return 'Reported access already matches.'
    return p ? 'Change received for review' : 'Unknown employee. Report held for review.'
  }
  if (a.op === 'resolve') {
    check(actor === 'hr' || actor === 'it', 'Only HR or IT can review incoming changes.')
    const r = s.reports.find((x) => x.id === a.id)
    check(r?.status === 'Open', 'This report is no longer open.')
    if (r.tool === 'Slack') it()
    else hr()
    const p = s.people[r.employee]
    check(p && !blocked(p), 'The employee has no active access.')
    if (p.rev !== r.rev && r.tool === 'Workspace') {
      r.status = 'Superseded'
      record(s, now, actor, p.id, r.id, r.status, 'Employee record changed before review.')
      return 'Employee record changed. Request a fresh report.'
    }
    if (r.tool === 'Slack') {
      r.status = 'Pending'
      r.event = publish(s, p, 'Slack corrected', now, actor, r.id, {
        only: 'Slack',
        target: p.desired,
      }).id
    } else {
      r.status = a.accept ? 'Accepted' : 'Declined'
      if (a.accept && p.name !== r.detail) {
        const old = p.name
        p.name = r.detail
        publish(s, p, 'Name corrected', now, actor, old + ' → ' + p.name, { keep: true })
      }
    }
    record(s, now, actor, p.id, r.id, r.status, r.detail)
    return 'Report ' + r.status.toLowerCase()
  }
  if (a.op === 'decide') {
    it()
    const r = s.requests.find((x) => x.id === a.id)
    check(r?.status === 'Pending', 'This request has been decided or has expired.')
    check(r.by !== actor, 'Independent approval is required.')
    const p = s.people[r.employee]
    r.reviewer = actor
    r.decided = now
    r.decision = a.reason
    if (p.rev !== r.rev || !eligible(p, r, now)) {
      r.status = 'Expired'
      record(s, now, actor, p.id, r.id, 'Request expired', a.reason)
      return 'Request expired. Submit a fresh one.'
    }
    r.status = a.approved ? 'Approved' : 'Rejected'
    record(s, now, actor, p.id, r.id, r.action + ' · ' + r.status, a.reason)
    if (!a.approved) return 'Request rejected'
    switch (r.action) {
      case 'Terminate':
        exit(s, p, now, actor, a.reason, r.id)
        break
      case 'Freeze':
        p.leaveBeforeFreeze = p.status === 'On leave'
        p.status = 'Suspended'
        delete p.prodUntil
        publish(s, p, 'Access frozen', now, actor, a.reason, { request: r.id })
        break
      case 'Restore':
        p.status = p.exitAt ? 'Resigned' : p.leaveBeforeFreeze ? 'On leave' : 'Active'
        delete p.leaveBeforeFreeze
        p.lastActivity = now
        publish(s, p, 'Access restored', now, actor, a.reason, { request: r.id })
        break
      case 'Production':
        p.prodUntil = r.expiry
        publish(s, p, 'Production granted', now, actor, a.reason, {
          request: r.id,
          only: 'GitHub',
          target: { ...p.desired, GitHub: [...p.desired.GitHub, p.project + ' production'] },
        })
        break
    }
    return 'Decision saved. Check tool results.'
  }
  // Refuse cross-team references before disclosing whether the ID exists.
  if (actor !== 'hr' && actor !== 'it' && actor !== 'security') {
    check(
      manager(actor) &&
        a.op === 'request' &&
        a.action === 'Production' &&
        s.people[a.id]?.manager === actor,
      'This action is unavailable.',
    )
  }
  const p = s.people[a.id]
  check(p, 'Employee not found.')
  check(p.rev === a.rev, 'This profile has changed. Close and reopen it before trying again.')
  check(p.status !== 'Exited', 'Exited employees cannot be reactivated.')
  if (a.op === 'signal') {
    it()
    check(a.at === null || a.at <= now, 'Activity cannot be in the future.')
    p.lastActivity = a.at
    record(
      s,
      now,
      actor,
      p.id,
      'Policy',
      'Simulated activity',
      a.at === null ? 'Signal missing' : new Date(a.at).toISOString(),
    )
    return 'Activity signal recorded'
  }
  if (a.op === 'mailbox') {
    it()
    check(p.access.Workspace.length && p.accounts.Workspace, 'No active mailbox.')
    check(
      !Object.values(s.people).some(
        (q) => q.id !== p.id && q.accounts.Workspace?.address === a.address,
      ),
      'That mailbox address is reserved.',
    )
    const before = p.access.Workspace[0]
    p.access.Workspace[0] = a.address
    p.accounts.Workspace.address = a.address
    const report: Report = {
      id: 'Workspace/mail-' + s.log.length,
      tool: 'Workspace',
      employee: p.id,
      at: now,
      detail: a.address,
      status: 'Matched',
      rev: p.rev,
      reported: p.access.Workspace.slice(),
    }
    s.reports.push(report)
    record(s, now, actor, p.id, report.id, 'Workspace simulator', before + ' → ' + a.address)
    return 'Simulator mailbox changed. The HR address is unchanged.'
  }
  if (a.op === 'request') {
    if (a.action === 'Production')
      check(
        manager(actor) && p.manager === actor,
        'Only the current manager can request production access.',
      )
    else if (a.action === 'Freeze')
      check(actor === 'security' || actor === 'hr', 'A freeze must be requested by HR or Security.')
    else hr()
    const prod = a.action === 'Production'
    if (prod) {
      check(!a.target || a.target === p.project, 'Select the employee’s assigned project.')
      check(a.expiry && a.expiry > now, 'The production expiry must be in the future.')
      check(
        !s.events.some(
          (e) =>
            e.employee === p.id &&
            e.deliveries.some(
              (d) => d.tool === 'GitHub' && ['Waiting', 'Failed'].includes(d.status),
            ),
        ),
        'Resolve the pending GitHub delivery first.',
      )
    }
    const r: Review = {
      id: 'RQ-' + String(s.requests.length + 301),
      action: a.action,
      reason: a.reason,
      employee: p.id,
      by: actor,
      rev: p.rev,
      at: now,
      target: prod ? p.project : 'All tools',
      status: 'Pending',
      expiry: prod ? a.expiry : undefined,
    }
    check(
      eligible(p, r, now),
      prod
        ? 'Check the project, confirmed repository permission and future expiry.'
        : 'The employment status does not allow this request.',
    )
    check(
      !s.requests.some(
        (x) => x.employee === p.id && x.action === r.action && x.status === 'Pending',
      ),
      'This request is already pending.',
    )
    s.requests.push(r)
    record(s, now, actor, p.id, r.id, r.action + ' requested', r.reason)
    return 'Request sent to IT'
  }
  if (a.op === 'confirm') {
    hr()
    check(p.status === 'Locked' && !p.hrConfirmed, 'There is no lock awaiting HR confirmation.')
    p.hrConfirmed = true
    record(s, now, actor, p.id, 'HR', 'Return confirmed', 'IT can now lift the lock.')
    return 'Return confirmed'
  }
  if (a.op === 'unlock') {
    it()
    check(
      p.status === 'Locked' && p.hrConfirmed,
      'HR must confirm the return before IT can lift a lock.',
    )
    p.status = 'Resigned'
    delete p.hrConfirmed
    p.lastActivity = now
    publish(s, p, 'Inactivity lock lifted', now, actor, 'Scheduled exit kept')
    return 'Lock lifted'
  }
  hr()
  if (a.op === 'leave') {
    check(p.status === 'Active', 'Only active employees can start leave.')
    delete p.prodUntil
    p.status = 'On leave'
    publish(s, p, 'Leave started', now, actor, 'Access paused')
    return 'Leave recorded'
  }
  if (a.op === 'return') {
    check(p.status === 'On leave', 'The employee is not on leave.')
    p.status = 'Active'
    publish(s, p, 'Returned from leave', now, actor, 'Current permissions restored')
    return 'Return recorded'
  }
  if (a.op === 'resign') {
    check(a.due > now && a.due < 8640000000000000, 'The exit must be in the future.')
    check(p.status === 'Active', 'Only active employees can give notice.')
    p.status = 'Resigned'
    p.exitAt = a.due
    publish(
      s,
      p,
      'Resignation recorded',
      now,
      actor,
      'Exit scheduled for ' + new Date(a.due).toISOString(),
      { keep: true },
    )
    return 'Resignation scheduled'
  }
  if (a.op === 'edit') {
    check(!blocked(p), 'Restore access before editing this employee.')
    const f = a.fields
    check(f.id === p.id && f.start === p.start, 'ID and start date cannot change.')
    check(
      !Object.values(s.people).some((q) => q.id !== p.id && q.email === f.email),
      'That work email is already in use.',
    )
    const changed = (Object.keys(f) as (keyof typeof f)[]).filter((k) => f[k] !== p[k])
    if (!changed.length) return 'No changes to save'
    const details = changed.map((k) => k + ' · ' + p[k] + ' → ' + f[k]).join(' / ')
    const move = f.dept !== p.dept || f.project !== p.project
    const assignment = move || f.job !== p.job || f.contract !== p.contract
    if (assignment) {
      check(
        s.rules[f.dept + '/' + f.contract],
        'Missing access rule for ' + f.dept + ' / ' + f.contract + '. Contact IT.',
      )
    }
    const name = move
      ? 'Team moved'
      : assignment
        ? 'Role or contract changed'
        : changed.length === 1 && changed[0] === 'manager'
          ? 'Manager changed'
          : 'Profile corrected'
    const email = p.email !== f.email
    const candidate = { ...p, ...f }
    if (assignment) delete candidate.prodUntil
    // Correcting an address should not silently pick up a later group policy.
    const addressOnly = email && !assignment
    const target = addressOnly
      ? { ...p.desired, Workspace: [f.email, ...p.desired.Workspace.slice(1)] }
      : assignment
        ? grants(s, candidate)
        : p.desired
    // A policy can change while HR is reading the preview in another tab.
    if (a.expectedAccess)
      check(
        tools.every((t) => equal(target[t], a.expectedAccess![t])),
        'The access rule changed. Open a fresh preview.',
      )
    if (assignment) delete p.prodUntil
    Object.assign(p, f)
    publish(s, p, name, now, actor, details, {
      keep: !assignment && !email,
      only: addressOnly ? 'Workspace' : undefined,
      target,
    })
    return 'Profile updated'
  }
  throw Error('Unknown action.')
}
export function transact(original: State, actor: Actor, a: unknown, now: number) {
  const state = structuredClone(original)
  tick(state, now)
  const message = perform(state, actor, a, now)
  return { state, message }
}
