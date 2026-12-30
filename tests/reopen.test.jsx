import { describe, expect, it, vi } from 'vitest'
import { act, createElement } from 'react'
import { createRoot } from 'react-dom/client'

vi.mock('lilak-ui/icons.jsx', () => ({ default: () => null }))
import { CLOSED_MAX, RackReopen, rememberClosed, useEditorPanes } from '../racklist/panes.jsx'

globalThis.IS_REACT_ACT_ENVIRONMENT = true
const item = (id) => ({ id: `item:${id}`, kind: 'item', who: id, label: id })

describe('the tabs closed, to open again', () => {
  it('keeps the last ones, each once, and nothing that was only typed', () => {
    let c = []
    for (let i = 0; i < CLOSED_MAX + 3; i += 1) c = rememberClosed(c, item(i), 'edit')
    expect(c).toHaveLength(CLOSED_MAX)
    c = rememberClosed(c, item(5), 'edit')
    expect(c).toHaveLength(CLOSED_MAX)
    expect(c.at(-1).tab.who).toBe(5)
    expect(rememberClosed(c, { id: 'item:new', kind: 'item', who: null }, 'edit')).toBe(c)
    expect(rememberClosed(c, { id: 'many', kind: 'many', ids: [1] }, 'edit')).toBe(c)
    expect(rememberClosed([], { ...item(1), seed: {}, fresh: true }, 'edit')[0].tab).toEqual(item(1))
  })
  it('a press opens the last one closed, on its side, and the number goes down', () => {
    let p
    const listed = []
    const App = () => { p = useEditorPanes(null); return createElement(RackReopen, { panes: p, closed: p.closed, openList: (t) => listed.push(t.id) }) }
    const box = document.body.appendChild(document.createElement('div'))
    const root = createRoot(box)
    act(() => root.render(createElement(App)))
    const b = box.querySelector('button')
    expect(b.disabled).toBe(true)
    act(() => { p.open({ ...item('a'), col: 0 }); p.open(item('b')) })
    act(() => p.close('item:a'))
    act(() => p.setClosed((c) => rememberClosed(c, { id: 'tag:x', kind: 'items', label: 'x' }, 'list')))
    act(() => p.closeAll())
    expect(b.textContent).toContain('(3)')
    act(() => b.click())
    expect(p.tabs.map((t) => t.who)).toEqual(['b'])
    act(() => b.click())
    expect(listed).toEqual(['tag:x'])
    act(() => b.click())
    expect(p.tabs.find((t) => t.who === 'a').col).toBe(0)
    expect(b.textContent).toContain('(0)')
    expect(b.disabled).toBe(true)
    act(() => root.unmount())
  })
  it('a tab opened by a link goes back to where the link was, stepped or not, and forgets it once closed', () => {
    let p
    const App = () => { p = useEditorPanes(null); return null }
    const root = createRoot(document.createElement('div'))
    act(() => root.render(createElement(App)))
    act(() => { for (const x of ['a', 'b', 'c']) p.open(item(x)) })
    act(() => p.open({ ...item('d'), from: 'item:a' }))
    act(() => p.close('item:d'))
    expect(p.current(1).who).toBe('a')
    expect(p.closed.at(-1).tab).toEqual({ ...item('d'), col: 1 })
    act(() => p.open({ ...item('c'), from: 'item:a' }))           // open already
    act(() => { p.step('item:a', item('a2')) })
    act(() => p.pick(1, 'item:c'))
    act(() => p.close('item:c'))
    expect(p.current(1).who).toBe('a2')
    act(() => root.unmount())
  })
})
