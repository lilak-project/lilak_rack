// A link made by hand, to any record of the share set: kept on both records, taken off both.
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { act, useState } from 'react'
import { createRoot } from 'react-dom/client'

vi.mock('lilak-ui/icons.jsx', () => ({ default: () => null }))
vi.mock('../racklist/portal.js', async (own) => ({ ...(await own()), linkProject: (s) => `${s}P`, openInService: vi.fn(),
  SHARE: { activities: 'mine', note: 'noteP', authors: 'authorsP', reference_manager: 'reference_managerP', data_viewer: 'x' },
  PORTAL_SERVICE: { name: 'activities' }, PORTAL_PROJECT: 'mine' }))
import { RackLinks } from '../racklist/links.jsx'
import { keepsLinks, linkBack, linkRecords } from '../racklist/linked.js'

globalThis.IS_REACT_ACT_ENVIRONMENT = true
globalThis.ResizeObserver ??= class { observe() {} disconnect() {} unobserve() {} }
let box, root, docs, note, refuse, rec, flows, mail
const FIELDS = [{ k: 'leads', label: 'Lead', type: 'refs', to: { svc: 'authors', item: 'authors', label: 'nick' } }]
const DEF = { name: 'activities', item: { key: 'activities', fields: FIELDS }, classes: [] }
const say = vi.fn()
const ok = (json) => ({ ok: true, status: 200, json: async () => json })
beforeEach(() => {
  sessionStorage.clear(); say.mockClear(); refuse = 0; mail = { 'g/1': [] }
  flows = { version: 1, flows: [{ id: 'l:a.mac', path: 'a.mac', tags: ['t'], note: 'mine', linked: [] }] }
  docs = { reference_manager: { version: 1, references: [{ id: 'r1', citeKey: 'Old20', title: 'Old', updatedAt: '2020' }, { id: 'r2', citeKey: 'New26', title: 'New beam', updatedAt: '2026' }] },
    authors: { version: 1, authors: [{ id: 'p1', nick: 'Kim' }] }, activities: { version: 1, activities: [{ id: 'a1', name: 'Me' }, { id: 'a2', name: 'Other' }] } }
  note = { id: 'n 1', title: 'N', version: 5, fields: { mode: 'raw' } }
  globalThis.fetch = vi.fn(async (url, o = {}) => {
    const [, , svc, , , ...rest] = String(url).split('/')
    const body = o.body && JSON.parse(o.body)
    if (svc === 'note') {
      if (rest[0] === 'notes' && !rest[1]) return ok({ notes: [note] })
      if (o.method !== 'PUT') return ok(note)
      if (refuse === 409 && body.baseVersion === 5) { note = { ...note, version: 6, fields: { mode: 'live' } }; return { ok: false, status: 409, json: async () => ({}) } }
      if (refuse === 423) return { ok: false, status: 423, json: async () => ({}) }
      note = { ...note, version: note.version + 1, fields: body.fields }
      return ok(note)
    }
    if (svc === 'lilak_flow') {
      if (o.method === 'PUT') { if (body.version !== flows.version) return { ok: false, status: 409 }; Object.assign(flows.flows[0], body.flows[0]); flows.version++ }
      return ok(structuredClone(flows))
    }
    if (svc === 'mail') {
      if (o.method === 'PUT') { mail[body.id] = body.linked; return ok({}) }
      if (rest[0].startsWith('linkable')) return ok({ items: [{ id: 'g/1', label: `re: ${decodeURIComponent(rest[0].split('q=')[1])}`, date: '2026-12-17T08:50:33Z' }] })
      const id = decodeURIComponent(rest[0].split('id=')[1])
      return mail[id] ? ok({ linked: mail[id] }) : { ok: false, status: 404 }
    }
    if (rest.join('/') === 'records/update') {
      Object.assign(docs[svc][body.key].find((r) => r.id === body.id), body.fields); docs[svc].version++
      return ok({})
    }
    return docs[svc] ? ok(structuredClone(rest[1] === 'version' ? { version: docs[svc].version } : docs[svc])) : ok([])
  })
  box = document.body.appendChild(document.createElement('div')); root = createRoot(box)
})
afterEach(() => act(async () => root.unmount()))

