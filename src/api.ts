import { randomBytes } from 'node:crypto'
import express from 'express'
import type { Request, Response, ErrorRequestHandler } from 'express'
import helmet from 'helmet'
import { rateLimit } from 'express-rate-limit'
import type { Identity, Attempt } from './identity.ts'
import type { Store } from './db.ts'
import type { Actor, State } from './model.ts'
import { authorise, perform, view } from './engine.ts'

const random = () => randomBytes(32).toString('hex')
const sid = '__Host-surge'
const pre = '__Host-surge-login'
const cookieOptions = { secure: true, httpOnly: true, sameSite: 'lax' as const, path: '/' }
const readCookie = (req: Request, name: string) =>
  req.headers.cookie
    ?.split(';')
    .map((c) => c.trim())
    .find((c) => c.startsWith(name + '='))
    ?.slice(name.length + 1) || ''
function notice(res: Response, status: number, reason: string) {
  res.status(status).type('html')
    .send(`<!doctype html><html lang="en-GB"><head><meta charset="utf-8">
  <meta name="viewport" content="width=device-width,initial-scale=1"><title>Surge Lifecycle Hub</title>
  <link rel="stylesheet" href="/style.css"></head><body><main class="loading">
  <img src="/surge.svg" width="94" height="30" alt="Surge"><h1>Lifecycle Hub</h1><p>${reason}</p><p><a href="/login">Sign in with Keycloak</a></p></main></body></html>`)
}

