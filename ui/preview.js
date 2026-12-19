import { sample } from '../src/sample.ts'
import { tick, view, transact } from '../src/engine.ts'
import { profiles } from '../src/accounts.ts'

const base = 'surge.local.v2'
const clock = () => Date.now() + Number(localStorage.getItem(base + '.shift') || 0)
const who = () => sessionStorage.getItem(base + '.actor') || 'hr'
export const accounts = profiles
function read() {
  const text = localStorage.getItem(base)
  const state = text ? JSON.parse(text) : sample(clock())
  if (tick(state, clock()) || !text) localStorage.setItem(base, JSON.stringify(state))
  return state
}
export async function readState() {
  const s = read()
  try {
    return { ...view(s, who()), now: clock() }
  } catch {
    return { closed: true, now: clock() }
  }
}
export async function send(a) {
  if (a.op === 'switch') {
    const s = read()
    view(s, a.actor)
    sessionStorage.setItem(base + '.actor', a.actor)
    if (a.actor.startsWith('E')) {
      s.people[a.actor].lastActivity = clock()
      localStorage.setItem(base, JSON.stringify(s))
    }
    return 'Viewing as ' + profiles[a.actor].name
  }
  if (a.op === 'reset') {
    localStorage.removeItem(base + '.shift')
    const state = sample(clock(), a.empty, !a.online)
    localStorage.setItem(base, JSON.stringify(state))
    sessionStorage.setItem(base + '.actor', 'hr')
    return 'Sample records restored'
  }
  if (a.op === 'advance') {
    localStorage.setItem(
      base + '.shift',
      String(Number(localStorage.getItem(base + '.shift') || 0) + a.minutes * 60000),
    )
    read()
    return 'Test clock updated'
  }
  const { state, message } = transact(read(), who(), a, clock())
  localStorage.setItem(base, JSON.stringify(state))
  return message
}
