import { accounts, readState, send } from 'hub-adapter'
import {
  h,
  ico,
  date,
  local,
  btn,
  iconBtn,
  select,
  field,
  note,
  avatar,
  appIcon,
} from './components.js'
import { grantRef, tools, contracts, departments, blocked } from '../src/model.ts'
import { pages, title, actions, label, shell, controls, results } from './workspace.js'
import {
  form,
  pairs,
  meta,
  profile,
  editor,
  preview,
  eventView,
  reviewView,
  ruleView,
  service,
  settings,
  inspect,
  auditEntry,
  past,
} from './panels.js'

const $ = (q) => document.querySelector(q)
const app = $('#app'),
  dialog = $('#dialog'),
  toast = $('#toast')
const filters = () => ({
  page: 0,
  search: '',
  department: '',
  status: '',
  tool: '',
  date: '',
  sort: 0,
})
let data,
  page = '',
  f = filters(),
  person,
  draft,
  timer,
  busy = false,
  generation = 0
const current = () => ({ id: person.id, rev: person.rev })
const parseLocal = (t) => Date.parse(t + (t.length === 16 ? ':00' : '') + '+05:30')
const route = () => location.hash.slice(2).split('/').map(decodeURIComponent)
const base = () => location.pathname + '#/' + page
const go = (path) => {
  history.replaceState(null, '', path)
}
const explain = (message, success = false) => {
  if (dialog.open) {
    const box = $('#error')
    box.textContent = message
    box.hidden = false
    box.classList.toggle('success', success)
    dialog.scrollTop = 0
    return
  }
  toast.textContent = message
  toast.classList.add('show')
  clearTimeout(timer)
  timer = setTimeout(() => toast.classList.remove('show'), 5000)
}
const fail = (e) => explain(e.message || 'The operation could not be completed.')
function panel(heading, content, wide = false) {
  dialog.className = wide ? 'drawer' : ''
  dialog.innerHTML = `<div class="dialog-head"><h2 id="dialog-title" tabindex="-1">${h(heading)}</h2>${iconBtn('Close', 'close', 'x')}</div><div class="dialog-body">
    <div role="alert" id="error" hidden></div>${content}</div>`
  if (!dialog.open) dialog.showModal()
  dialog.scrollTop = 0
  $('#dialog-title').focus({ preventScroll: true })
}
function close() {
  dialog.close()
  dialog.replaceChildren()
  const from = location.hash
  if (page) go(base())
  if (document.activeElement === document.body) {
    const origin = [...app.querySelectorAll('a')].find((a) => a.hash === from)
    ;(origin || $('#main'))?.focus({ preventScroll: true })
  }
  person = null
  draft = null
}
function refreshList(focus) {
  $('#list').innerHTML = results(data, page, f)
  if (focus)
    document
      .querySelector('[data-a="' + focus + '"]:not(:disabled)')
      ?.focus({ preventScroll: true })
}
function render() {
  document.title = title(data.actor, page) + ' | Surge Lifecycle Hub'
  app.innerHTML = shell(data, page)
  $('#view').innerHTML = controls(data, page, f) + '<div id="list"></div>'
  refreshList()
}

// Bookmarks are lookups in the current server-filtered view. A fragment can
// open a permitted record, but can never request an edit, retry or approval.
function detail(kind, id, tool, ref) {
  const event = data.events.find((e) => e.id === id)
  const request = data.requests.find((r) => r.id === id)
  const report = data.reports.find((r) => r.id === id)
  const p = Object.hasOwn(data.people, id) ? data.people[id] : undefined
  if (page === 'users' && kind === 'profile' && p) {
    person = p
    return panel('Employee profile', profile(data, p), true)
  }
  if (page === 'activity' && kind === 'event' && event)
    return panel(event.id + ' / ' + event.name, eventView(data, event), true)
  if (page === 'approvals' && kind === 'review' && request)
    return panel('Review ' + id, reviewView(data, request))
  if (page === 'inbox' && kind === 'inspect' && report)
    return panel('Incoming report', inspect(data, report))
  if (page === 'health' && kind === 'service' && tools.includes(id))
    return panel(label(id), service(data, id))
  if (
    page === 'rules' &&
    kind === 'rule' &&
    departments.some((d) => contracts.some((c) => id === d + '/' + c))
  )
    return panel(id.replace('/', ' / '), ruleView(data, id))
  if (page === 'audit' && kind === 'log' && /^\d+$/.test(id) && data.log[Number(id) - 1])
    return panel('Audit entry ' + id, auditEntry(data, data.log[Number(id) - 1]))
  const grant =
    p?.access?.[tool] && tools.includes(tool)
      ? p.access[tool].find((v) => grantRef(id, tool, v) === ref)
      : undefined
  if (
    page === 'tools' &&
    kind === 'open' &&
    id === data.actor &&
    p &&
    !blocked(p) &&
    tools.includes(tool) &&
    p.access[tool].includes(grant)
  ) {
    const resource = {
      Workspace: grant === p.email ? 'Mailbox' : 'Workspace group',
      Slack: 'Channel',
      Jira: 'Project board',
      GitHub: grant.endsWith(' production') ? 'Environment' : 'Repository',
    }[tool]
    return panel(
      label(tool),
      `<h3 class="destination">${appIcon(tool)}${h(grant)}</h3>` +
        pairs([
          [resource, grant],
          ['Account', p.email],
          ['Employee', p.name + ' (' + id + ')'],
          ['Project', p.project],
          ...(grant.endsWith(' production') ? [['Expires', date(p.prodUntil)]] : []),
        ]) +
        note('You are viewing a simulated ' + label(tool) + ' account.'),
    )
  }
  go(base())
  explain('This link is unavailable for your account.')
}

