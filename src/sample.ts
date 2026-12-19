import { empty, day, tools } from './model.ts'
import type { Profile } from './model.ts'
import { hire, setHealth } from './delivery.ts'
import { perform } from './engine.ts'
// Fictional accounts shared by the demo and the isolated manual test fixtures.
const staff: [
  string,
  string,
  Profile['dept'],
  Profile['contract'],
  string,
  Profile['project'],
  Profile['manager'],
][] = [
  ['E104', 'Maya Perera', 'Engineering', 'Intern', 'Developer', 'Atlas', 'M1'],
  ['E105', 'Ravi Kumar', 'Design', 'Permanent', 'Product designer', 'Nova', 'M2'],
  ['E108', 'Aisha Rahman', 'Engineering', 'Permanent', 'Developer', 'Pulse', 'M1'],
  ['E110', 'Sahan Jayasinghe', 'Operations', 'Contract', 'Analyst', 'Orbit', 'M2'],
  ['E112', 'Zara Ali', 'Design', 'Contract', 'UX researcher', 'Nova', 'M2'],
  ['E113', 'Kasun Fernando', 'Engineering', 'Permanent', 'Reviewer', 'Atlas', 'M1'],
  ['E114', 'Nila Rajan', 'Engineering', 'Intern', 'Developer', 'Atlas', 'M1'],
  ['E115', 'Aaron Thomas', 'People', 'Permanent', 'HR assistant', 'Orbit', 'M2'],
  ['E116', 'Anjali Dias', 'Design', 'Intern', 'Designer', 'Pulse', 'M2'],
  ['E117', 'Milan Fernando', 'Engineering', 'Permanent', 'Developer', 'Nova', 'M1'],
  ['E118', 'Aanya Silva', 'Engineering', 'Permanent', 'Developer', 'Atlas', 'M1'],
  ['E119', 'Kavish Sen', 'Operations', 'Contract', 'Coordinator', 'Pulse', 'M2'],
]
export function sample(now: number, omitMaya = false, incident = true) {
  const s = empty()
  for (const [idx, [id, name, dept, contract, job, project, manager]] of staff.entries()) {
    if (id === 'E104' && omitMaya) continue
    const time = now - (36 - idx) * 86400000
    hire(
      s,
      {
        id,
        name,
        email: name.split(' ')[0].toLowerCase() + '@example.test',
        dept,
        contract,
        job,
        project,
        manager,
        start: day(time),
      },
      time,
    )
  }
  const actions: [number, Parameters<typeof perform>[1], unknown][] = [
    [180, 'hr', { op: 'leave', id: 'E110', rev: 1 }],
    [121, 'hr', { op: 'resign', id: 'E112', rev: 1, due: now + 7 * 86400000 }],
    [
      73,
      'hr',
      { op: 'request', id: 'E114', rev: 1, action: 'Terminate', reason: 'Contract ended' },
    ],
    [55, 'it', { op: 'tool', tool: 'GitHub', online: false }],
    [54, 'it', { op: 'decide', id: 'RQ-301', approved: true, reason: 'Exit confirmed by HR' }],
    [
      27,
      'M1',
      {
        op: 'request',
        id: 'E108',
        rev: 1,
        action: 'Production',
        expiry: now + 86400000,
        reason: 'Pulse release support',
      },
    ],
    [
      12,
      'hr',
      { op: 'request', id: 'E117', rev: 1, action: 'Freeze', reason: 'Lost device reported' },
    ],
  ]
  if (incident) for (const [ago, who, what] of actions) perform(s, who, what, now - ago * 60000)
  for (const t of tools) s.health[t].checked = now
  for (const p of Object.values(s.people)) p.lastActivity = now - 3 * 3600000
  return s
}
