import { managers } from './model.ts'

export const profiles = {
  hr: { name: 'Kavindi Perera', role: 'HR officer' },
  it: { name: 'Ishaan Fernando', role: 'IT administrator' },
  security: { name: 'Nisha Shah', role: 'Security' },
  audit: { name: 'Rayan Cruz', role: 'Auditor' },
  M1: { name: managers.M1, role: 'Manager' },
  M2: { name: managers.M2, role: 'Manager' },
  M4: { name: managers.M4, role: 'Manager' },
  E104: { name: 'Maya Perera', role: 'Employee' },
  E105: { name: 'Ravi Kumar', role: 'Employee' },
} as const
export type Actor = keyof typeof profiles
