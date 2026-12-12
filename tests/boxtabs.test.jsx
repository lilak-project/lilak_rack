import { describe, expect, it, vi } from 'vitest'
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { RackToolbox } from '../racklist/toolbox.jsx'
import { PaneTabs } from '../racklist/panes.jsx'

// #40: the toolbox's own tabs tab lists the pane's open tabs — press goes there, × closes —
// and, framed alone with no pane around it, the one record it belongs to.
globalThis.IS_REACT_ACT_ENVIRONMENT = true
vi.mock('lilak-ui/icons.jsx', () => ({ default: () => null }))
globalThis.ResizeObserver ??= class { observe() {} disconnect() {} unobserve() {} }

const kit = [{ id: 'one', label: 'tool one', Body: () => <p className="body-one">one</p> }]
const down = (el) => el.dispatchEvent(new MouseEvent('pointerdown', { bubbles: true, button: 0 }))
const named = (box, text) => [...box.querySelectorAll('button')].find((b) => b.textContent === text)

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

describe('toolbox tabs tab', () => {
  it('lists the pane tabs, picks and closes them, and goes back to the tool', async () => {
    const pick = vi.fn(), leave = vi.fn()
    const pt = { tabs: [{ id: 'a', label: 'Alpha' }, { id: 'b', label: 'Beta' }], active: 'a', pick, leave }
    const { box, root } = await draw(pt)
    expect(box.querySelector('.body-one')).not.toBeNull()
    await act(async () => down(box.querySelector('.rl-toolbox-tabstab .rl-tabname')))
    expect(box.querySelector('.body-one')).toBeNull()
    const rows = [...box.querySelectorAll('.rl-box-tablist .rl-tab')]
    expect(rows.map((r) => r.querySelector('.rl-tabname').textContent)).toEqual(['Alpha', 'Beta'])
    expect(rows[0].classList.contains('on')).toBe(true)
    await act(async () => down(rows[0].querySelector('.rl-tabname')))   // the one shown: nothing to do
    expect(pick).not.toHaveBeenCalled()
    await act(async () => down(rows[1].querySelector('.rl-tabname')))
    expect(pick).toHaveBeenCalledWith('b')
    await act(async () => down(rows[1].querySelector('.rl-x')))
    expect(leave).toHaveBeenCalledWith('b')
    await act(async () => down(named(box, 'tool one')))
    expect(box.querySelector('.body-one')).not.toBeNull()
    await act(() => root.unmount())
  })

  it('framed with no pane: just the record it belongs to, no close', async () => {
    const { box, root } = await draw(null, { note: { title: 'My note' } })
    await act(async () => down(box.querySelector('.rl-toolbox-tabstab .rl-tabname')))
    const rows = [...box.querySelectorAll('.rl-box-tablist .rl-tab')]
    expect(rows).toHaveLength(1)
    expect(rows[0].textContent).toBe('My note')
    expect(rows[0].querySelector('.rl-x')).toBeNull()
    await act(() => root.unmount())
  })
})