async function load({ focus = false, reopen = true } = {}) {
  const token = ++generation
  try {
    const fresh = await readState()
    if (token !== generation) return
    if (dialog.open) {
      dialog.close()
      dialog.replaceChildren()
    }
    person = null
    draft = null
    const previous = data?.actor
    data = fresh
    if (data.closed && __PREVIEW__) {
      app.innerHTML =
        '<main class="loading"><h1>Access closed</h1>' +
        btn('Change test account', 'switch') +
        '</main>'
      return
    }
    const links = pages(data.actor)
    let [next, ...parts] = location.hash.startsWith('#/') ? route() : []
    if (!links.includes(next)) {
      if (next) explain('This page is unavailable for your account.')
      next = links[0]
      parts = []
    }
    if (next !== page || previous !== data.actor) f = filters()
    page = next
    if (!parts.length || !reopen) go(base())
    render()
    if (focus && !parts.length) {
      $('#main').focus({ preventScroll: true })
      window.scrollTo(0, 0)
    }
    if (parts.length && reopen) detail(...parts)
  } catch (e) {
    if (token !== generation) return
    if (dialog.open) dialog.close()
    data = null
    app.innerHTML = `<main class="loading"><h1>Unable to open the hub</h1><p>${h(e.message)}</p>${btn('Try again', 'refresh', 'primary')}</main>`
  }
}

