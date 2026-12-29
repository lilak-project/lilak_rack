/**
 * Portal plumbing for a rack-list service: who you are, and the one document.
 *
 * Every one of these services is a single version-guarded JSON document behind
 * the portal's proxy, so the fetching, the token reading and the per-project
 * localStorage keys are the same code with a different service name.
 */
const BASE = (typeof window !== 'undefined' && window.__PORTAL_BASE__) || ''
const PARTS = BASE.split('/').filter(Boolean)

export const PORTAL_BASE = BASE
/** The project the portal opened: the last part of /pp/<svc>/<proj>/. */
export const PORTAL_PROJECT = PARTS.length ? PARTS[PARTS.length - 1] : ''

/** What the portal injected about this service: the colour on its card, its
 *  label, the project it was opened for. Empty when the app is opened outside
 *  the portal — the nameplate then keeps the plain RACK grey. */
export const PORTAL_SERVICE = (typeof window !== 'undefined' && window.__PORTAL_SERVICE__) || {}

/** The one project of each service the others see (the manager's choice, in the
 *  portal's project list): where a tag is read and a link points. A project that
 *  is not its service's still reads the others' — they do not read it. */
const LINKS = PORTAL_SERVICE.links || {}
export const linkProject = (svc) => LINKS[svc] || ''
/** This project's share set, { svc: proj } (the portal's rack services page):
 *  whose tags it reads. Absent from an older portal — tags.js then falls back
 *  to the manifests' tag groups. */
export const SHARE = PORTAL_SERVICE.share || null
export const PROJECT_LINKED = !LINKS[PORTAL_SERVICE.name] || LINKS[PORTAL_SERVICE.name] === PORTAL_PROJECT

/** Readable text on a given plate. Luminance, not a guess: a service may be
 *  painted anything from #f3e5bb to #3d5a80. */
export function onColor(hex) {
  const h = String(hex || '').replace('#', '')
  if (h.length !== 6) return ''
  const [r, g, b] = [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16) / 255)
  const lin = (c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4)
  const L = 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b)
  return L > 0.5 ? '#0f172a' : '#ffffff'
}

/** The variables a rack-list app puts on its root so the nameplate wears
 *  the service's own colour. Spread into a style prop. A pale colour (dark words on it)
 *  draws no edge of its own: `--rk-brand-l` is the line it takes instead (rack.css). */
export const brandStyle = (color = PORTAL_SERVICE.color) => (color
  ? { '--rk-brand': color, '--rk-brand-t': onColor(color),
      ...(onColor(color) === '#0f172a' ? { '--rk-brand-l': 'color-mix(in srgb, #000 52%, transparent)' } : {}) } : {})

export const load = (k, fallback) => {
  try { const v = localStorage.getItem(k); return v ? JSON.parse(v) : fallback } catch { return fallback }
}
// The browser's storage for this origin is shared by every service on it (about 5 MB):
// one that fills it stops every other from remembering its tabs. Said once a page.
let full = false
export const storageFull = () => full
export const save = (k, v) => {
  try { localStorage.setItem(k, JSON.stringify(v)) } catch (e) {
    if (full || e?.name !== 'QuotaExceededError') return   // private mode: nothing to say
    full = true
    window.dispatchEvent(new Event('rack:storage-full'))
  }
}
/** Per-service, per-project key: two services in one browser never collide. */
export const projectKey = (svc, what) => `${svc}.${what}.${PORTAL_PROJECT}`

export function portalToken() {
  try { return localStorage.getItem('lilak_portal_token') || localStorage.getItem('elog_token') || '' }
  catch { return '' }
}
export const authHeaders = () => (portalToken() ? { Authorization: `Bearer ${portalToken()}` } : {})

/** The portal's own token says who this is; deleting is a manager's job. */
export function portalUser() {
  try {
    const t = portalToken()
    if (!t) return null
    const p = JSON.parse(atob(t.split('.')[1].replace(/-/g, '+').replace(/_/g, '/')))
    // `names`: every name the account goes by — a service stores who did a
    // thing by email where it has one, by account name where it has not.
    return { email: p.email || p.username || '', role: String(p.role || p.prole || ''),
      names: [p.email, p.username].filter(Boolean) }
  } catch { return null }
}
export const isManager = () => ['manager', 'admin'].includes((portalUser()?.role || '').toLowerCase())

