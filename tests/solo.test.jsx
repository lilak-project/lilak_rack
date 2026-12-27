import { describe, expect, it, vi } from 'vitest'
vi.mock('lilak-ui/icons.jsx', () => ({ default: () => null }))      // they bring the kit's own React copy
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { defineRack } from '../racklist/schema.js'
import { RackSolo, saveDoc } from '../racklist/service.jsx'

// ?solo= (one record framed in another service) reads and saves where the list does:
// a service's own `source` (lilak_flow, nptool_runner), else the rack store.
globalThis.IS_REACT_ACT_ENVIRONMENT = true

describe('solo editor', () => {
  it('opens a record from the service source, and saves the whole document back through it', async () => {
    const rec = { id: 'run1', title: 'nptool run' }
    const load = vi.fn(async () => ({ version: 1, runs: [rec, { id: 'run2', title: 'other' }] }))
    const save = vi.fn(async (body) => ({ doc: { version: 2, ...body } }))
    const def = defineRack({ name: 't', source: { load, save },
      item: { key: 'runs', noun: 'run', tags: false, fields: [{ k: 'title', label: 'title', type: 'text' }] } })
    const box = document.createElement('div')
    const root = createRoot(box)
    await act(async () => root.render(<RackSolo def={def} id="run1" />))
    expect(load).toHaveBeenCalled()
    expect(box.textContent).not.toMatch(/rk_open_target_missing|찾을 수 없|not found/i)
    expect([...box.querySelectorAll('input:not([readonly])')].map((i) => i.value)).toContain('nptool run')
    // the record address is in the toolbox (tool), not above the fields
    expect(box.querySelector('.rl-rec .rl-agentline')).toBe(null)
    expect(box.querySelector('.rl-acts-end .rl-to[aria-expanded]')).toBeTruthy()
    const r = await saveDoc(def, { version: 1, runs: [rec, { id: 'run2' }] }, { runs: [{ ...rec, title: 'x' }, { id: 'run2' }] })
    expect(save).toHaveBeenCalledTimes(1)
    expect(save.mock.calls[0][0].runs.map((x) => x.id)).toEqual(['run1', 'run2'])
    expect(r.doc.version).toBe(2)
    await act(() => root.unmount())
  })
  it('a rack-store service still saves only the keys an edit touched', async () => {
    const def = defineRack({ name: 't', item: { key: 'items', noun: 'x', tags: false, fields: [{ k: 'title', label: 'title', type: 'text' }] } })
    globalThis.fetch = vi.fn(async (url, opt) => ({ ok: true, status: 200, json: async () => ({ ok: true, doc: { version: 2 }, sent: JSON.parse(opt.body) }) }))
    await saveDoc(def, { version: 1, items: [] }, { items: [{ id: 'a' }] })
    const body = JSON.parse(globalThis.fetch.mock.calls[0][1].body)
    expect(Object.keys(body.data || body).filter((k) => k !== 'baseVersion')).toEqual(['items'])
  })
})
