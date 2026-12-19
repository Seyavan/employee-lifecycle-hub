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
  status,
  appIcon,
} from './components.js'
import {
  tools,
  departments,
  contracts,
  projects,
  managers,
  blocked,
  manager,
  summary,
  day,
  grants,
  equal,
  projectKeys,
  staffSchema,
  parse,
} from '../src/model.ts'
import { pastAccess } from '../src/history.ts'
import { actions, label, actorName, failures } from './workspace.js'

export const pairs = (entries) =>
  `<dl>${entries.map(([k, v]) => `<div><dt>${h(k)}</dt><dd>${h(v)}</dd></div>`).join('')}</dl>`
export const meta = (p) =>
  `<div class="person detail">${avatar(p.name, true)}<div><strong>${h(p.name)}</strong><small>${h(p.id)} / ${h(p.job)}</small></div>${status(p.status)}</div>`
export function form(key, fields, submit, cancel = 'close') {
  return `<form data-kind="${h(key)}">${fields}<div class="actions end">${btn('Cancel', cancel)}<md-filled-button type="submit">${h(submit)}</md-filled-button></div></form>`
}
const row = (t, content, tail = '') =>
  `<div class="toolrow">${appIcon(t)}<div><strong>${label(t)}</strong>${content}</div>${tail}</div>`
const link = (href, text) =>
  `<a class="history" href="#/${h(href)}">${h(text)} ${ico('right', 16)}</a>`
const permission = (arr) => h(arr.join(', ') || 'None')
export function profile(data, p) {
  const { actor } = data
  const buttons = []
  if (actor === 'hr' && p.status !== 'Exited') {
    if (!blocked(p))
      buttons.push(
        btn('Edit profile', 'edit', 'primary', 'edit'),
        btn('Request freeze', 'request:Freeze'),
      )
    if (p.status === 'Active')
      buttons.push(btn('Start leave', 'ask:leave'), btn('Schedule resignation', 'resign'))
    if (p.status === 'On leave') buttons.push(btn('Return from leave', 'ask:return'))
    if (p.status === 'Suspended') buttons.push(btn('Request restoration', 'request:Restore'))
    if (p.status === 'Locked' && !p.hrConfirmed) buttons.push(btn('Confirm return', 'ask:confirm'))
    buttons.push(btn('Request termination', 'request:Terminate', 'danger'))
  }
  if (actor === 'security' && !blocked(p))
    buttons.push(btn('Request freeze', 'request:Freeze', 'primary'))
  if (actor === 'it' && p.status === 'Locked')
    buttons.push(btn('Lift inactivity lock', 'ask:unlock', 'primary'))
  if (manager(actor) && p.status === 'Active')
    buttons.push(btn('Request production access', 'request:Production', 'primary'))
  const lead = meta(p) + (buttons.length ? actions(...buttons) : '')
  if (actor === 'security')
    return (
      lead +
      pairs([
        ['Department', p.dept],
        ['Project', p.project],
        ['Revision', p.rev],
      ])
    )
  const history = data.events.filter((e) => e.employee === p.id).reverse()
  const info = [
    ['Work email', p.email],
    ['Department', p.dept],
    ['Project', p.project],
    ['Contract', p.contract],
    ['Manager', managers[p.manager] + ' (' + p.manager + ')'],
    ['Start date', date(p.start, false)],
    ['Revision', p.rev],
  ]
  if (p.exitAt) info.push(['Scheduled exit', date(p.exitAt)])
  if (p.prodUntil) info.push(['Production until', date(p.prodUntil)])
  if (!manager(actor)) {
    info.push(['Last activity', p.lastActivity ? date(p.lastActivity) : 'Unknown'])
    if (p.status === 'Locked') info.push(['HR confirmed return', p.hrConfirmed ? 'Yes' : 'No'])
  }
  return (
    lead +
    pairs(info) +
    `<h3>Confirmed access</h3>${tools
      .map((t) => {
        const a = p.accounts?.[t]
        const pending = p.pending.includes(t)
        return row(
          t,
          `<small>${permission(p.access[t])}</small>
      ${a ? `<small>${h(a.id)} / ${a.active ? 'Enabled' : 'Disabled'}${a.team ? ' / ' + h(a.team) : ''}</small>` : ''}
      ${pending ? `<small>Requested access: ${permission(p.desired[t])}</small>` : ''}`,
          pending ? status('Pending') : '',
        )
      })
      .join('')}` +
    (history.length
      ? '<h3>Employee history</h3>' +
        history
          .map((e) => link('activity/event/' + e.id, e.name + ' / ' + date(e.at) + ' / ' + e.id))
          .join('')
      : '') +
    (actor === 'it' && p.status !== 'Exited'
      ? actions(
          btn('Simulate activity', 'signal'),
          p.accounts.Workspace?.active ? btn('Simulate mailbox change', 'mailbox') : '',
        )
      : '')
  )
}