export const newId = () => (crypto.randomUUID ? crypto.randomUUID()
  : `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`)

export async function fetchDoc() {
  const r = await fetch(`${BASE}/api/data`, { headers: authHeaders() })
  if (!r.ok) throw new Error(`GET /api/data → ${r.status}`)
  return r.json()
}
/** Another service's whole document, kept in this tab (sessionStorage) and
 *  asked again only when its version moved. reference_manager's 0.85 MB was
 *  downloaded on every opening of every page that links to a paper; now the
 *  question is a few bytes (`/api/data/version`) and the answer is the copy
 *  from last time. `{ denied: true }` when the caller may not read it, null
 *  when it cannot be reached. A tab's storage holds a few MB: a document that
 *  does not fit is simply fetched each time, as before. */
export async function remoteDocOf(svc, proj) {
  const url = `/pp/${svc}/${proj}/api/data`
  const key = `rk:doc:${svc}/${proj}`
  const store = typeof sessionStorage === 'undefined' ? null : sessionStorage
  let kept = null
  try { kept = JSON.parse(store?.getItem(key) || 'null') } catch { kept = null }
  if (kept?.doc && kept.version != null) {
    const v = await fetch(`${url}/version`, { headers: authHeaders() })
      .then((r) => (r.ok ? r.json() : null)).catch(() => null)
    if (v && String(v.version) === String(kept.version)) return kept.doc
  }
  const r = await fetch(url, { headers: authHeaders() }).catch(() => null)
  if (!r?.ok) return r?.status === 403 ? { denied: true } : null
  const doc = await r.json()
  try { store?.setItem(key, JSON.stringify({ version: doc.version, doc })) } catch { /* too big for the tab: fetched each time */ }
  return doc
}

/** A save asked for while the page goes away (#36: the portal drops a service's frame
 *  when another is opened — pagehide, and no React cleanup): its request has to outlive
 *  the page. `whileLeaving(fn)` marks the saves `fn` starts. A browser keeps a request
 *  alive only up to 64 KB; a bigger one goes as usual, and the editor's draft in the
 *  browser (editor.jsx) is what still holds the text if it dies with the page. */
let leaving = false
export function whileLeaving(fn) { leaving = true; try { return fn() } finally { leaving = false } }
export const isLeaving = () => leaving

/** Whole-document save, version-guarded: 409 means someone else got there first. */
export async function putDoc(baseVersion, body) {
  const text = JSON.stringify({ baseVersion, ...body })
  const r = await fetch(`${BASE}/api/data`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json', ...authHeaders() },
    body: text,
    ...(leaving && text.length < 60000 ? { keepalive: true } : {}),
  })
  // A conflict hands back the document that won, so the caller can take it
  // and let the edit be saved again rather than die with it.
  if (r.status === 409) return { conflict: true, doc: (await r.json()).current }
  if (!r.ok) throw new Error(`PUT /api/data → ${r.status}`)
  return { doc: await r.json() }
}

/** Another service's colour, from the portal's list of services ('' when it
 *  is not known) — a tab of that service's page wears it. */
let SERVICES = null
const serviceCard = (name) => {
  SERVICES ||= fetch('/api/services', { headers: authHeaders() })
    .then((r) => (r.ok ? r.json() : [])).catch(() => [])
  return SERVICES.then((l) => (Array.isArray(l) ? l : l?.services || []).find((s) => s.name === name) || {})
}
export const serviceColor = (name) => serviceCard(name).then((s) => s.color || '')
/** …and its icon: a button that leads there wears it (iconbutton.jsx). */
export const serviceIcon = (name) => serviceCard(name).then((s) => s.icon || '')

/** Open a record in ANOTHER service. Inside the portal's panel the portal is
 *  asked to switch to that service and hand it the record; on a page of its
 *  own, the browser goes there. The service opened reads `#open=<id>`. */
