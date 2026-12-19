import {
  h,
  ico,
  date,
  btn,
  iconBtn,
  options,
  avatar,
  status,
  empty,
  appIcon,
  note,
  local,
} from './components.js'
import { relevantTools } from '../src/history.ts'
import { grantRef, tools, departments, contracts, summary, manager, day } from '../src/model.ts'

export const label = (t) => (t === 'Workspace' ? 'Google Workspace' : t)
export const personLabel = (p) =>
  `<span class="person">${avatar(p.name)}<span><strong>${h(p.name)}</strong><small>${h(p.id)}</small></span></span>`
export const actions = (...buttons) => `<div class="actions">${buttons.join('')}</div>`
export const actorName = (data, k) => data.staff[k]?.name || (k === data.actor ? data.me.name : k)
export const failures = (data, tool) =>
  data.events
    .filter((e) => e.deliveries.some((d) => d.status === 'Failed' && (!tool || d.tool === tool)))
    .reverse()
const titles = {
  users: 'Employee directory',
  tools: 'My tools',
  approvals: 'Approvals',
  activity: 'Activity',
  health: 'Tool health',
  rules: 'Access rules',
  audit: 'Audit log',
  inbox: 'Incoming changes',
}
export const title = (actor, page) =>
  manager(actor) && page === 'users' ? 'My team' : titles[page]
export function pages(actor) {
  if (actor.startsWith('E')) return ['tools']
  if (manager(actor)) return ['users', 'approvals']
  return {
    it: ['users', 'approvals', 'activity', 'inbox', 'health', 'rules', 'audit'],
    hr: ['users', 'approvals', 'activity', 'inbox', 'health', 'audit'],
    audit: ['audit', 'activity'],
    security: ['users', 'approvals'],
  }[actor]
}
const count = (n) => (n ? `<span class="count">${n}</span>` : '')
const searchBox = (value, caption) =>
  `<label class="search">${ico('search')}<input aria-label="${caption}" type="search" id="search" placeholder="${caption}" value="${h(value)}"><kbd>/</kbd></label>`
const choice = (key, caption, items, v) =>
  `<span class="select"><select aria-label="${caption}" data-filter="${key}">${options([['', caption], ...items], v)}</select>${ico('down', 16)}</span>`

export function shell(data, page) {
  const { me, actor } = data
  const routes = pages(actor)
  const current = title(actor, page)
  const counts = {
    approvals: data.requests.filter((r) => r.status === 'Pending').length,
    health: Object.values(data.health).filter((x) => !x.online).length,
    inbox: data.reports.filter((r) => r.status === 'Open').length,
  }
  const nav = routes
    .map(
      (k) =>
        `<a href="#/${k}" ${page === k ? 'aria-current="page"' : ''}>${k === 'users' && !manager(actor) ? 'Directory' : title(actor, k)}${count(counts[k])}</a>`,
    )
    .join('')
  const cta =
    page === 'users' && actor === 'hr'
      ? btn('New hire', 'new', 'primary', 'plus')
      : page === 'inbox' && actor === 'it'
        ? btn('Simulate report', 'report', 'primary', 'plus')
        : page === 'audit'
          ? btn('Check past access', 'past', 'primary', 'clock')
          : page === 'health' && actor === 'it'
            ? btn('Simulator settings', 'settings', 'primary', 'sliders')
            : ''
  return `<header><div class="wrap top">
    <a class="brand" href="#/${routes[0]}"><img src="/surge.svg" alt="Surge" width="90" height="28"><span>Lifecycle Hub</span></a>
    <div class="account">
      ${__PREVIEW__ ? btn('Local test', 'lab', 'quiet', 'lab') : ''}
      ${iconBtn('Refresh data', 'refresh', 'refresh')}
      <button class="identity" data-a="account" title="Account settings">${avatar(me.name)}<span class="account-name"><strong>${h(me.name)}</strong><small>${h(me.role)}</small></span><span class="sr">Account settings</span>${ico('down', 15)}</button>
      ${routes.length > 1 ? '<button id="nav-toggle" class="iconbtn" aria-controls="sections" aria-label="Menu" aria-expanded="false" data-a="menu">' + ico('menu', 22) + '</button>' : ''}
    </div></div>
    ${routes.length > 1 ? `<nav class="wrap" id="sections" aria-label="Main">${nav}</nav>` : ''}
  </header>
  <main id="main" class="wrap" tabindex="-1">
    <div class="heading"><h1>${current}</h1>${cta}</div>
    <div id="view"></div>
  </main>
  <footer class="wrap base"><a href="/help.html">Access and privacy</a><span>Simulated tools · Sri Lanka time</span></footer>`
}

