// What belongs to a record in other services is listed by one button on the bar, and opens beside.
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { act } from 'react'
import { createRoot } from 'react-dom/client'

vi.mock('lilak-ui/icons.jsx', () => ({ default: () => null }))
vi.mock('../racklist/portal.js', async (own) => ({ ...(await own()), linkProject: (s) => `${s}P`, openInService: vi.fn() }))
import { openInService } from '../racklist/portal.js'
import { defineRack, itemCells } from '../racklist/schema.js'
import { RackItemEditor } from '../racklist/editor.jsx'

globalThis.IS_REACT_ACT_ENVIRONMENT = true
globalThis.ResizeObserver ??= class { observe() {} disconnect() {} unobserve() {} }
let box, root, notes
beforeEach(() => {
  notes = []
  openInService.mockClear()
  globalThis.fetch = vi.fn(async (url, o = {}) => {
    const json = o.method === 'POST' ? { id: 'n9', version: 1, ...JSON.parse(o.body) } : String(url).endsWith('/notes') ? { notes } : []
    if (o.method === 'POST') notes = [json]
    return { ok: true, status: 200, json: async () => json }
  })
  box = document.body.appendChild(document.createElement('div')); root = createRoot(box)
})
afterEach(() => act(async () => root.unmount()))

const run = vi.fn(async () => ({ svc: 'papers', proj: 'papersP', id: 'made', label: 'Made' }))
const def = (svc) => defineRack({ name: 'acts', item: { key: 'items', noun: 'x', tags: false, fields: [
  { k: 'title', label: 'Title', type: 'text' },
  { k: 'who', label: 'Who', type: 'refs', to: { svc: 'people', item: 'people', label: 'name' } },
  { k: 'talks', label: 'Talks', type: 'backlinks', col: 80, from: { svc: 'papers', item: 'papers', field: 'of', label: 'name' },
    make: { label: 'Write one', when: (r, ctx) => !ctx.remote['papers/papersP'].papers.length, run } },
  ...(svc ? [{ k: 'note', label: 'Note', type: 'note', svc, title: (r) => r.title }] : []),
] } })
const rec = { id: 'a1', title: 'T', who: [{ svc: 'people', proj: 'peopleP', id: 'p1', label: 'Kim' }] }
const papers = (n) => ({ 'papers/papersP': { papers: Array.from({ length: n }, (_, i) => ({ id: `r${i}`, name: `R${i}`, of: { svc: 'acts', id: 'a1' } })) } })
const alone = { ...rec, who: [] }
const draw = (d, remote, openRecord, onSave = async () => true, r = rec) => act(async () => root.render(
  <RackItemEditor def={d} doc={{ items: [r] }} rec={r} ctx={{ remote, openRecord }} onSave={onSave} />))
const btn = () => box.querySelector('.rl-acts .rl-links')
const rows = (c = '') => [...box.querySelectorAll(`.rl-links-list > button${c}, .rl-links-own > button:first-child${c}`)]
const names = () => rows(':not(.rl-links-make)').map((c) => c.querySelector('span').textContent)
const press = (el) => act(async () => el.dispatchEvent(new MouseEvent('pointerdown', { bubbles: true, button: 0 })))

it('links are behind the button and not in the form; a press opens beside, with ⌘ over there', async () => {
  const open = vi.fn()
  await draw(def(), papers(2), open)
  expect([...box.querySelectorAll('.rl-rec .rl-fl')].map((e) => e.textContent)).toEqual(['Title', 'Who'])
  expect(btn().textContent).toBe('3')
  expect(rows()).toEqual([])
  await press(btn())
  expect(names()).toEqual(['R0', 'R1', 'Kim'])                                            // what a field points at is here too
  await act(async () => rows()[0].click())
  expect(open).toHaveBeenLastCalledWith({ svc: 'papers', proj: 'papersP', id: 'r0', label: 'R0' })
  expect(rows()).toEqual([])                                                             // it shuts
  await act(async () => box.querySelector('.rl-rec .rl-link > button').click())          // a field's link, the same
  expect(open).toHaveBeenLastCalledWith({ svc: 'people', proj: 'peopleP', id: 'p1', label: 'Kim' })
  await press(btn())
  await act(async () => rows()[1].dispatchEvent(new MouseEvent('click', { bubbles: true, metaKey: true })))
  expect(open).toHaveBeenCalledTimes(2)
  expect(openInService).toHaveBeenCalledWith('papers', 'papersP', 'r1')
  await press(btn())
  await act(async () => box.querySelectorAll('.rl-links-go')[0].click())                 // the button at its end: over there too
  expect(openInService).toHaveBeenLastCalledWith('papers', 'papersP', 'r0')
  expect(open).toHaveBeenCalledTimes(2)
  expect(rows()).toEqual([])
})

it('shuts on Esc, on a press elsewhere and on the button again', async () => {
  await draw(def(), papers(5), vi.fn())
  const away = [() => act(async () => document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))),
    () => press(document.body), () => press(btn())]
  for (const go of away) {
    await press(btn())
    expect(rows().length).toBe(6)
    await go()
    expect(rows().length).toBe(0)
  }
})

it('after them is what is not there yet, and what it makes opens beside', async () => {
  const open = vi.fn(), save = vi.fn(async () => true)
  await draw(def('notesA'), papers(0), open, save, alone)
  expect(btn().textContent).toBe('+')
  await press(btn())
  expect(rows('.rl-links-make').length).toBe(2)
  expect(btn().classList.contains('rl-linked')).toBe(false)
  await act(async () => rows().find((b) => b.textContent === 'Write one').click())
  expect(open).toHaveBeenLastCalledWith({ svc: 'papers', proj: 'papersP', id: 'made', label: 'Made' })
  expect(rows()).toEqual([])
  await press(btn())
  await act(async () => rows()[0].click())
  expect(open).toHaveBeenLastCalledWith({ svc: 'notesA', proj: 'notesAP', id: 'n9', label: 'T' })
  expect(btn().textContent).toBe('1')                                                    // the note is a link now
  expect(btn().classList.contains('rl-linked')).toBe(true)
})

it('with nothing to link and nothing to make, it is there but off', async () => {
  const d = def(); d.item.fields = d.item.fields.map(({ make, ...f }) => f)
  await draw(d, papers(0), vi.fn(), undefined, alone)
  expect(btn().disabled).toBe(true)
  expect(btn().classList.contains('rl-linked')).toBe(false)
  expect(btn().textContent).toBe('')
  await press(btn())
  expect(box.querySelector('.rl-links-list')).toBe(null)
})

it('a link in a table cell opens beside too', async () => {
  const open = vi.fn()
  await act(async () => root.render(<div>{itemCells(def(), { items: [rec] }, rec, { remote: papers(1), openRecord: open }).talks}</div>))
  await act(async () => box.querySelector('.rl-lnk').click())
  expect(open).toHaveBeenLastCalledWith({ svc: 'papers', proj: 'papersP', id: 'r0', label: 'R0' })
})