function Bar() {
  const [r, setR] = useState({ id: 'a1' })
  rec = r
  return <div className="rl-acts"><RackLinks fields={FIELDS} rec={r} me={{ id: 'a1', label: 'Me' }} patch={(p) => setR((s) => ({ ...s, ...p }))} ctx={{ def: DEF, say }} /></div>
}
const el = (s) => box.querySelector(s)
const press = (e) => act(async () => { e.dispatchEvent(new MouseEvent('pointerdown', { bubbles: true, button: 0 })) })
const click = (text) => act(async () => { [...box.querySelectorAll('.rl-links-list button')].find((b) => b.textContent.startsWith(text)).click() })
const rows = () => [...box.querySelectorAll('.rl-links-list > button > span:first-of-type')].map((x) => x.textContent)
const type = (v) => act(async () => {
  Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(el('.lk-select-find'), v)
  el('.lk-select-find').dispatchEvent(new Event('input', { bubbles: true }))
})
const ME = { svc: 'activities', proj: 'mine', id: 'a1', label: 'Me' }

it('adds one: a service of the set, a record of it — on both, and off both', async () => {
  await act(async () => root.render(<Bar />))
  await press(el('.rl-links'))
  expect(el('.rl-links-list > button').textContent).toContain('Lead')     // the recommended (a lead to pick) stand first, under no heading
  expect(el('.rl-links-head')).toBe(null)
  await act(async () => el('.rl-links-add').click())
  expect(rows()).toEqual(['activities', 'note', 'authors', 'reference_manager'])   // no data_viewer: it keeps no records
  await click('reference_manager')
  expect(rows()).toEqual(['New26 · New beam', 'Old20 · Old'])  // the last changed first
  await type('old')
  await act(async () => el('.lk-select-find').dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true })))
  const to = { svc: 'reference_manager', proj: 'reference_managerP', id: 'r1', label: 'Old20 · Old' }
  expect(rec.linked).toEqual([to])
  expect(docs.reference_manager.references[0].linked).toEqual([ME])
  expect(el('.rl-links').textContent).toBe('1')
  await act(async () => el('.rl-links-own .rl-x').click())
  expect(rec.linked).toEqual([])
  expect(docs.reference_manager.references[0].linked).toEqual([])
})

it('a recommended one is picked into its own field; this record is not offered to itself', async () => {
  await act(async () => root.render(<Bar />))
  await press(el('.rl-links'))
  await act(async () => el('.rl-links-make').click())
  await click('Kim')
  expect(rec).toEqual({ id: 'a1', leads: [{ svc: 'authors', proj: 'authorsP', id: 'p1', label: 'Kim' }] })
  await act(async () => el('.rl-links-add').click())
  await click('activities')
  expect(rows()).toEqual(['Other'])
})

it('a note keeps it in its front matter: on what the note is by then, and said where it is locked', async () => {
  const to = { svc: 'note', proj: 'noteP', id: 'n 1', label: 'N' }
  refuse = 409
  await linkBack(to, ME, true)
  expect(note.fields).toEqual({ mode: 'live', linked: [ME] })
  await linkBack(to, ME, true)
  expect(note.fields.linked).toEqual([ME])                     // once
  refuse = 423
  await act(async () => root.render(<Bar />))
  await press(el('.rl-links'))
  await act(async () => el('.rl-links-add').click())
  await click('note')
  await click('N')
  expect(rec.linked.map((l) => l.id)).toEqual(['n 1'])
  expect(say).toHaveBeenCalledTimes(1)
})

it('a file keeps it beside its tags and note; one whose service is older says no', async () => {
  const to = { svc: 'lilak_flow', proj: 'f', id: 'l:a.mac' }
  await linkBack(to, ME, true)
  expect(flows.flows[0]).toMatchObject({ tags: ['t'], note: 'mine', linked: [ME] })
  await linkBack(to, ME, false)
  expect(flows.flows[0].linked).toEqual([])
  delete flows.flows[0].linked
  expect(keepsLinks('lilak_flow', flows.flows[0])).toBe(false)
  await expect(linkBack(to, ME, true)).rejects.toThrow('404')
})

it('a mail is found and kept by the mail service', async () => {
  expect(await linkRecords('mail', 'mail', 'beam time')).toEqual([{ svc: 'mail', proj: 'mail', id: 'g/1', label: 're: beam time', date: '2026-12-17' }])
  await linkBack({ svc: 'mail', proj: 'mail', id: 'g/1' }, ME, true)
  expect(mail['g/1']).toEqual([ME])
  await expect(linkBack({ svc: 'mail', proj: 'mail', id: 'gone' }, ME, true)).rejects.toThrow('404')
  await linkBack({ svc: 'mail', proj: 'mail', id: 'gone' }, ME, false)        // nothing left to take it off
})