export function controls(data, page, f) {
  if (page === 'users') {
    const bad = failures(data)[0]
    const notices = (data.review || []).map((m) => note(m, 'danger')).join('')
    const issue = bad
      ? `<section class="issue" aria-label="Failed delivery">${ico('warn', 20)}
      <div><strong>${h(
        bad.deliveries
          .filter((d) => d.status === 'Failed')
          .map((d) => d.tool)
          .join(', '),
      )} ${bad.name === 'Exited' ? 'removal' : 'update'} pending</strong>
      <span>${h(data.people[bad.employee].name)} has ${summary(bad).done} of ${summary(bad).total} tool confirmations.</span></div>
      <a href="#/activity/event/${bad.id}">View event ${ico('right', 15)}</a></section>`
      : ''
    const statuses = ['Active', 'On leave', 'Resigned', 'Suspended', 'Locked', 'Exited']
    return (
      issue +
      notices +
      `<div class="toolbar">${searchBox(f.search, data.actor === 'security' ? 'Search name or ID' : 'Search name, email or ID')}
      <div class="filters">${choice('department', 'All departments', departments, f.department)}${choice('status', 'All statuses', statuses, f.status)}</div>
    </div>`
    )
  }
  if (page === 'activity' || page === 'audit') {
    const audit = page === 'audit'
    return (
      `<div class="toolbar">${searchBox(f.search, audit ? 'Employee, action or reference' : 'Employee or event ID')}
      <div class="filters">${choice('tool', 'All tools', tools, f.tool)}
      ${
        audit
          ? `<input type="date" aria-label="Audit date" data-filter="date" value="${h(f.date)}">`
          : choice(
              'status',
              'All results',
              ['Failed', 'Waiting', 'Confirmed', 'No change', 'Superseded'],
              f.status,
            )
      }</div></div>` +
      (audit
        ? `<p class="integrity">${ico(data.badEntry === -1 ? 'shield' : 'warn', 16)}${data.badEntry === -1 ? 'History verified through entry ' + data.log.length : 'Integrity check failed at entry ' + (data.badEntry + 1)}</p>`
        : '')
    )
  }
  if (page === 'health') {
    return (
      (data.sim?.paused
        ? note('Ordinary deliveries are paused. Restrictions still run.', 'danger')
        : '') +
      (data.sim?.conflicts.map((t) => note('Delivery conflict at ' + t, 'danger')).join('') || '') +
      '<p class="intro">These checks use simulated services. After a service recovers, IT can retry its failed updates.</p>'
    )
  }
  if (page === 'rules')
    return '<p class="intro">Rules apply to new hires and assignment changes. Production access always needs a separate decision.</p>'
  if (page === 'tools')
    return `<p class="intro">${h(data.me.name)} (${data.actor}) · ${h(data.people[data.actor].project)}. Only confirmed permissions can open a simulated tool.</p>`
  if (page === 'approvals')
    return `<p class="intro">${data.requests.filter((r) => r.status === 'Pending').length} pending. A change to the employee record invalidates an earlier request.</p>`
  return '<p class="intro">Compare incoming reports with the HR record. Only HR can accept a name change.</p>'
}

