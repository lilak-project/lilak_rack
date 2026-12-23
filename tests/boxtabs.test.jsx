import { describe, expect, it, vi } from 'vitest'
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { RackToolbox } from '../racklist/toolbox.jsx'
import { PaneTabs } from '../racklist/panes.jsx'

globalThis.IS_REACT_ACT_ENVIRONMENT = true
vi.mock('lilak-ui/icons.jsx', () => ({ default: () => null }))
globalThis.ResizeObserver ??= class { observe() {} disconnect() {} unobserve() {} }

const kit = [{ id: 'one', label: 'tool one', Body: () => <p className="body-one">one</p> }]

async function draw(provide, ctx = {}) {
  const box = document.createElement('div')
  document.body.appendChild(box)
  const anchor = { current: document.createElement('div') }
  document.body.appendChild(anchor.current)
  const root = createRoot(box)
  const tb = <RackToolbox anchor={anchor} kit={kit} at={kit[0]} ctx={ctx} onPick={() => {}} onShut={() => {}} />
  await act(async () => root.render(provide ? <PaneTabs.Provider value={provide}>{tb}</PaneTabs.Provider> : tb))
  return { box, root }
}

describe('toolbox tabs', () => {
  // The tabs tab (#40) was taken out (2026-12-17): the toolbox holds only its tools.
  it('has no tabs tab, only the tools', async () => {
    const pt = { tabs: [{ id: 'a', label: 'Alpha' }], active: 'a', pick: () => {}, leave: () => {} }
    const { box, root } = await draw(pt)
    expect(box.querySelector('.rl-toolbox-tabstab')).toBeNull()
    expect([...box.querySelectorAll('.rl-toolbox-tabs .rl-tabname')].map((b) => b.textContent)).toEqual(['tool one'])
    expect(box.querySelector('.body-one')).not.toBeNull()
    await act(() => root.unmount())
  })
})
