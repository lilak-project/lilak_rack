// The dash that empties a choice: offered for one that may be empty, not for one that starts with a value.
import { expect, it, vi } from 'vitest'
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { typeOf } from '../racklist/types.jsx'

globalThis.IS_REACT_ACT_ENVIRONMENT = true
vi.mock('lilak-ui/icons.jsx', () => ({ default: () => null }))

async function rows(value, more) {
  const field = { k: 'kind', label: 'kind', type: 'select', options: ['a', 'b'], ...more }, T = typeOf(field)
  const box = document.body.appendChild(document.createElement('div')), root = createRoot(box)
  await act(async () => root.render(<T.Edit value={value} onChange={() => {}} field={field} ctx={{}} />))
  await act(async () => box.querySelector('[role=combobox]').dispatchEvent(new MouseEvent('pointerdown', { bubbles: true, button: 0 })))
  const out = [...box.querySelectorAll('[role=option]')].map((e) => e.textContent)
  await act(async () => root.unmount())
  return out
}

it('offers the dash only where the choice may be empty, or is', async () => {
  expect(await rows('a')).toEqual(['—', 'a', 'b'])
  expect(await rows('a', { default: 'b' })).toEqual(['a', 'b'])
  expect(await rows('', { default: 'b' })).toEqual(['—', 'a', 'b'])      // none yet, or many that differ
})
