import type { Change, Report, Tool, Audit } from './model.ts'

// A request time tells us what HR wanted. Only a tool receipt tells us
// which permissions still existed at the time an auditor selected.
export function pastAccess(
  events: Change[],
  reports: Report[],
  employee: string,
  tool: Tool,
  at: number,
) {
  let access: string[] | undefined
  let team: string | undefined
  let time = -1
  let reference = ''
  let pending = ''
  let goal: string[] = []
  for (const e of events) {
    if (e.employee !== employee || e.at > at) continue
    const row = e.deliveries.find((d) => d.tool === tool)
    if (!row || row.status === 'No change') continue
    goal = row.target
    const receipt = row.attempts.findLast((a) => a.at <= at)
    if (row.skippedAt === undefined || row.skippedAt > at)
      pending = receipt?.outcome === 'Confirmed' ? '' : e.id
    const snapshot =
      receipt?.remaining ?? (receipt?.outcome === 'Confirmed' ? row.target : undefined)
    if (receipt && snapshot && receipt.at >= time) {
      time = receipt.at
      access = snapshot
      team = receipt.team
      reference = e.id
    }
  }
  for (const r of reports) {
    if (r.employee !== employee || r.tool !== tool || r.at > at || !r.reported || r.at <= time)
      continue
    time = r.at
    access = r.reported
    reference = r.id
    if (JSON.stringify(r.reported) !== JSON.stringify(goal)) pending = r.id
  }
  return { time, access, team, reference, pending, goal }
}

export function relevantTools(log: Audit, events: Change[]) {
  const event = events.find((e) => e.id === log.ref || e.request === log.ref)
  if (event) {
    const exact = event.deliveries.find((d) => log.action.startsWith(d.tool + ' · '))
    return exact
      ? [exact.tool]
      : event.deliveries.filter((d) => d.status !== 'No change').map((d) => d.tool)
  }
  return [log.ref.split('/')[0], log.action.split(' ')[1]]
}
