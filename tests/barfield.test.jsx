// `bar: true`: the field that says what a record is stands on the button row, not in the form, and still sets it.
import { expect, it, vi } from 'vitest'
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { defineRack } from '../racklist/schema.js'
import { RackItemEditor } from '../racklist/editor.jsx'

globalThis.IS_REACT_ACT_ENVIRONMENT = true
vi.mock('lilak-ui/icons.jsx', () => ({ default: () => null }))
globalThis.ResizeObserver ??= class { observe() {} disconnect() {} unobserve() {} }

it('is on the bar, named by its tooltip, and a pick changes what the form shows', async () => {
  const def = defineRack({ name: 't', item: { key: 'items', noun: 'x', tags: false, fields: [
    { k: 'kind', label: 'Kind', type: 'select', options: ['a', 'b'], default: 'a', bar: true },
    { k: 'title', label: 'Title', type: 'text' },
    { k: 'only', label: 'OnlyB', type: 'text', when: (r) => r.kind === 'b' }] } })
  const rec = { id: '1', title: 't', kind: 'a' }
  const box = document.body.appendChild(document.createElement('div')), root = createRoot(box)
  await act(async () => root.render(<RackItemEditor def={def} doc={{ items: [rec] }} rec={rec} onSave={async () => true} />))
  const labels = () => [...box.querySelectorAll('.rl-rec .rl-fl')].map((e) => e.textContent)
  const pick = box.querySelector('.rl-acts [role=combobox]')
  expect(pick.title).toBe('Kind')
  expect(labels()).toEqual(['Title'])
  await act(async () => pick.dispatchEvent(new MouseEvent('pointerdown', { bubbles: true, button: 0 })))
  await act(async () => [...box.querySelectorAll('[role=option]')].find((e) => e.textContent === 'b').click())
  expect(labels()).toEqual(['Title', 'OnlyB'])
  await act(async () => root.unmount())
})