export function editor(data, person, draft) {
  const p = draft || person || {}
  const choose = (caption, id, items) => select(caption, id, [['', 'Choose…'], ...items], p[id])
  return form(
    person ? 'edit' : 'hire',
    `<p>${person ? 'Check the proposed permissions before saving.' : 'Use fictional staff details. Complete all nine fields.'}</p>
    <div class="fields">${field('Employee ID', 'id', p.id, 'text', person ? 'readonly' : 'pattern="[Ee][0-9]{3,7}" placeholder="E106" maxlength="8"')}
    ${field('Full name', 'name', p.name, 'text', 'minlength="2" maxlength="72"')}
    <div class="span">${field('Work email', 'email', p.email, 'email', 'maxlength="150" placeholder="name@example.test"')}</div>
    ${choose('Department', 'dept', departments)}${choose('Contract type', 'contract', contracts)}
    ${field('Job role', 'job', p.job, 'text', 'placeholder="Developer" minlength="2" maxlength="46"')}
    ${choose('Project', 'project', projects)}
    ${choose(
      'Manager',
      'manager',
      Object.entries(managers).map(([k, v]) => [k, v + ' (' + k + ')']),
    )}
    ${field('Start date', 'start', p.start || day(data.now), 'date', person ? 'readonly' : 'min="' + day(data.now) + '" max="' + day(data.now) + '"')}
    </div>`,
    'Preview access',
    person ? 'backProfile' : 'close',
  )
}

export function preview(data, prev, raw) {
  const fields = parse(staffSchema, raw)
  if (!prev && data.people[fields.id])
    throw Error('Employee ID ' + fields.id + ' is already in use.')
  if (Object.values(data.people).some((p) => p.id !== fields.id && p.email === fields.email))
    throw Error('This work email belongs to another employee.')
  const candidate = { status: 'Active', ...prev, ...fields }
  const same = prev && ['contract', 'dept', 'job', 'project'].every((k) => prev[k] === fields[k])
  let next
  if (same) {
    next = structuredClone(prev.desired)
    next.Workspace[0] = fields.email
  } else {
    if (!data.rules[fields.dept + '/' + fields.contract])
      throw Error(
        'Missing access rule for ' + fields.dept + ' / ' + fields.contract + '. Contact IT.',
      )
    delete candidate.prodUntil
    next = grants(data, candidate)
  }
  const names = {
    id: 'Employee ID',
    name: 'Full name',
    email: 'Work email',
    dept: 'Department',
    contract: 'Contract',
    job: 'Job role',
    project: 'Project',
    manager: 'Manager',
    start: 'Start date',
  }
  const changed = Object.keys(fields).filter((k) => fields[k] !== prev?.[k])
  if (!changed.length) throw Error('Nothing has changed. Choose Cancel to keep this profile.')
  const panel =
    `<p><strong>${h(fields.name)} (${fields.id})</strong></p>` +
    pairs(changed.map((k) => [names[k], (prev ? prev[k] + ' → ' : '') + fields[k]])) +
    tools
      .map((t) =>
        row(
          t,
          (prev ? '<small>Before: ' + permission(prev.desired[t]) + '</small>' : '') +
            '<small>After: ' +
            permission(next[t]) +
            '</small>',
          prev && equal(prev.desired[t], next[t]) ? status('No change') : '',
        ),
      )
      .join('') +
    (prev?.prodUntil && !same
      ? note('This assignment ends the current production exception.', 'danger')
      : '') +
    actions(
      btn('Back', 'backEdit'),
      btn('Cancel', 'close'),
      btn(prev ? 'Save changes' : 'Confirm hire', 'commitEdit', 'primary'),
    )
  return {
    panel,
    payload: {
      op: prev ? 'edit' : 'hire',
      fields,
      expectedAccess: next,
      ...(prev ? { id: prev.id, rev: prev.rev } : {}),
    },
  }
}

