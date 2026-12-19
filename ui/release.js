let csrf
export const accounts = {}
async function request(path, options) {
  const r = await fetch(path, { cache: 'no-store', ...options })
  if (r.status === 401) {
    location.replace('/login')
    throw Error('Sign in to continue.')
  }
  if (r.status === 403 && r.headers.get('X-Hub-Access') === 'closed') {
    location.replace('/signed-out')
    throw Error('This session has ended.')
  }
  const data = await r.json()
  if (!r.ok) throw Error(data.message || 'Request failed. Reload the page.')
  return data
}
export async function readState() {
  const r = await request('/api/state')
  csrf = r.csrf
  return r
}
export async function send(a) {
  const result = await request('/api/action', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-CSRF': csrf },
    body: JSON.stringify(a),
  })
  if (a.op === 'logout') location.assign('/signed-out')
  return result.message
}
