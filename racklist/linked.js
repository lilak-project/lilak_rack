/**
 * Links a person makes between any two records of the services this project shares with (its share set):
 * kept on both records, `linked: [{ svc, proj, id, label }]` — a note's in its front matter — so either one
 * shows the other without reading it. The links a service has of its own (an activity's note, its papers)
 * are fields of its def; links.jsx draws both.
 */
import { authHeaders, PORTAL_PROJECT, PORTAL_SERVICE, remoteDocOf, SHARE } from './portal.js'
import { forgetRemote } from './types.jsx'
import { labelOf, dateOf } from './tagged.jsx'

// The list of each service whose records can be linked, and what one is called. `items`: a file's
// service, whose own list call keeps what is said of a file. `asks`: a mail's, which finds and keeps by calls of its own.
const KINDS = {
  activities: { key: 'activities' },
  authors: { key: 'authors' },
  conference: { key: 'participants', label: (r) => r.person?.label },
  inbox: { key: 'inbox', label: (r) => r.name || r.title || r.subject },
  inventory: { key: 'assets', id: 'assetId', label: (r) => [r.assetId, r.name].filter(Boolean).join(' ') },
  jobboard: { key: 'jobs' },
  lilak_flow: { key: 'flows', items: '/flow/items', label: (r) => r.path, date: (r) => r.updated },
  mail: { key: 'items', asks: true, label: (r) => r.label },
  note: { key: 'notes' },
  nptool_runner: { key: 'scripts', items: '/np/items', date: (r) => r.updated },
  paperwork: { key: 'reports', label: (r) => r.title || r.goods || r.vendor, date: (r) => r.start },
  parameters: { key: 'sets' },
  project_manager: { key: 'projects' },
  reference_manager: { key: 'references', label: (r) => [r.citeKey, r.title].filter(Boolean).join(' · ') },
  runboard: { key: 'runs', label: (r) => r.run && `run ${r.run}` },
}
const list = (v) => (Array.isArray(v) ? v : [])
const api = (l, path, o) => fetch(`/pp/${l.svc}/${l.proj}/api${path}`, { headers: { 'Content-Type': 'application/json', ...authHeaders() }, ...o })
const idIn = (svc, r) => String(r[KINDS[svc].id] || r.id)

export const linkable = (svc) => !!KINDS[svc]
/** Can this record of `svc` keep one? A file's service from before links would drop it without a word. */
export const keepsLinks = (svc, rec) => linkable(svc) && (!KINDS[svc].items || Array.isArray(rec.linked))
export const sameLink = (a, b) => a.svc === b.svc && a.id === b.id && (!a.proj || !b.proj || a.proj === b.proj)
/** Where a link can go: [{ svc, proj }], this service's own project too. `linkset`: the share set with those that
 *  link but share no tags (mail); a portal from before it gives only SHARE. */
export const linkServices = () => Object.entries({ ...(PORTAL_SERVICE.linkset || SHARE), [PORTAL_SERVICE.name]: PORTAL_PROJECT })
  .filter(([svc, proj]) => linkable(svc) && proj).map(([svc, proj]) => ({ svc, proj }))

/** Too many to hand over whole: `linkRecords` is asked again with what is typed. */
export const asksFor = (svc) => !!KINDS[svc]?.asks

// a moment (a mail's, in UTC) as the day it was here
const dayOf = (v) => (/T.*Z$/.test(v) ? new Date(v).toLocaleDateString('sv-SE') : v)

/** A service's records to pick from, the last changed first: [{ svc, proj, id, label, date }]. */
export async function linkRecords(svc, proj, q = '') {
  const k = KINDS[svc]
  const path = k.asks ? `/linkable?q=${encodeURIComponent(q)}` : svc === 'note' ? '/notes' : k.items
  const doc = path ? await api({ svc, proj }, path).then((r) => (r.ok ? r.json() : { denied: true })) : await remoteDocOf(svc, proj)
  if (!doc || doc.denied) throw new Error('denied')
  const at = (r) => String(r.updatedAt || r.updated || r.date || '')
  return [...list(doc[k.key])].sort((a, b) => at(b).localeCompare(at(a)))
    .map((r) => ({ svc, proj, id: idIn(svc, r), label: String(k.label?.(r) || labelOf(k.key, r)), date: dayOf(String((k.date ? k.date(r) : k.asks ? r.date : dateOf(k.key, r)) || '')) }))
}

/** The other end: `me` written on (or off) the record `to`. Throws where it cannot be (locked, not allowed). */
export async function linkBack(to, me, on) {
  const next = (was) => [...list(was).filter((l) => !sameLink(l, me)), ...(on ? [me] : [])]
  const refused = (r) => { if (!r.ok) throw new Error(`${to.svc} → ${r.status}`) }
  if (to.svc === 'note') {
    const at = `/notes/${encodeURIComponent(to.id)}`
    for (let i = 0; ; i++) {
      const got = await api(to, at)
      if (got.status === 404 && !on) return
      refused(got)
      const n = await got.json()
      const r = await api(to, at, { method: 'PUT', body: JSON.stringify({ baseVersion: n.version, fields: { ...n.fields, linked: next(n.fields?.linked) } }) })
      if (r.status === 409 && i < 2) continue      // someone typed in it meanwhile: again, on what it is now
      refused(r)
      return
    }
  }
  const { key, items, asks } = KINDS[to.svc]
  if (asks) {
    const got = await api(to, `/linked?id=${encodeURIComponent(to.id)}`)
    if (got.status === 404 && !on) return
    refused(got)
    refused(await api(to, '/linked', { method: 'PUT', body: JSON.stringify({ id: to.id, linked: next((await got.json()).linked) }) }))
    return
  }
  if (items) {
    for (let i = 0; ; i++) {
      const got = await api(to, items)
      refused(got)
      const doc = await got.json()
      const f = list(doc[key]).find((r) => r.id === to.id)
      if (!f && !on) return
      if (!f?.linked) throw new Error(`${to.svc} → 404`)       // no such file, or a service from before links
      const r = await api(to, items, { method: 'PUT', body: JSON.stringify({ version: doc.version, [key]: [{ id: f.id, tags: f.tags, note: f.note, linked: next(f.linked) }] }) })
      if (r.status === 409 && i < 2) continue
      refused(r)
      return
    }
  }
  const rec = list((await remoteDocOf(to.svc, to.proj))?.[key]).find((r) => idIn(to.svc, r) === to.id)
  if (!rec && !on) return
  if (!rec) throw new Error(`${to.svc} → 404`)
  refused(await api(to, '/records/update', { method: 'POST', body: JSON.stringify({ key, id: rec.id, fields: { linked: next(rec.linked) } }) }))
  forgetRemote(to.svc, to.proj)
}
