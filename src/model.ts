import type { Actor } from './accounts.ts'
export type { Actor } from './accounts.ts'
import { sha256 } from '@noble/hashes/sha2.js'
import { bytesToHex } from '@noble/hashes/utils.js'
import { z } from 'zod'

export const tools = ['Workspace', 'Slack', 'Jira', 'GitHub'] as const
export type Tool = (typeof tools)[number]
export const departments = ['Engineering', 'Design', 'Operations', 'People'] as const
export const contracts = ['Permanent', 'Intern', 'Contract'] as const
export const projects = ['Atlas', 'Nova', 'Orbit', 'Pulse'] as const
export const projectKeys = { Atlas: 'ATL', Nova: 'NOV', Orbit: 'ORB', Pulse: 'PLS' }
export const managers = { M1: 'Dilshan Silva', M2: 'Amara Jayasuriya', M4: 'Ruwan Shah' }
// Sri Lankan business dates use UTC+05:30, including when the host runs in UTC.
export function day(ms: number) {
  return new Date(ms + 19800000).toISOString().slice(0, 10)
}
export const staffSchema = z.object({
  id: z
    .string()
    .trim()
    .toUpperCase()
    .regex(/^E[0-9]{3,7}$/, 'Use an employee ID such as E106.'),
  name: z.string().trim().min(2).max(72),
  email: z.string().trim().email().max(150).toLowerCase(),
  dept: z.enum(departments),
  contract: z.enum(contracts),
  job: z.string().trim().min(2).max(46),
  project: z.enum(projects),
  manager: z.enum(['M1', 'M2', 'M4']),
  start: z.iso.date(),
})
export type Profile = z.infer<typeof staffSchema>
export type Grants = Record<Tool, string[]>
export type Status = 'Active' | 'On leave' | 'Suspended' | 'Resigned' | 'Exited' | 'Locked'
export type Account = { id: string; active: boolean; team?: string; address?: string }
export type Person = Profile & {
  status: Status
  rev: number
  access: Grants
  desired: Grants
  lastActivity: number | null
  leaveBeforeFreeze?: boolean
  accounts: Partial<Record<Tool, Account>>
  exitAt?: number
  prodUntil?: number
  hrConfirmed?: boolean
}
export const ruleSchema = z.object({
  group: z.string().trim().min(2).max(40),
  channels: z
    .array(z.string().regex(/^#[a-z0-9-]{1,32}$/))
    .min(1)
    .max(8),
  jira: z.enum(['Member', 'Reviewer', 'Viewer']),
  git: z.enum(['Read', 'Write', 'None']),
  reviewer: z.enum(['Read', 'None']).optional(),
})
export type Rule = z.infer<typeof ruleSchema>
export type Attempt = {
  remaining?: string[]
  team?: string
  changes?: string[]
  at: number
  actor: string
  outcome: 'Confirmed' | 'Failed'
  reason: string
}
export type Delivery = {
  released?: boolean
  urgent?: boolean
  skippedAt?: number
  tool: Tool
  before: string[]
  target: string[]
  attempts: Attempt[]
  status: 'Waiting' | 'Failed' | 'Confirmed' | 'No change' | 'Superseded'
  reason: string
}
export type Change = {
  id: string
  employee: string
  rev: number
  name: string
  actor: string
  at: number
  due: number
  source: string
  version: 1
  details: string
  deliveries: Delivery[]
  request?: string
}
export type Kind = 'Freeze' | 'Restore' | 'Terminate' | 'Production'
export type Review = {
  id: string
  employee: string
  rev: number
  action: Kind
  reason: string
  by: Actor
  at: number
  expiry?: number
  target: string
  status: 'Pending' | 'Approved' | 'Rejected' | 'Expired'
  reviewer?: Actor
  decided?: number
  decision?: string
}
export type Report = {
  reported?: string[]
  event?: string
  id: string
  tool: 'Workspace' | 'Slack'
  employee: string
  at: number
  detail: string
  status:
    | 'Open'
    | 'Unmatched'
    | 'Accepted'
    | 'Declined'
    | 'Corrected'
    | 'Pending'
    | 'Matched'
    | 'Superseded'
  rev: number
}
export type Audit = {
  seq: number
  at: number
  actor: string
  employee: string
  ref: string
  action: string
  details: string
  previous: string
  hash: string
}
export type Health = { recovered?: number; online: boolean; checked: number; since?: number }
export type Simulator = {
  paused: boolean
  missingChannel: string
  missingBoard: string
  protectedRepo: string
  conflicts: string[]
}
export function defaults(): Simulator {
  return { paused: false, missingChannel: '', missingBoard: '', protectedRepo: '', conflicts: [] }
}
export type State = {
  schema: 1
  sim: Simulator
  people: Record<string, Person>
  rules: Record<string, Rule>
  events: Change[]
  requests: Review[]
  reports: Report[]
  health: Record<Tool, Health>
  log: Audit[]
  threshold: number | null
}
export const manager = (id: string) => Object.hasOwn(managers, id)
export const blocked = (p: Pick<Person, 'status'>) =>
  ['Suspended', 'Locked', 'Exited'].includes(p.status)
export function requireThat(ok: unknown, message: string): asserts ok {
  if (!ok) throw new Error(message)
}
export function parse<T>(schema: z.ZodType<T>, input: unknown) {
  const result = schema.safeParse(input)
  if (!result.success) {
    const missing = result.error.issues.filter(
      (i) => i.code === 'invalid_type' || i.code === 'invalid_value' || i.code === 'too_small',
    )
    if (missing.length > 1)
      throw Error(
        'Check the required fields: ' + missing.map((i) => i.path.at(-1)).join(', ') + '.',
      )
    const issue = result.error.issues[0]
    throw Error((issue.path.length ? String(issue.path[0]) + ' · ' : '') + issue.message)
  }
  return result.data
}
export function byTool<T>(fn: (t: Tool) => T) {
  return Object.fromEntries(tools.map((t) => [t, fn(t)])) as Record<Tool, T>
}
export function empty(): State {
  const rules: State['rules'] = {}
  for (const d of departments)
    for (const c of contracts) {
      rules[d + '/' + c] = {
        group: d,
        channels: ['#all', '#' + d.toLowerCase()],
        jira: d === 'Engineering' ? 'Member' : 'Viewer',
        git: d === 'Engineering' ? (c === 'Permanent' ? 'Write' : 'Read') : 'None',
      }
    }
  return {
    schema: 1,
    sim: defaults(),
    people: {},
    rules,
    events: [],
    requests: [],
    reports: [],
    log: [],
    threshold: 48,
    health: byTool(() => ({ online: true, checked: 0 })),
  }
}
export function grants(s: State, p: Profile & Pick<Person, 'status' | 'prodUntil'>): Grants {
  if (blocked(p)) return byTool(() => [])
  if (p.status === 'On leave')
    return { Workspace: [p.email], Slack: ['#all'], Jira: [], GitHub: [] }
  const r = s.rules[p.dept + '/' + p.contract]
  requireThat(r, 'Missing access rule for ' + p.dept + ' / ' + p.contract + '. Contact IT.')
  const reviewer = p.job.toLowerCase() === 'reviewer'
  const permission = reviewer ? (r.git === 'None' ? 'None' : (r.reviewer ?? 'Read')) : r.git
  return {
    Workspace: [p.email, r.group],
    Slack: [
      ...new Set([
        ...r.channels.filter(
          (ch) => !projects.some((project) => ch === '#' + project.toLowerCase()),
        ),
        '#' + p.project.toLowerCase(),
      ]),
    ],
    Jira: [projectKeys[p.project] + ' · ' + (reviewer ? 'Reviewer' : r.jira)],
    GitHub:
      permission === 'None'
        ? []
        : [
            'surge/' + p.project.toLowerCase() + ' · ' + permission,
            ...(p.prodUntil ? [p.project + ' production'] : []),
          ],
  }
}
export function equal(a: unknown, b: unknown) {
  return JSON.stringify(a) === JSON.stringify(b)
}
export function digest(a: Omit<Audit, 'hash'>) {
  return bytesToHex(
    sha256(
      new TextEncoder().encode(
        JSON.stringify([a.seq, a.at, a.actor, a.employee, a.ref, a.action, a.details, a.previous]),
      ),
    ),
  )
}
export function record(
  s: State,
  at: number,
  actor: string,
  employee: string,
  ref: string,
  action: string,
  details: string,
) {
  const entry = {
    seq: s.log.length + 1,
    at,
    actor,
    employee,
    ref,
    action,
    details,
    previous: s.log.at(-1)?.hash || '0',
  }
  s.log.push({ ...entry, hash: digest(entry) })
}
export function integrity(s: State) {
  return s.log.findIndex(
    (a, i) => a.seq !== i + 1 || a.previous !== (s.log[i - 1]?.hash || '0') || a.hash !== digest(a),
  )
}
export function summary(event: Change) {
  const rows = event.deliveries.filter((d) => !['No change', 'Superseded'].includes(d.status))
  return {
    total: rows.length,
    done: rows.filter((d) => d.status === 'Confirmed').length,
    failed: rows.some((d) => d.status === 'Failed'),
    waiting: rows.some((d) => d.status === 'Waiting'),
  }
}
// Keep grant names out of saved URLs. Every link is still checked against the current account.
export function grantRef(employee: string, t: Tool, value: string) {
  return bytesToHex(sha256(new TextEncoder().encode(JSON.stringify([employee, t, value])))).slice(
    0,
    24,
  )
}
