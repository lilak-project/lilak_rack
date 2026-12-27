import { describe, expect, it, vi } from 'vitest'
vi.mock('lilak-ui/icons.jsx', () => ({ default: () => null }))      // they bring the kit's own React copy
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { defineRack } from '../racklist/schema.js'
import { RackItemEditor } from '../racklist/editor.jsx'
import { isLeaving, putDoc, whileLeaving } from '../racklist/portal.js'

// #36: the portal drops a service's frame when another is opened — the page goes, React
// never unmounts, the last 0.8 s of typing was never saved. pagehide saves (kept alive),
// and what a failed save could not keep waits in the browser and comes back.
globalThis.IS_REACT_ACT_ENVIRONMENT = true
const mem = new Map()
Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: {
  getItem: (k) => (mem.has(k) ? mem.get(k) : null), setItem: (k, v) => mem.set(k, String(v)),
  removeItem: (k) => mem.delete(k), clear: () => mem.clear(), key: (i) => [...mem.keys()][i], get length() { return mem.size } } })
const type = (el, v) => {
  Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(el, v)
  el.dispatchEvent(new Event('input', { bubbles: true }))
}
const def = defineRack({ name: 't', item: { key: 'items', noun: 'x', tags: false,
  fields: [{ k: 'title', label: 'title', type: 'text' }] } })
const drafts = () => [...mem.keys()].filter((k) => k.startsWith('rk:draft:'))

describe('leaving the page while typing', () => {
  it('saves on pagehide, keeps a failed one as a draft, brings it back, drops a stale one', async () => {
    vi.useFakeTimers()
    const rec = { id: 'a', title: 'old', updatedAt: 't1' }
    const doc = { items: [rec] }
    const box = document.createElement('div')
    let root = createRoot(box)
    const failing = vi.fn(() => { failing.leaving = isLeaving(); return Promise.resolve(false) })
    await act(() => root.render(<RackItemEditor def={def} doc={doc} rec={rec} onSave={failing} />))
    await act(() => type(box.querySelector('input'), 'new'))
    await act(async () => { window.dispatchEvent(new Event('pagehide')) })   // before the 0.8 s pause
    expect(failing).toHaveBeenCalledTimes(1)
    expect(failing.leaving).toBe(true)
    expect(failing.mock.calls[0][0].items[0].title).toBe('new')
    expect(drafts()).toHaveLength(1)
    expect(JSON.parse(mem.get(drafts()[0]))).toMatchObject({ f: { title: 'new' }, base: 't1' })
    await act(() => root.unmount())

    // Opened again over the same record: the draft is back and saves itself.
    root = createRoot(box)
    const ok = vi.fn(async () => true)
    await act(() => root.render(<RackItemEditor def={def} doc={doc} rec={rec} onSave={ok} />))
    expect(box.querySelector('input').value).toBe('new')
    await act(async () => { vi.advanceTimersByTime(900) })
    expect(ok).toHaveBeenCalledTimes(1)
    expect(ok.mock.calls[0][0].items[0].title).toBe('new')
    expect(drafts()).toHaveLength(0)
    await act(() => root.unmount())

    // A draft over a record saved since (by that save after all, or by someone else) goes.
    mem.set('rk:draft::items:a', JSON.stringify({ f: { ...rec, title: 'stale' }, base: 't0' }))
    root = createRoot(box)
    await act(() => root.render(<RackItemEditor def={def} doc={doc} rec={rec} onSave={ok} />))
    expect(box.querySelector('input').value).toBe('old')
    expect(drafts()).toHaveLength(0)
    await act(() => root.unmount())
    vi.useRealTimers()
  })

  it('sends a save made while leaving with keepalive', async () => {
    const fetch = vi.fn(async () => ({ status: 200, ok: true, json: async () => ({ version: 2 }) }))
    vi.stubGlobal('fetch', fetch)
    await putDoc(1, { items: [] })
    await whileLeaving(() => putDoc(1, { items: [] }))
    expect(fetch.mock.calls[0][1].keepalive).toBeUndefined()
    expect(fetch.mock.calls[1][1].keepalive).toBe(true)
    vi.unstubAllGlobals()
  })
})