const perPage = 8
export function results(data, page, f) {
  const text = f.search.toLocaleLowerCase().trim().split(/\s+/)
  const match = (...values) =>
    text.every((word) => values.join(' ').toLocaleLowerCase().includes(word))
  const paginate = (items, render, unit) => {
    if (!items.length)
      return (
        empty(
          f.search || f.status || f.department || f.tool || f.date
            ? 'No matching records.'
            : manager(data.actor) && page === 'users'
              ? 'You have no direct reports.'
              : 'No ' + unit + ' to show.',
        ) +
        (f.search || f.status || f.department || f.tool || f.date
          ? actions(btn('Clear filters', 'clear'))
          : '')
      )
    const max = Math.ceil(items.length / perPage)
    f.page = Math.min(f.page, max - 1)
    const start = f.page * perPage
    const subset = items.slice(start, start + perPage)
    return (
      render(subset) +
      `<div class="pager"><span role="status">${start + 1}–${start + subset.length} of ${items.length} ${unit}</span>
      ${
        max > 1
          ? `<div><button class="iconbtn" data-a="prev" aria-label="Previous page" ${f.page ? '' : 'disabled'}>${ico('left', 17)}</button>
      <span>${f.page + 1} / ${max}</span><button class="iconbtn" data-a="next" aria-label="Next page" ${f.page + 1 === max ? 'disabled' : ''}>${ico('right', 17)}</button></div>`
          : ''
      }</div>`
    )
  }
  if (page === 'users') {
    let people = Object.values(data.people).filter(
      (p) =>
        (!f.department || p.dept === f.department) &&
        (!f.status || p.status === f.status) &&
        match(p.name, p.id, p.email),
    )
    if (f.sort) people.sort((a, b) => f.sort * a.name.localeCompare(b.name))
    const security = data.actor === 'security'
    return paginate(
      people,
      (rows) => `<table class="directory"><caption class="sr">${title(data.actor, page)}</caption>
      <thead><tr><th scope="col" aria-sort="${f.sort === 1 ? 'ascending' : f.sort === -1 ? 'descending' : 'none'}">
      <button data-a="sort">Employee ${ico(f.sort === 1 ? 'asc' : f.sort === -1 ? 'desc' : 'sort', 15)}</button></th>
      <th scope="col">Department</th><th scope="col">Project</th>${security ? '' : '<th scope="col">Contract</th>'}<th scope="col">Status</th>
      ${security ? '' : '<th scope="col">Tool access</th>'}<th scope="col"><span class="sr">Open</span></th></tr></thead>
      <tbody>${rows
        .map(
          (p) => `<tr data-row="${p.id}">
        <th scope="row"><a href="#/users/profile/${p.id}">${personLabel(p)}</a></th>
        <td>${h(p.dept)}<small>${h(p.job)}</small></td><td>${h(p.project)}</td>
        ${security ? '' : `<td>${h(p.contract)}</td>`}<td class="state">${status(p.status)}</td>
        ${
          security
            ? ''
            : `<td class="tools"><div class="logos">${tools
                .map((t) => {
                  const pending = p.pending.includes(t)
                  const info =
                    label(t) +
                    (pending ? ' pending' : p.access[t].length ? ' confirmed' : ' unassigned')
                  return `<span role="img" aria-label="${info}" title="${info}" class="${pending ? 'wait' : p.access[t].length ? '' : 'none'}">${appIcon(t)}</span>`
                })
                .join(
                  '',
                )}</div>${p.pending.length ? '<small class="warning">' + h(p.pending.join(', ')) + ' pending</small>' : ''}</td>`
        }
        <td class="chevron">${ico('right', 16)}</td></tr>`,
        )
        .join('')}</tbody></table>`,
      'employees',
    )
  }
  const list = (rows) =>
    `<ul class="records">${rows
      .map(
        ([link, graphic, heading, copy, details, end]) => `<li>
      <a href="#/${page}/${link}" class="entry"><span class="graphic">${graphic}</span><span><strong>${h(heading)}</strong><small>${h(copy)}</small></span>
      <span class="details">${h(details)}</span><span class="outcome">${end}</span>${ico('right', 16)}</a></li>`,
      )
      .join('')}</ul>`
  if (page === 'activity') {
    const items = data.events
      .slice()
      .reverse()
      .filter(
        (e) =>
          match(e.employee, e.id, e.name, data.people[e.employee]?.name, e.details, e.request) &&
          e.deliveries.some(
            (d) => (!f.tool || f.tool === d.tool) && (!f.status || d.status === f.status),
          ),
      )
    return paginate(
      items,
      (rows) =>
        list(
          rows.map((e) => {
            const r = summary(e)
            const state = r.failed
              ? 'Failed'
              : r.waiting
                ? 'Waiting'
                : e.deliveries.some((d) => d.status === 'Superseded')
                  ? 'Superseded'
                  : r.total
                    ? 'Confirmed'
                    : 'No change'
            return [
              'event/' + e.id,
              ico('activity', 22),
              e.name,
              data.people[e.employee].name + ' (' + e.employee + ')',
              e.id + ' / ' + date(e.at),
              status(state) + (r.total ? `<small>${r.done} of ${r.total} tools</small>` : ''),
            ]
          }),
        ),
      'events',
    )
  }
  if (page === 'approvals')
    return paginate(
      data.requests
        .slice()
        .reverse()
        .sort((a, b) => Number(b.status === 'Pending') - Number(a.status === 'Pending')),
      (rows) =>
        list(
          rows.map((r) => [
            'review/' + r.id,
            avatar(data.people[r.employee].name),
            r.action + ' / ' + data.people[r.employee].name,
            r.reason,
            r.id + ' / ' + date(r.at),
            status(r.status),
          ]),
        ),
      'requests',
    )
  if (page === 'inbox')
    return paginate(
      data.reports.slice().reverse(),
      (rows) =>
        list(
          rows.map((r) => [
            'inspect/' + encodeURIComponent(r.id),
            appIcon(r.tool),
            r.id,
            r.employee + ' / ' + r.detail,
            date(r.at),
            status(r.status),
          ]),
        ),
      'reports',
    )
  if (page === 'health')
    return list(
      tools.map((t) => [
        'service/' + t,
        appIcon(t),
        label(t),
        'Checked ' + date(data.health[t].checked),
        failures(data, t).length + ' failed deliveries',
        status(data.health[t].online ? 'Online' : 'Offline'),
      ]),
    )
  if (page === 'rules')
    return list(
      departments.flatMap((d) =>
        contracts.map((c) => {
          const key = d + '/' + c,
            r = data.rules[key]
          return [
            'rule/' + encodeURIComponent(key),
            ico('shield'),
            d + ' / ' + c,
            r?.channels.join(', ') || 'No rule',
            r ? 'Jira ' + r.jira + ' / GitHub ' + r.git : 'Assignment blocked',
            r ? ico('edit') : status('Missing'),
          ]
        }),
      ),
    )
  if (page === 'audit') {
    const events = new Map(data.events.map((e) => [e.id, e]))
    const requests = new Map(data.events.filter((e) => e.request).map((e) => [e.request, e]))
    return paginate(
      data.log
        .filter((l) => {
          const event = events.get(l.ref) || requests.get(l.ref)
          const related = !!f.tool && relevantTools(l, data.events).includes(f.tool)
          return (
            (!f.date || day(l.at) === f.date) &&
            (!f.tool || related || l.ref === f.tool || l.ref.startsWith(f.tool + '/')) &&
            match(
              l.seq,
              l.employee,
              data.people[l.employee]?.name,
              l.ref,
              l.actor,
              actorName(data, l.actor),
              l.action,
              l.details,
              date(l.at),
              event?.id,
            )
          )
        })
        .reverse(),
      (rows) =>
        list(
          rows.map((l) => [
            'log/' + l.seq,
            ico('audit'),
            l.action,
            (l.employee || 'System') + ' / ' + actorName(data, l.actor),
            date(l.at),
            h(l.ref),
          ]),
        ),
      'entries',
    )
  }
  const p = data.people[data.actor]
  return `<div class="launch">${tools
    .map(
      (t) => `<section>
      <h2>${appIcon(t)}${label(t)}</h2>${
        p.pending.includes(t)
          ? status('Pending')
          : !p.access[t].length
            ? status('No access')
            : p.access[t]
                .map(
                  (v) =>
                    `<a href="#/tools/open/${p.id}/${t}/${grantRef(p.id, t, v)}">${h(v)} ${ico('open', 16)}</a>${v.endsWith(' production') ? '<small>Expires ' + date(p.prodUntil) + '</small>' : ''}`,
                )
                .join('')
      }</section>`,
    )
    .join('')}</div>`
}
