import { describe, expect, it, vi } from 'vitest'
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { RackPaneStrip, LEFT } from '../racklist/panes.jsx'

// #46: the tab list shares the pane with the record (the pane's --rl-tablist, which
// moves the record over) and its right edge is dragged; it never lies over the record.
globalThis.IS_REACT_ACT_ENVIRONMENT = true
// The kit's icons bring the kit's own React copy; the strip's buttons need none here.
vi.mock('lilak-ui/icons.jsx', () => ({ default: () => null }))
// jsdom here has no working localStorage: a plain one, for the width it remembers.
const mem = new Map()
Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: {
  getItem: (k) => (mem.has(k) ? mem.get(k) : null), setItem: (k, v) => mem.set(k, String(v)),
  removeItem: (k) => mem.delete(k), clear: () => mem.clear() } })
globalThis.ResizeObserver ??= class { observe() {} disconnect() {} unobserve() {} }

const tabs = [1, 2, 3].map((i) => ({ id: `item:${i}`, kind: 'item', who: `${i}`, label: `tab ${i}`, col: LEFT }))
const panes = { inCol: () => tabs, current: () => tabs[0], full: false, hidden: false, pick() {}, leave() {},
  dock() {}, dockAll() {}, setFull() {}, setHidden() {}, leaveAll() {} }

describe('tab list width', () => {
  it('opens at 180px, drags wider, is remembered, double-click goes back', async () => {
    localStorage.clear()
    const pane = document.createElement('div')
    pane.className = 'rl-epane'
    document.body.appendChild(pane)
    Object.defineProperty(pane, 'clientWidth', { value: 900 })
    const root = createRoot(pane)
    await act(async () => root.render(<RackPaneStrip panes={panes} col={LEFT} />))
    await act(async () => pane.querySelector('.rl-pane-all').click())
    expect(pane.style.getPropertyValue('--rl-tablist')).toBe('180px')
    const grip = pane.querySelector('.rl-tablist-grip')
    const ev = (t, x) => new MouseEvent(t, { bubbles: true, clientX: x })
    await act(async () => {
      grip.dispatchEvent(ev('pointerdown', 100))
      window.dispatchEvent(ev('pointermove', 160))
      window.dispatchEvent(ev('pointerup', 160))
    })
    expect(pane.style.getPropertyValue('--rl-tablist')).toBe('240px')
    expect(JSON.parse(localStorage.getItem('rk.tablist.w'))).toBe(240)
    await act(async () => { window.dispatchEvent(ev('pointermove', 2000)) })   // let go: no more moving
    expect(pane.style.getPropertyValue('--rl-tablist')).toBe('240px')
    await act(async () => grip.dispatchEvent(new MouseEvent('dblclick', { bubbles: true })))
    expect(pane.style.getPropertyValue('--rl-tablist')).toBe('180px')
    await act(async () => pane.querySelector('.rl-pane-all').click())   // closed: the record takes the pane back
    expect(pane.style.getPropertyValue('--rl-tablist')).toBe('')
    await act(() => root.unmount())
  })
})
