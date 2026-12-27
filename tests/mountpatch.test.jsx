import { describe, expect, it, vi } from 'vitest'
vi.mock('lilak-ui/icons.jsx', () => ({ default: () => null }))      // they bring the kit's own React copy
import { act, useEffect } from 'react'
import { createRoot } from 'react-dom/client'
import { defineRack } from '../racklist/schema.js'
import { RackItemEditor } from '../racklist/editor.jsx'

// A field that fills itself in as it mounts (reports: the plan of the same trip, picked in
// "load plan") patches the form from its own effect. The editor's own effect, which runs
// after it, took the record over the form and the patch was gone.
globalThis.IS_REACT_ACT_ENVIRONMENT = true
const mem = new Map()
Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: {
  getItem: (k) => (mem.has(k) ? mem.get(k) : null), setItem: (k, v) => mem.set(k, String(v)),
  removeItem: (k) => mem.delete(k), clear: () => mem.clear() } })

function Picks({ value, patch }) {
  useEffect(() => { if (!value) patch({ plan: 'p1' }) }, [])   // eslint-disable-line react-hooks/exhaustive-deps
  return <span className="plan">{value || ''}</span>
}

describe('a field patching the form as it mounts', () => {
  it('keeps the patch', async () => {
    const def = defineRack({ name: 't', item: { key: 'items', noun: 'x', tags: false,
      fields: [{ k: 'title', label: 'title', type: 'text' },
        { k: 'plan', label: 'plan', type: 'text', edit: (p) => <Picks value={p.value} patch={p.patch} /> }] } })
    const rec = { id: 'a', title: 'trip', plan: '', updatedAt: 't1' }
    const box = document.createElement('div')
    const root = createRoot(box)
    await act(async () => root.render(<RackItemEditor def={def} doc={{ items: [rec] }} rec={rec} onSave={async () => true} />))
    expect(box.querySelector('.plan').textContent).toBe('p1')
    await act(() => root.unmount())
  })
})