function accountPicker() {
  if (!__PREVIEW__) return
  panel(
    'Test accounts',
    Object.entries(accounts)
      .map(
        ([k, v]) =>
          `<button class="history" data-a="identity:${k}">${avatar(v.name)}<span>${h(v.name)}<small>${h(v.role)} / ${k}</small></span>${data.actor === k ? ico('check') : ''}</button>`,
      )
      .join(''),
  )
}
function localControls() {
  if (!__PREVIEW__) return
  panel(
    'Local test',
    note(
      'Only this browser stores these fictional records. Hosted accounts sign in through Keycloak.',
    ) +
      actions(btn('Change test account', 'switch', 'primary')) +
      `<h3>Test clock</h3><p>${date(data.now)} in Sri Lanka</p>` +
      form(
        'advance',
        field('Minutes to add', 'minutes', 60, 'number', 'min="1" max="525600"'),
        'Advance clock',
      ) +
      '<h3>Reset records</h3>' +
      actions(btn('Restore sample data', 'reset:full'), btn('Start without E104', 'reset:empty')),
  )
}
function deliveryCopy(id, t) {
  const event = data.events.find((e) => e.id === id)
  const d = event.deliveries.find((row) => row.tool === t)
  panel(
    'Deliver a copy to ' + t,
    form(
      'copy:' + id + ':' + t,
      note('The original event is kept. A different employee or permission triggers a conflict.') +
        field('Employee ID', 'employee', event.employee) +
        field('Permissions, separated by commas', 'target', d.target.join(', '), 'text', '', false),
      'Send copy',
    ),
  )
}
const verbs = {
  leave: 'Start leave',
  return: 'End leave',
  confirm: 'Confirm return',
  unlock: 'Lift inactivity lock',
}
const descriptions = {
  leave: 'Keep the mailbox and #all. Pause project access and end any production exception.',
  return: 'Restore access under the current rule. Production access needs a new decision.',
  confirm: 'IT can lift the lock after this confirmation. The scheduled exit stays in place.',
  unlock: 'Restore ordinary access until the scheduled exit. HR must have confirmed this return.',
}
function requestForm(kind) {
  const prod = kind === 'Production'
  panel(
    'Request ' +
      {
        Terminate: 'termination',
        Freeze: 'a freeze',
        Restore: 'restoration',
        Production: 'production access',
      }[kind],
    meta(person) +
      form(
        'request:' + kind,
        (prod
          ? pairs([['Environment', person.project + ' production']]) +
            field(
              'Expiry in Sri Lanka time',
              'expiry',
              local(data.now + 14400000),
              'datetime-local',
            )
          : '') +
          field('Reason for request', 'reason', '', 'text', 'maxlength="180"') +
          note('IT must review this request before any access changes.'),
        'Send for review',
        'backProfile',
      ),
  )
}
async function act(action) {
  const [key, id, t] = action.split(':')
  switch (key) {
    case 'menu': {
      const toggle = $('#nav-toggle')
      toggle.setAttribute('aria-expanded', String($('#sections').classList.toggle('open')))
      return
    }
    case 'account':
      return panel(
        'Your account',
        pairs([
          ['Name', data.me.name],
          ['Role', data.me.role],
        ]) +
          actions(
            btn('Refresh data', 'refresh', '', 'refresh'),
            __PREVIEW__
              ? btn('Change test account', 'switch')
              : btn('Sign out', 'logout', '', 'out'),
          ),
      )
    case 'logout':
      return change({ op: 'logout' })
    case 'refresh':
      return load({ focus: true })
    case 'close':
      return close()
    case 'clear':
      f = filters()
      render()
      $('#search')?.focus()
      return
    case 'sort':
      f.sort = f.sort === 1 ? -1 : 1
      f.page = 0
      return refreshList('sort')
    case 'prev':
    case 'next':
      f.page += key === 'prev' ? -1 : 1
      refreshList(key)
      if (document.activeElement === document.body) $('#main').focus()
      return
    case 'new':
      person = null
      draft = null
      return panel('Register a new hire', editor(data, null), true)
    case 'edit':
    case 'backEdit':
      return panel(
        person ? 'Edit employee' : 'Register a new hire',
        editor(data, person, key === 'backEdit' ? draft.payload.fields : null),
        true,
      )
    case 'backProfile':
      return panel('Employee profile', profile(data, person), true)
    case 'commitEdit':
      return change(draft.payload)
    case 'request':
      return requestForm(id)
    case 'resign':
      return panel(
        'Schedule resignation',
        meta(person) +
          form(
            'resign',
            field(
              'Last working time in Sri Lanka',
              'due',
              local(data.now + 7 * 86400000),
              'datetime-local',
            ) + note('Access continues until this time unless a separate restriction applies.'),
            'Schedule exit',
            'backProfile',
          ),
      )
    case 'ask':
      return panel(
        verbs[id] + '?',
        meta(person) +
          note(descriptions[id]) +
          actions(btn('Cancel', 'backProfile'), btn(verbs[id], 'apply:' + id, 'primary')),
      )
    case 'apply':
      return change({ op: id, ...current() })
    case 'retry':
      return change(
        {
          op: 'retry',
          event: id,
          tool: t,
          expected: data.events.find((e) => e.id === id).deliveries.find((d) => d.tool === t)
            .attempts.length,
        },
        true,
      )
    case 'recover':
      return change({ op: 'tool', tool: id, online: true }, true)
    case 'copy':
      return deliveryCopy(id, t)
    case 'tool':
      return change({ op: 'tool', tool: id, online: !data.health[id].online })
    case 'settings':
      return panel('Simulator settings', settings(data), true)
    case 'dispatch':
      return change({ op: 'dispatch', paused: !data.sim.paused })
    case 'signal':
      return panel(
        'Simulate last activity',
        form(
          'signal',
          field(
            'Sri Lanka time',
            'at',
            person.lastActivity ? local(person.lastActivity) : '',
            'datetime-local',
            '',
            false,
          ) + note('Leave this blank to simulate a missing signal.'),
          'Record activity',
          'backProfile',
        ),
      )
    case 'mailbox':
      return panel(
        'Workspace mailbox',
        form(
          'mailbox',
          field('Simulated address', 'address', person.access.Workspace[0], 'email') +
            note('The HR email stays unchanged.'),
          'Update mailbox',
          'backProfile',
        ),
      )
    case 'withdraw':
      return panel(
        'Withdraw ' + id + '?',
        note('New hires and assignment changes will stop until IT replaces this rule.') +
          actions(btn('Cancel', 'close'), btn('Withdraw', 'remove:' + id, 'danger')),
      )
    case 'remove': {
      const [dept, contract] = id.split('/')
      return change({ op: 'withdraw', dept, contract })
    }
    case 'report':
      return panel(
        'Simulate a tool report',
        form(
          'report',
          select('Tool', 'tool', ['Slack', 'Workspace']) +
            field('Reference', 'ref', 'S77', 'text', 'maxlength="32" pattern="[A-Za-z0-9_\\-]+"') +
            field('Employee ID', 'id', 'E104') +
            '<div id="reportDetail">' +
            field('Extra Slack channel', 'detail', '#extra') +
            '</div>',
          'Send report',
        ),
      )
    case 'resolve':
    case 'decline':
      return change({ op: 'resolve', id, accept: key === 'resolve' })
    case 'past': {
      // A hire can arrive while an auditor is reading the preceding page.
      const revision = generation
      const latest = await readState()
      if (revision !== generation || latest.actor !== data.actor) return load()
      data = latest
      refreshList()
      return panel(
        'Past tool permissions',
        form(
          'past',
          select(
            'Employee',
            'employee',
            Object.values(data.people).map((p) => [p.id, p.id + ' / ' + p.name]),
          ) +
            field('As of (Sri Lanka time)', 'time', local(data.now), 'datetime-local', 'step="1"'),
          'Show confirmed access',
        ),
      )
    }
    case 'lab':
      return localControls()
    case 'switch':
      return accountPicker()
  }
  if (__PREVIEW__) {
    if (key === 'identity') return change({ op: 'switch', actor: id })
    if (key === 'reset')
      return panel(
        'Replace local records?',
        note('Changes made in this browser will be lost.') +
          actions(btn('Cancel', 'close'), btn('Reset records', 'confirmreset:' + id, 'danger')),
      )
    if (key === 'confirmreset')
      return change({ op: 'reset', empty: id === 'empty', online: id === 'empty' })
  }
}
function submit(el) {
  const v = Object.fromEntries(new FormData(el))
  const [op, id, tool] = el.dataset.kind.split(':')
  switch (op) {
    case 'hire':
    case 'edit':
      draft = preview(data, person, v)
      return panel('Review access', draft.panel, true)
    case 'request':
      return change({
        op,
        ...current(),
        action: id,
        reason: v.reason,
        ...(v.expiry ? { expiry: parseLocal(v.expiry), target: person.project } : {}),
      })
    case 'decide':
      return change({ op, id, approved: v.decision === 'approve', reason: v.reason })
    case 'resign':
      return change({ op, ...current(), due: parseLocal(v.due) })
    case 'copy':
      return change(
        {
          op: 'receive',
          event: id,
          tool,
          employee: v.employee,
          target: v.target
            .split(',')
            .map((g) => g.trim())
            .filter(Boolean),
        },
        true,
      )
    case 'report':
    case 'simulator':
      return change({ op, ...v })
    case 'signal':
      return change({ op, ...current(), at: v.at ? parseLocal(v.at) : null })
    case 'mailbox':
      return change({ op, ...current(), address: v.address })
    case 'limit':
      return change({ op, hours: v.hours ? Number(v.hours) : null })
    case 'note':
      return change({ op, seq: Number(id), detail: v.detail })
    case 'rule': {
      const [dept, contract] = id.split('/')
      return change({
        op: 'policy',
        dept,
        contract,
        rule: { ...v, channels: v.channels.split(',').map((x) => x.trim()) },
      })
    }
    case 'past': {
      const instant = parseLocal(v.time)
      if (instant > data.now) throw Error('Choose a time that has already passed.')
      return panel(
        'Access at the selected time',
        past(data, v.employee, Math.min(instant + (v.time.length === 16 ? 59999 : 999), data.now)),
      )
    }
    case 'advance':
      if (__PREVIEW__) return change({ op, minutes: Number(v.minutes) })
  }
}

