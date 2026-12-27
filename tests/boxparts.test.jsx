import { expect, it, vi } from 'vitest'
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { BoxSec } from '../racklist/boxparts.jsx'

globalThis.IS_REACT_ACT_ENVIRONMENT = true
const kept = new Map()
Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: { getItem: (k) => kept.get(k) ?? null, setItem: (k, v) => kept.set(k, v) } })
vi.mock('lilak-ui/icons.jsx', () => ({ default: () => null }))

// A toolbox's band folds, and stays folded in the next record's toolbox.
it('BoxSec folds and remembers it', async () => {
  const draw = async () => {
    const box = document.createElement('div'); document.body.append(box)
    await act(() => createRoot(box).render(<BoxSec id="t" label="Tags" n={2} acts={<b>act</b>}><p>in</p></BoxSec>))
    return box
  }
  const box = await draw(), band = box.querySelector('button')
  expect([band.textContent, band.getAttribute('aria-expanded'), !!box.querySelector('p')]).toEqual(['Tags2', 'true', true])
  await act(() => band.dispatchEvent(new MouseEvent('pointerdown', { bubbles: true, button: 0 })))
  expect([band.getAttribute('aria-expanded'), !!box.querySelector('p'), !!box.querySelector('b')]).toEqual(['false', false, false])
  expect((await draw()).querySelector('p')).toBeNull()
})