export function eventView(data, e) {
  const r = summary(e),
    review = data.requests.find((v) => v.id === e.request)
  const replaced = e.deliveries.some((d) => d.status === 'Superseded')
  return (
    `<p class="lead">${h(data.people[e.employee].name)} (${e.employee})</p>
    <p class="total">${r.total ? `<b>${r.done} of ${r.total}</b> tools confirmed` : replaced ? 'Superseded by a later change' : 'No tool changes required'}</p>
    ${replaced && r.total ? note('Replaced deliveries are excluded from this total.') : ''}
    ${e.deliveries
      .map(
        (d) => `<section class="delivery">
      ${row(d.tool, `<small>${permission(d.before)} → ${permission(d.target)}</small>`, status(d.status))}
      ${d.reason ? `<p class="${d.status === 'Failed' ? 'warning' : ''}">${h(d.reason)}</p>` : ''}
      ${d.attempts
        .map(
          (a, i) => `<details><summary>Attempt ${i + 1} / ${date(a.at)} / ${a.outcome}</summary>
        <p>${h(actorName(data, a.actor))}. ${h(a.reason)}</p>
        ${(a.changes || []).map((c) => '<p>' + h(c) + '</p>').join('')}
        <p>Remaining access: ${permission(a.remaining || [])}</p></details>`,
        )
        .join('')}
      ${
        data.actor === 'it' && d.status !== 'No change'
          ? actions(
              d.status === 'Failed' && !data.health[d.tool].online
                ? btn('Restore ' + d.tool, 'recover:' + d.tool + ':' + e.id)
                : '',
              d.status === 'Failed'
                ? btn('Retry ' + d.tool, 'retry:' + e.id + ':' + d.tool, 'primary', 'retry')
                : '',
              btn(
                d.status === 'Waiting' ? 'Deliver copy' : 'Replay copy',
                'copy:' + e.id + ':' + d.tool,
                'quiet',
              ),
            )
          : ''
      }
    </section>`,
      )
      .join('')}
    ${pairs([
      ['Source', e.source],
      ['Changed by', actorName(data, e.actor)],
      ['Revision', e.rev],
      ['Event format', 'v' + e.version],
      ['Effective', date(e.due)],
      ['Recorded', date(e.at)],
      ['Change', e.details],
      ...(e.request
        ? [
            ['Request', e.request],
            ['Decision reason', review?.decision || e.details],
          ]
        : []),
    ])}` +
    (review && data.actor !== 'audit'
      ? link('approvals/review/' + review.id, 'View decision ' + review.id)
      : '')
  )
}
export function reviewView(data, r) {
  const e = data.events.find((e) => e.request === r.id)
  return (
    pairs([
      ['Employee', data.people[r.employee].name + ' (' + r.employee + ')'],
      ['Action', r.action],
      ['Target', r.target],
      ['Requested by', actorName(data, r.by)],
      ['Revision', r.rev],
      ['Submitted', date(r.at)],
      ['Reason', r.reason],
      ['Status', r.status],
      ...(r.expiry ? [['Expires', date(r.expiry)]] : []),
      ...(r.reviewer
        ? [
            ['Decision by', actorName(data, r.reviewer)],
            ['Decision time', date(r.decided)],
            ['Decision reason', r.decision],
          ]
        : []),
    ]) +
    (data.actor === 'it' && r.status === 'Pending'
      ? form(
          'decide:' + r.id,
          select('Decision', 'decision', [
            ['', 'Choose a decision'],
            ['approve', 'Approve'],
            ['reject', 'Reject'],
          ]) + field('Decision reason', 'reason', '', 'text', 'maxlength="180"'),
          'Record decision',
        )
      : '') +
    (e ? link('activity/event/' + e.id, 'View result ' + e.id) : '')
  )
}
export function ruleView(data, key) {
  const r = data.rules[key]
  return (
    form(
      'rule:' + key,
      field('Workspace group', 'group', r?.group, 'text', 'maxlength="40"') +
        field(
          'Base Slack channels, separated by commas',
          'channels',
          r?.channels.join(', '),
          'text',
          'placeholder="#all, #engineering"',
        ) +
        select('Jira role', 'jira', ['Member', 'Viewer', 'Reviewer'], r?.jira || 'Viewer') +
        select('GitHub limit', 'git', ['Read', 'Write', 'None'], r?.git || 'None') +
        select('Reviewer limit', 'reviewer', ['Read', 'None'], r?.reviewer || 'Read') +
        note(
          'The project determines its own Slack channel. Reviewers receive the lower repository limit. Production is excluded.',
        ),
      'Save rule',
    ) + (r ? actions(btn('Withdraw rule', 'withdraw:' + key, 'danger')) : '')
  )
}
export function service(data, t) {
  const x = data.health[t]
  return (
    pairs([
      ['Availability', x.online ? 'Online' : 'Offline'],
      ['Checked', date(x.checked)],
      ...(x.since ? [['Offline since', date(x.since)]] : []),
      ...(x.recovered ? [['Recovered', date(x.recovered)]] : []),
    ]) +
    (data.actor === 'it'
      ? actions(btn(x.online ? 'Take offline' : 'Restore service', 'tool:' + t, 'primary'))
      : '') +
    failures(data, t)
      .map((e) => link('activity/event/' + e.id, e.employee + ' / ' + e.id + ' / Failed'))
      .join('')
  )
}
export function settings(data) {
  const sim = data.sim
  return (
    note('Pausing holds ordinary deliveries for manual testing. Restrictions still run.') +
    actions(btn(sim.paused ? 'Resume deliveries' : 'Pause deliveries', 'dispatch')) +
    '<h3>Simulated failures</h3>' +
    form(
      'simulator',
      field(
        'Missing Slack channel',
        'missingChannel',
        sim.missingChannel,
        'text',
        'placeholder="#nova"',
        false,
      ) +
        select(
          'Missing Jira project',
          'missingBoard',
          [['', 'None'], ...Object.values(projectKeys)],
          sim.missingBoard,
          false,
        ) +
        select(
          'Block removal from',
          'protectedRepo',
          [['', 'None'], ...projects.map((p) => 'surge/' + p.toLowerCase())],
          sim.protectedRepo,
          false,
        ),
      'Save conditions',
    ) +
    '<h3>Notice period</h3>' +
    form(
      'limit',
      field(
        'Hours without activity',
        'hours',
        data.threshold ?? '',
        'number',
        'min="1" max="720" placeholder="No limit set"',
        false,
      ) +
        note(
          'If the limit is blank, HR and IT must review missing data. The scheduled exit still runs.',
        ),
      'Save limit',
    )
  )
}
export function inspect(data, r) {
  const p = data.people[r.employee]
  return (
    pairs([
      ['Reference', r.id],
      ['Employee', r.employee],
      [
        'Current record',
        p ? (r.tool === 'Slack' ? p.desired.Slack.join(', ') : p.name) : 'No match',
      ],
      ['Reported', r.reported?.join(', ') || r.detail],
      ['Status', r.status],
      ['Received', date(r.at)],
    ]) +
    (r.status !== 'Open'
      ? ''
      : r.tool === 'Workspace' && data.actor === 'hr'
        ? actions(
            btn('Decline', 'decline:' + r.id),
            btn('Accept correction', 'resolve:' + r.id, 'primary'),
          )
        : r.tool === 'Slack'
          ? actions(btn('Reapply Slack rule', 'resolve:' + r.id, 'primary'))
          : note('HR reviews this suggestion.')) +
    (r.event ? link('activity/event/' + r.event, 'Review delivery ' + r.event) : '')
  )
}
export function auditEntry(data, l) {
  const e = data.events.find((e) => e.id === l.ref || e.request === l.ref)
  return (
    pairs([
      ['Action', l.action],
      ['Employee', l.employee || 'System'],
      ['Time', date(l.at)],
      ['Actor', actorName(data, l.actor)],
      ['Reference', l.ref],
      ['Details', l.details],
      ['Entry hash', l.hash],
    ]) +
    (e ? link('activity/event/' + e.id, 'View event ' + e.id) : '') +
    (l.ref.startsWith('Entry ') ? link('audit/log/' + l.ref.slice(6), 'View original entry') : '') +
    data.log
      .filter((a) => a.ref === 'Entry ' + l.seq)
      .map((a) => link('audit/log/' + a.seq, 'Correction ' + a.seq))
      .join('') +
    (data.actor === 'it'
      ? form(
          'note:' + l.seq,
          field('Linked correction', 'detail', '', 'text', 'maxlength="180"'),
          'Append correction',
        )
      : '')
  )
}
export function past(data, id, at) {
  if (!data.people[id] || !Number.isFinite(at) || at > data.now + 60000)
    throw Error('Select an employee and a time in the past.')
  return (
    `<p>${h(data.people[id].name)} (${id}) / ${date(at)}</p>` +
    tools
      .map((t) => {
        const r = pastAccess(data.events, data.reports, id, t, at)
        return row(
          t,
          `<small>${r.access ? permission(r.access) : 'No confirmation'}</small><small>${r.time >= 0 ? date(r.time) : ''} ${h(r.reference)}</small>`,
          r.pending ? status('Pending') : '',
        )
      })
      .join('') +
    actions(btn('Change time', 'past'))
  )
}