async function change(payload, reopen = false) {
  if (busy) return
  busy = true
  const surface = dialog.open ? dialog : app
  surface.setAttribute('aria-busy', 'true')
  try {
    const message = await send(payload)
    if (payload.op === 'logout') {
      app.replaceChildren()
      dialog.close()
      return
    }
    if (payload.op === 'switch' || payload.op === 'reset') {
      go('/')
      f = filters()
    }
    if (payload.op === 'hire' || payload.op === 'edit') {
      f = filters()
      go('#/users/profile/' + encodeURIComponent(payload.fields.id))
      reopen = true
    }
    await load({ reopen, focus: !reopen })
    explain(message, !/failed|conflict|expired/i.test(message))
  } catch (e) {
    if (
      /profile has changed|rule changed|already retried|already been handled|already been decided|no longer open|been decided or has expired/i.test(
        e.message,
      )
    )
      await load()
    throw e
  } finally {
    busy = false
    surface.removeAttribute('aria-busy')
  }
}

document.addEventListener('click', (e) => {
  const item = e.target.closest('[data-a]')
  if (item && !busy) act(item.dataset.a).catch(fail)
  const row = e.target.closest('[data-row]')
  if (row && !e.target.closest('a') && !busy) row.querySelector('a').click()
  if (e.target.closest('.skip')) {
    e.preventDefault()
    $('#main')?.focus()
  }
  const a = e.target.closest('a[href^="#/"]')
  if (a && a.hash === location.hash) {
    e.preventDefault()
    load({ focus: true })
  }
})
dialog.addEventListener('cancel', (e) => {
  e.preventDefault()
  if (!busy) close()
})
document.addEventListener('submit', (e) => {
  e.preventDefault()
  if (!busy)
    Promise.resolve()
      .then(() => submit(e.target))
      .catch(fail)
})
document.addEventListener('input', (e) => {
  if (e.target.id === 'search') {
    f.search = e.target.value
    f.page = 0
    refreshList()
  }
})
document.addEventListener('change', (e) => {
  const key = e.target.dataset.filter
  if (key) {
    f[key] = e.target.value
    f.page = 0
    refreshList()
  }
  if (e.target.name === 'tool' && $('#reportDetail'))
    $('#reportDetail').innerHTML =
      e.target.value === 'Workspace'
        ? field('Proposed name', 'detail', '', 'text', 'maxlength="72"')
        : field('Extra Slack channel', 'detail', '#extra')
})
document.addEventListener('keydown', (e) => {
  if (
    e.key === '/' &&
    !dialog.open &&
    !['INPUT', 'SELECT', 'TEXTAREA'].includes(document.activeElement.tagName) &&
    $('#search')
  ) {
    e.preventDefault()
    $('#search').focus()
  }
  if (e.key === 'Escape' && $('#sections.open')) {
    $('#sections').classList.remove('open')
    $('#nav-toggle').setAttribute('aria-expanded', 'false')
    $('#nav-toggle').focus()
  }
})
window.addEventListener('hashchange', () => load({ focus: true }))
window.addEventListener('storage', () => {
  if (!busy && !dialog.open) load()
})
window.addEventListener('pageshow', (e) => {
  if (e.persisted) location.reload()
})
window.addEventListener('pagehide', () => {
  if (!__PREVIEW__) {
    app.replaceChildren()
    dialog.replaceChildren()
  }
})
// Recheck an open launchpad as well as links. Never refresh a form while
// someone is entering data, or let a polling response overwrite a new role.
async function recheck() {
  if (busy || document.hidden || !data?.actor) return
  const before = generation
  try {
    const fresh = await readState()
    if (before !== generation || busy) return
    const changed = JSON.stringify(fresh.people) !== JSON.stringify(data.people)
    if (
      fresh.actor !== data.actor ||
      fresh.closed ||
      (changed &&
        (page === 'tools' ||
          (!dialog.open && !document.activeElement?.matches('input,select')) ||
          (dialog.open && !dialog.querySelector('form') && page === 'users' && !draft)))
    ) {
      await load()
    } else if (!dialog.open && !document.activeElement?.matches('input,select,button,a')) {
      const section = {
        health: 'health',
        audit: 'log',
        approvals: 'requests',
        inbox: 'reports',
        rules: 'rules',
        activity: 'events',
      }[page]
      if (section && JSON.stringify(fresh[section]) !== JSON.stringify(data[section])) {
        data = fresh
        render()
      }
    }
  } catch (e) {
    if (!dialog.open) fail(e)
  }
}
if (!__PREVIEW__) {
  window.addEventListener('focus', recheck)
  setInterval(recheck, 15000)
}
load()