type Session = { actor: Actor; csrf: string; expires: number; cutoff: number }
// Restoring an employee permits a new login. It must not revive a session from before the freeze.
function cutoff(state: State, actor: Actor) {
  return actor.startsWith('E')
    ? state.events.findLast(
        (e) =>
          e.employee === actor && ['Exited', 'Access frozen', 'Inactivity lock'].includes(e.name),
      )?.rev || 0
    : 0
}
export function makeApp(origin: string, db: Store, identity: Identity, clock = Date.now) {
  const app = express()
  const pending = new Map<string, Attempt & { expires: number }>()
  const sessions = new Map<string, Session>()
  app.disable('x-powered-by')
  app.set('trust proxy', 1)
  app.use(
    helmet({
      referrerPolicy: { policy: 'no-referrer' },
      contentSecurityPolicy: {
        directives: {
          defaultSrc: ["'self'"],
          frameAncestors: ["'none'"],
          objectSrc: ["'none'"],
          baseUri: ["'none'"],
          formAction: ["'self'"],
        },
      },
    }),
  )
  app.use((req, res, next) => {
    for (const [id, token] of pending) if (token.expires <= clock()) pending.delete(id)
    for (const [id, token] of sessions) if (token.expires <= clock()) sessions.delete(id)
    res.set('Cache-Control', 'no-store').set('X-Robots-Tag', 'noindex, nofollow')
    next()
  })
  // Crawlers can discover the access instructions, never an employee URL.
  app.get('/robots.txt', (req, res) =>
    res
      .type('text/plain')
      .send(
        'User-agent: *\nDisallow: /\nAllow: /help.html\nAllow: /llms.txt\nAllow: /sitemap.xml\nSitemap: ' +
          origin +
          '/sitemap.xml\n',
      ),
  )
  app.get('/llms.txt', (req, res) =>
    res
      .type('text/plain')
      .send(
        '# Surge Lifecycle Hub\n\n[Access and privacy](' +
          origin +
          '/help.html)\n\nUse an authorised session. Do not collect staff records or submit changes without user confirmation.\n',
      ),
  )
  app.get('/sitemap.xml', (req, res) =>
    res
      .type('application/xml')
      .send(
        '<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"><url><loc>' +
          origin +
          '/help.html</loc></url></urlset>',
      ),
  )
  app.get('/health', rateLimit({ windowMs: 60000, limit: 45 }), async (req, res) => {
    await db.run(() => true)
    res.json({ status: 'ok', revision: process.env.HUB_BUILD, fixture: process.env.HUB_SEED })
  })
  app.get('/signed-out', (req, res) => notice(res, 200, 'Your Hub session has ended.'))
  app.get('/login', rateLimit({ windowMs: 60000, limit: 25 }), async (req, res) => {
    const old = readCookie(req, sid)
    sessions.delete(old)
    if (old) res.clearCookie(sid, cookieOptions)
    const attempt = {
      state: random(),
      nonce: random(),
      verifier: random(),
      expires: clock() + 300000,
    }
    try {
      const next = await identity.begin(attempt)
      const id = random()
      pending.delete(readCookie(req, pre))
      pending.set(id, attempt)
      res.cookie(pre, id, { ...cookieOptions, maxAge: 300000 })
      res.redirect(303, next)
    } catch {
      notice(res, 503, 'The sign-in service is unavailable. Try again in a moment.')
    }
  })
  app.get('/callback', rateLimit({ windowMs: 60000, limit: 40 }), async (req, res) => {
    const id = readCookie(req, pre)
    const attempt = pending.get(id)
    pending.delete(id)
    res.clearCookie(pre, cookieOptions)
    if (
      !attempt ||
      typeof req.query.state !== 'string' ||
      attempt.state !== req.query.state ||
      req.query.error
    ) {
      return notice(res, 401, 'This sign-in was cancelled or has expired.')
    }
    let actor: Actor | undefined
    try {
      actor = await identity.finish(new URL(req.originalUrl, origin), attempt)
    } catch {
      return notice(res, 401, 'Your sign-in could not be verified. Try again.')
    }
    if (!actor) return notice(res, 403, 'This account has no assigned Hub role.')
    const who = actor
    const rev = await db.run((state, now) => {
      try {
        authorise(state, who)
      } catch {
        return null
      }
      if (who.startsWith('E')) state.people[who].lastActivity = now
      return cutoff(state, who)
    })
    if (rev === null) return notice(res, 403, 'This account has no active access.')
    const token = random()
    sessions.delete(readCookie(req, sid))
    sessions.set(token, { actor: who, csrf: random(), expires: clock() + 1800000, cutoff: rev })
    res.cookie(sid, token, { ...cookieOptions, maxAge: 1800000 })
    res.redirect(303, '/')
  })
  app.use(
    '/api',
    rateLimit({
      windowMs: 60000,
      limit: 240,
      message: { message: 'Too many requests. Try again in a minute.' },
    }),
  )
  app.use('/api', express.json({ limit: '12kb' }))
  app.all(['/api/state', '/api/action'], async (req, res) => {
    const key = readCookie(req, sid)
    const session = sessions.get(key)
    if (!session) return res.status(401).json({ message: 'Sign in to continue.' })
    const read = req.path === '/api/state'
    if (req.method !== (read ? 'GET' : 'POST')) return res.sendStatus(405)
    if (!read) {
      if (
        req.get('origin') !== origin ||
        req.get('X-CSRF') !== session.csrf ||
        !req.is('application/json')
      ) {
        return res.status(403).json({ message: 'Reload the page and try again.' })
      }
      if (req.body?.op === 'logout') {
        sessions.delete(key)
        res.clearCookie(sid, cookieOptions)
        return res.set('Clear-Site-Data', '"cache", "storage"').json({ message: 'Signed out' })
      }
    }
    const { actor, csrf } = session
    try {
      const result = await db.run((s, now) => {
        try {
          authorise(s, actor)
        } catch {
          return null
        }
        if (cutoff(s, actor) !== session.cutoff) return null
        if (read) return { ...view(s, actor), csrf, now }
        try {
          return { message: perform(s, actor, req.body, now) }
        } catch (err) {
          // Throw inside the transaction so a late validation error rolls it all back.
          if (err instanceof Error && err.constructor === Error) throw new InputError(err.message)
          throw err
        }
      })
      if (result === null) {
        sessions.delete(key)
        res.clearCookie(sid, cookieOptions)
        return res.set('X-Hub-Access', 'closed').status(403).json({ message: 'Access ended.' })
      }
      return res.json(result)
    } catch (err) {
      if (err instanceof InputError) return res.status(400).json({ message: err.message })
      throw err
    }
  })
  app.get(['/', '/index.html'], (req, res) => {
    if (!sessions.has(readCookie(req, sid))) return res.redirect(303, '/login')
    return res.sendFile('index.html', { root: 'dist/release', cacheControl: false })
  })
  app.use(express.static('dist/release', { index: false, cacheControl: false, dotfiles: 'deny' }))
  app.use((req, res) => res.status(404).json({ message: 'Page not found.' }))
  const errors: ErrorRequestHandler = (err, req, res, next) => {
    if (err.status === 400 || err.status === 413)
      return res.status(err.status).json({ message: 'Invalid or oversized request.' })
    if (err instanceof Error && err.message.startsWith('Stored history failed verification'))
      console.error(err.message)
    else console.error('Hub request failed', err instanceof Error ? err.name : 'Unknown error')
    return res.status(503).json({ message: 'The hub is unavailable. Please try again.' })
  }
  app.use(errors)
  return app
}
class InputError extends Error {}
