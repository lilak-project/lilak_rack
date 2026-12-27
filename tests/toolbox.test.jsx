// @vitest-environment jsdom
import { expect, it, vi } from 'vitest'
import { act, useRef } from 'react'
import { createRoot } from 'react-dom/client'

vi.mock('lilak-ui/icons.jsx', () => ({ default: () => null }))
globalThis.IS_REACT_ACT_ENVIRONMENT = true
globalThis.ResizeObserver = class { observe() {} disconnect() {} }

const { RackToolbox } = await import('../racklist/toolbox.jsx')

// The editor is at 500…940 of 1500: a panel of 320 fits on its right, one as wide as its tabs (600) on neither side.
it('is first seen where it stays: its tabs are measured before a side is chosen', async () => {
  window.innerWidth = 1500
  Object.defineProperty(HTMLElement.prototype, 'offsetWidth', { configurable: true, get() { return 588 } })
  const Editor = () => {
    const box = useRef(null)
    return (
      <div ref={(el) => { box.current = el; if (el) el.getBoundingClientRect = () => ({ top: 0, height: 500, left: 500, right: 940 }) }}>
        <RackToolbox anchor={box} kit={[{ id: 'a', label: 'a' }]} at={null} onPick={() => {}} onShut={() => {}} ctx={{}} />
      </div>
    )
  }
  const host = document.body.appendChild(document.createElement('div'))
  const was = []
  new MutationObserver((ms) => was.push(...ms.map((m) => m.oldValue))).observe(host, { attributes: true, attributeOldValue: true, attributeFilter: ['style'], subtree: true })
  await act(() => createRoot(host).render(<Editor />))
  const at = host.querySelector('.rl-toolbox').style
  expect([at.visibility, at.width, at.left]).toEqual(['', '600px', '340px'])
  // every place it had before this one, it had unseen
  expect(was.length).toBeGreaterThan(0)
  expect(was.filter((v) => /left:/.test(v) && !/visibility: hidden/.test(v))).toEqual([])
})
