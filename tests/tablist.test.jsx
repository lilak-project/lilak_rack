import { describe, expect, it, vi } from 'vitest'
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { RackPaneStrip, LEFT } from '../racklist/panes.jsx'

globalThis.IS_REACT_ACT_ENVIRONMENT = true
// The kit's icons bring the kit's own React copy; the strip's buttons need none here.
vi.mock('lilak-ui/icons.jsx', () => ({ default: () => null }))
globalThis.ResizeObserver ??= class { observe() {} disconnect() {} unobserve() {} }

const tabs = [1, 2, 3].map((i) => ({ id: `item:${i}`, kind: 'item', who: `${i}`, label: `tab ${i}`, col: LEFT }))
const panes = { inCol: () => tabs, current: () => tabs[0], full: false, hidden: false, pick() {}, leave() {},
  dock() {}, dockAll() {}, setFull() {}, setHidden() {}, leaveAll() {} }

describe('the strip: one tab open, the others folded', () => {
  const mount = async (p) => {
    const pane = document.body.appendChild(document.createElement('div')), root = createRoot(pane)
    await act(async () => root.render(<RackPaneStrip panes={{ ...panes, ...p }} col={LEFT} />))
    const strip = pane.querySelector('.rl-strip-tabs')
    return { pane, root, strip, t: [...strip.querySelectorAll('.rl-tab')], folded: () => strip.classList.contains('rl-strip-fold') }
  }
  const move = (el, d = 1) => act(async () => {
    const e = new MouseEvent('pointermove', { bubbles: true })
    Object.defineProperties(e, { movementX: { value: d }, movementY: { value: 0 } })
    el.dispatchEvent(e)
  })
  const click = (el, detail = 1) => act(async () => el.dispatchEvent(new MouseEvent('click', { bubbles: true, detail })))

  it('unfolds them all when the pointer rests on any, the open one too, until it goes off the strip', async () => {
    vi.useFakeTimers()
    try {
      const { root, strip, t, folded } = await mount()
      const wait = (ms) => act(async () => { vi.advanceTimersByTime(ms) })
      const off = () => act(async () => strip.dispatchEvent(new MouseEvent('pointerout', { bubbles: true, relatedTarget: document.body })))
      await move(t[1], 0); await wait(300); expect(folded()).toBe(true)      // a tab slid under a still pointer
      await move(t[1]); await wait(200); await move(t[2]); expect(folded()).toBe(true)
      await wait(50); expect(folded()).toBe(false)
      await off(); await wait(200); expect(folded()).toBe(false)      // it folds as late as it unfolded
      await move(t[0]); await wait(300); expect(folded()).toBe(false)     // back in time
      await off(); await wait(250); expect(folded()).toBe(true)
      await move(t[0]); await off(); await wait(300); expect(folded()).toBe(true)      // gone before it was time
      await move(t[0]); await wait(250); expect(folded()).toBe(false)
      await act(() => root.unmount())
    } finally { vi.useRealTimers() }
  })
  it('folds nothing while every name fits', async () => {
    const width = vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get')
    const rect = vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function () {
      const i = [...(this.parentElement?.children ?? [])].indexOf(this)
      return { left: i * 100, right: i * 100 + 100, width: 100 }
    })
    try {
      for (const [W, fold] of [[300, false], [299, true]]) {
        width.mockReturnValue(W)
        const { root, strip, t, folded } = await mount()
        expect(folded()).toBe(fold)
        await move(t[1]); await act(async () => { await new Promise((r) => setTimeout(r, 270)) })
        expect(folded()).toBe(false)
        await act(async () => { strip.dispatchEvent(new MouseEvent('pointerout', { bubbles: true, relatedTarget: document.body })); await new Promise((r) => setTimeout(r, 270)) })
        expect(folded()).toBe(fold)
        await act(() => root.unmount())
      }
    } finally { width.mockRestore(); rect.mockRestore() }
  })
  it('keeps the open tab in place, or at the end away from the pointer', async () => {
    // 200px of strip, five tabs: folded 13px and the third 100px; unfolded 100px each.
    const five = [1, 2, 3, 4, 5].map((i) => ({ id: i, label: `t${i}`, col: LEFT }))
    for (const [on, x] of [[2, 26], [1, 100], [3, 0], ['list button', 100]]) {
      const { pane, root, strip, t, folded } = await mount({ inCol: () => five, current: () => five[2] })
      const el = strip.firstElementChild
      Object.defineProperty(el, 'clientWidth', { value: 200 })
      Object.defineProperty(el, 'scrollWidth', { get: () => (folded() ? 200 : 500) })
      let left = 0
      Object.defineProperty(el, 'scrollLeft', { get: () => left, set: (v) => { left = Math.max(0, v) } })
      el.getBoundingClientRect = () => ({ left: 0, width: 200 })
      t[2].getBoundingClientRect = () => ({ left: (folded() ? 26 : 200) - left, width: 100 })
      // The place it had is read once the tabs are unfolding: they start from where they were.
      let first = true
      const now = t[2].getBoundingClientRect
      t[2].getBoundingClientRect = () => { if (first && !folded()) { first = false; return { left: 26, width: 100 } } return now() }
      await move(t[on] || pane.querySelector('.rl-pane-all')); await act(async () => { await new Promise((r) => setTimeout(r, 270)) })
      await new Promise((r) => setTimeout(r, 300))      // its own frames, once React has drawn it
      expect(folded()).toBe(false)
      expect(now().left).toBe(x)
      await act(() => root.unmount())
    }
  })
  it('a double-click on a folded tab closes nothing; × × in a row still does', async () => {
    const did = []
    const { root, t } = await mount({ pick: (c, id) => did.push(id), leave: (id) => did.push(`x ${id}`) })
    await click(t[1].querySelector('.rl-tabname')); await click(t[2].querySelector('.rl-x'), 2)
    expect(did).toEqual(['item:2'])
    await click(t[2].querySelector('.rl-x')); await click(t[2].querySelector('.rl-x'), 2)
    expect(did).toEqual(['item:2', 'x item:3', 'x item:3'])
    await act(() => root.unmount())
  })
  it('the first button gives each tab a line in the strip, and back', async () => {
    const { pane, root, strip, t } = await mount()
    expect(pane.querySelectorAll('.rl-pane-btn').length).toBe(1)      // the column's own buttons come with the list
    await move(t[1]); await act(async () => { await new Promise((r) => setTimeout(r, 270)) })
    // Pressed as they fold again: no fold is left on the lines.
    await act(async () => {
      strip.dispatchEvent(new MouseEvent('pointerout', { bubbles: true, relatedTarget: document.body }))
      pane.querySelector('.rl-pane-all').click()
    })
    await act(async () => { await new Promise((r) => setTimeout(r, 270)) })
    expect(strip.className).toBe('rl-strip-tabs rl-strip-list')
    expect(pane.querySelectorAll('.rl-pane-btn').length).toBe(6)
    await click(pane.querySelector('.rl-pane-all')); expect(strip.className).toContain('rl-strip-fold')
    expect(pane.querySelectorAll('.rl-pane-btn').length).toBe(1)
    await act(() => root.unmount())
  })
})
