import '@material/web/button/filled-button.js'
import '@material/web/button/outlined-button.js'
import {
  UsersRound,
  ShieldCheck,
  FileClock,
  SlidersHorizontal,
  Radio,
  ScrollText,
  PanelsTopLeft,
  Search,
  ChevronDown,
  ChevronRight,
  ChevronLeft,
  CircleHelp,
  Menu,
  Check,
  X,
  Plus,
  Ellipsis,
  ArrowUpDown,
  ArrowUp,
  ArrowDown,
  FlaskConical,
  RotateCw,
  LogOut,
  TriangleAlert,
  Clock3,
  Link2,
  PencilLine,
  RefreshCw,
  Inbox,
  ArchiveRestore,
  LockKeyhole,
  Plug,
  ExternalLink,
  UserRound,
  CircleCheck,
  Shield,
  PanelLeft,
  Filter,
  Info,
  CalendarDays,
  Workflow,
} from 'lucide'
export const glyphs = {
  sliders: SlidersHorizontal,
  users: UsersRound,
  approvals: ShieldCheck,
  activity: FileClock,
  rules: SlidersHorizontal,
  health: Radio,
  audit: ScrollText,
  tools: PanelsTopLeft,
  search: Search,
  down: ChevronDown,
  right: ChevronRight,
  left: ChevronLeft,
  help: CircleHelp,
  menu: Menu,
  check: Check,
  x: X,
  plus: Plus,
  dots: Ellipsis,
  sort: ArrowUpDown,
  asc: ArrowUp,
  desc: ArrowDown,
  lab: FlaskConical,
  retry: RotateCw,
  out: LogOut,
  warn: TriangleAlert,
  clock: Clock3,
  link: Link2,
  edit: PencilLine,
  refresh: RefreshCw,
  inbox: Inbox,
  restore: ArchiveRestore,
  lock: LockKeyhole,
  plug: Plug,
  open: ExternalLink,
  user: UserRound,
  ok: CircleCheck,
  shield: Shield,
  panel: PanelLeft,
  filter: Filter,
  info: Info,
  calendar: CalendarDays,
  flow: Workflow,
}
export function ico(k, size = 18) {
  return `<svg aria-hidden="true" class="ico" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.85" stroke-linecap="round" stroke-linejoin="round">${glyphs[
    k
  ]
    .map(([tag, attrs]) =>
      `<${tag} ${Object.entries(attrs)
        .map(([a, v]) => a + '="' + v + '"')
        .join(' ')}/ >`.replace('/ >', '/>'),
    )
    .join('')}</svg>`
}
export const h = (s) =>
  String(s ?? '').replace(
    /[&<>"']/g,
    (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c],
  )
export const date = (ms, full = true) =>
  ms
    ? new Intl.DateTimeFormat('en-GB', {
        timeZone: 'Asia/Colombo',
        day: '2-digit',
        month: 'short',
        year: 'numeric',
        ...(full ? { hour: '2-digit', minute: '2-digit', hour12: false } : {}),
      }).format(new Date(ms))
    : 'None'
export const local = (ms) => new Date(ms + 19800000).toISOString().slice(0, 16)
export function btn(text, action, css = '', icon = '') {
  if (css === 'quiet' || css === 'danger')
    return `<button type="button" class="btn ${css}" aria-label="${h(text)}" data-a="${h(action)}">${icon ? ico(icon, 16) : ''}${h(text)}</button>`
  const tag = css === 'primary' ? 'md-filled-button' : 'md-outlined-button'
  return `<${tag} type="button" data-a="${h(action)}">${icon ? ico(icon, 18).replace('<svg', '<svg slot="icon"') : ''}${h(text)}</${tag}>`
}
export const iconBtn = (title, action, icon) =>
  `<button type="button" class="iconbtn" aria-label="${h(title)}" title="${h(title)}" data-a="${h(action)}">${ico(icon, 19)}</button>`
export const options = (list, val = '') =>
  list
    .map((x) => {
      const [id, title] = Array.isArray(x) ? x : [x, x]
      return `<option value="${h(id)}" ${val === id ? 'selected' : ''}>${h(title)}</option>`
    })
    .join('')
export const select = (label, key, list, val = '', required = true) =>
  `<label>${h(label)}<span class="select"><select ${required ? 'required' : ''} name="${key}">${options(list, val)}</select>${ico('down', 16)}</span></label>`
export const field = (label, key, val = '', type = 'text', extra = '', required = true) =>
  `<label>${h(label)}<input ${required ? 'required' : ''} type="${type}" name="${key}" value="${h(val)}" ${extra}></label>`
export const note = (text, css = '') =>
  `<div class="note ${css}">${ico('info', 17)}<span>${h(text)}</span></div>`
export function avatar(name, big = false) {
  const parts = name.trim().split(/\s+/)
  return `<span aria-hidden="true" class="avatar ${big ? 'big' : ''}">${h((parts[0][0] + (parts.length > 1 ? parts.at(-1)[0] : '')).toUpperCase())}</span>`
}
export const status = (t) =>
  `<span class="status ${{ Active: 'green', Approved: 'green', Confirmed: 'green', Online: 'green', Corrected: 'green', Accepted: 'green', 'On leave': 'purple', Resigned: 'amber', Pending: 'amber', Waiting: 'amber', Open: 'amber', Failed: 'red', Offline: 'red', Suspended: 'red', Locked: 'red', Unmatched: 'red' }[t] || 'grey'}">${h(t)}</span>`
export const empty = (text) =>
  `<section class="empty">${ico('inbox', 28)}<p>${h(text)}</p></section>`
export const appIcon = (t) =>
  `<span class="appicon ${t}" title="${t}" aria-hidden="true">${
    {
      Workspace:
        '<svg viewBox="0 0 24 24" fill="none" stroke-width="4.2"><path d="M5.1 6.7A8.7 8.7 0 0 1 18 5.8" stroke="#df4034"/><path d="M5.1 17.4A8.7 8.7 0 0 1 5.1 6.6" stroke="#f4b315"/><path d="M18 18.3A8.7 8.7 0 0 1 5.1 17.2" stroke="#27a45b"/><path d="M12 12h8.6q-.1 4.5-2.9 6.4" stroke="#4184f3"/></svg>',
      Slack:
        '<svg viewBox="0 0 24 24"><rect x="1" y="7" rx="2.5" width="10" height="4.5" fill="#2eb9db"/><circle cx="8.7" cy="3.5" r="2.3" fill="#2eb9db"/><rect x="12.5" y="1" rx="2.5" width="4.5" height="10" fill="#28b68a"/><circle cx="20.5" cy="8.7" r="2.3" fill="#28b68a"/><rect x="13" y="12.5" rx="2.5" width="10" height="4.5" fill="#e3a11c"/><circle cx="15.2" cy="20.5" r="2.3" fill="#e3a11c"/><rect x="7" y="13" rx="2.5" width="4.5" height="10" fill="#da155b"/><circle cx="3.5" cy="15" r="2.3" fill="#da155b"/></svg>',
      Jira: '<svg viewBox="0 0 24 24"><path fill="#1868db" d="M9 2h13v13a5 5 0 0 1-5-5V7h-3Q9 7 9 2"/><path fill="#3381ee" d="M5 7h12v12c-3 0-5-2-5-5v-2H9Q5 12 5 7"/><path fill="#5699ff" d="M1 12h11v11q-5 0-5-6H6q-5 0-5-5"/></svg>',
      GitHub:
        '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="11" fill="#242830"/><path fill="white" d="M6 9 5 5l4 2q3-1 6 0l4-2-1 4c3 5-1 8-4 8l1 6H9l.2-3Q5 21 4 17l1-1q1 3 4 2l1-1C6 17 3 13 6 9"/></svg>',
    }[t]
  }</span>`