export function openInService(svc, proj, id) {
  const msg = { type: 'lilak:open', svc, proj, id }
  if (typeof window === 'undefined') return
  // The top, not the parent: a record's page framed in another service's pane
  // (?solo=) is two frames down from the portal.
  if (window.top && window.top !== window) { window.top.postMessage(msg, window.location.origin); return }
  window.location.href = `/pp/${svc}/${proj}/#open=${encodeURIComponent(id)}`
}
/** This record, in this service's own list, on its calendar at that day: an
 *  open request `cal:<day>:<id>` (the list reads it, see service.jsx). */
export const showInCalendar = (id, day) =>
  openInService(PARTS[PARTS.length - 2] || '', PORTAL_PROJECT, `cal:${String(day).slice(0, 10)}:${id}`)
/** The calendar, filtered (`keys`: `#tag` keys and `+project` ones, as the
 *  calendar's own filter keeps them): an open request `calf:<key>,<key>`. */
export const showFilteredInCalendar = (svc, proj, keys) => openInService(svc, proj, `calf:${keys.join(',')}`)
export const calFilterAsk = (asked) => /^calf:(.*)$/.exec(asked || '')?.[1].split(',').filter(Boolean) || null
export const calAsk = (asked) => /^cal:([^:]*):(.*)$/.exec(asked || '')?.slice(1) || null
/** The record this page was asked to open, if any (and the ask is consumed):
 *  `#open=<ask>`, or the page opened AT a record's address, `<base>/<list>/<id>`
 *  (its record address, pathline.jsx), which asks `rec:<list>:<id>`. */
export function takeOpenRequest() {
  if (typeof window === 'undefined') return ''
  const home = BASE.replace(/\/$/, '')
  const at = /^\/([^/]+)\/([^/]+)\/?$/.exec(window.location.pathname.slice(home.length))
  if (home && window.location.pathname.startsWith(`${home}/`) && at) {
    const q = new URLSearchParams(window.location.search)
    q.delete('v')                                   // the version it was copied under: said, not needed
    try { window.history.replaceState(null, '', `${home}/${q.size ? `?${q}` : ''}${window.location.hash}`) } catch { /* fine */ }
    return `rec:${decodeURIComponent(at[1])}:${decodeURIComponent(at[2])}`
  }
  const m = /#open=([^&]+)/.exec(window.location.hash || '')
  if (!m) return ''
  try { window.history.replaceState(null, '', window.location.pathname + window.location.search) } catch { /* fine */ }
  return decodeURIComponent(m[1])
}

/** Kept alive by the portal while other services are looked at (SidebarPortal `seen`). A page asks for it
 *  (`keepAlive`), and in return rests while out of sight (document.hidden is true then: a poll skips its turn)
 *  and reads again what it shows when it is back (`onShownAgain`, which returns its own undo). */
export const keepAlive = () => { if (window.parent !== window) window.parent.postMessage({ type: 'lilak:keep' }, window.location.origin) }
const backs = new Set()
let inSight = true
if (typeof window !== 'undefined') window.addEventListener('message', (e) => {
  if (e.origin !== window.location.origin || e.source !== window.parent || e.data?.type !== 'lilak:shown') return
  const back = e.data.on && !inSight
  inSight = !!e.data.on
  if (back) backs.forEach((f) => f())
  document.querySelectorAll('iframe').forEach((f) => f.contentWindow?.postMessage(e.data, window.location.origin))   // a page in this one's pane too
})
export const onShownAgain = (f) => { backs.add(f); return () => { backs.delete(f) } }

/** A new tab for an address. `window.open` can be refused — a frame, a popup
 *  blocker, the portal's own proxy — and then a link clicked in the page's own
 *  name is not. The print page was opening nothing at all inside the portal. */
export function openTab(url) {
  const w = window.open(url, '_blank', 'noopener')
  if (w) return
  const a = document.createElement('a')
  a.href = url
  a.target = '_blank'
  a.rel = 'noreferrer noopener'
  document.body.append(a)
  a.click()
  a.remove()
}

/** A window of its own rather than a tab: the print page beside the note it
 *  prints, a PDF beside its record. Opened WITHOUT `noopener` (which makes `open`
 *  answer null even when it worked) and cut loose after; a refused one falls back
 *  to a tab. */
export function openWindow(url) {
  const w = window.open(url, '_blank', `popup,width=${Math.min(1200, screen.availWidth)},height=${screen.availHeight}`)
  if (w) { w.opener = null; return }
  openTab(url)
}
