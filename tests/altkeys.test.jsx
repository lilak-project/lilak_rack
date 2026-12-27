// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { useAltKeys, useFrameKeys, frameKeys } from '../racklist/altkeys.jsx'
import { useRackKeys, useFindKey, useToggleKey } from '../racklist/hooks.js'
import { useEditorPanes, colInUse, LEFT, RIGHT, FULL } from '../racklist/panes.jsx'

vi.mock('lilak-ui/icons.jsx', () => ({ default: () => null }))

globalThis.IS_REACT_ACT_ENVIRONMENT = true
// jsdom lays nothing out: everything in the page counts as seen.
Element.prototype.getClientRects = function rects() { return [1] }
Element.prototype.scrollBy = () => {}

let P, opened, tab, pct, root, host, redraw
const press = async (code, o = {}) => {
  const e = new KeyboardEvent('keydown', { key: code.replace(/^Key/, '').toLowerCase(), code, altKey: true, bubbles: true, cancelable: true, ...o })
  await act(async () => { (document.activeElement || document.body).dispatchEvent(e); await new Promise((r) => { setTimeout(r, 5) }) })
  await act(async () => redraw?.())
  return e.defaultPrevented
}
const IDS = ['a', 'b', 'c']
function Page({ keys = {} }) {
  const panes = useEditorPanes()
  P = panes
  const showList = !panes.showing || (panes.cols.length < 2 && !panes.full)
  useRackKeys({ onNew: keys.onNew, onClose: () => { const c = panes.current(colInUse(panes)); if (c) panes.close(c.id) } })
  const sheet = useAltKeys({ panes, showList, tabs: [IDS, tab.now, (t) => { tab.now = t }], split: { pct: pct.now, setPct: (v) => { pct.now = v } }, onMenu: keys.onMenu, onFilter: () => {} })
  const pane = (c) => (
    <div key={c} className="rl-pane rl-epane" data-col={c} tabIndex={-1}>
      <input id={`f${c}1`} /><textarea id={`f${c}2`} />
    </div>)
  return (
    <div>
      <div className="rl-bar"><div className="rl-tabs">{IDS.map((t) => <span key={t} className={`rl-tab${tab.now === t ? ' on' : ''}`}><button type="button" className="rl-tabname" id={`t${t}`} /></span>)}</div></div>
      {showList && <div className="rl-pane"><div className="rl-tab-body"><div className="rl-row rl-head" />
        {[1, 2, 3].map((i) => <div key={i} id={`r${i}`} className="rl-row rl-hit" onContextMenu={(e) => { e.preventDefault(); opened.push(i) }} />)}
        <div id="r4" className="rl-row" onClick={() => opened.push(4)} /></div></div>}
      {panes.showing && panes.cols.map(pane)}
      {sheet}
    </div>)
}
const mount = async (keys) => {
  host = document.createElement('div'); document.body.append(host); root = createRoot(host)
  redraw = () => root.render(<Page keys={keys} />)
  await act(async () => redraw())
}
const at = () => document.querySelector('[data-at]')?.id
const open = (id, col) => act(async () => P.open({ id, label: id, col }))

beforeEach(() => { opened = []; tab = { now: 'a' }; pct = { now: 60 }; redraw = null })
afterEach(async () => { await act(async () => root.unmount()); host.remove() })

describe('the ⌥ keys', () => {
  it('go through the rows and open one, by its right button or, having none, its left', async () => {
    await mount()
    await press('Digit1')
    expect(at()).toMatch(/^r/)
    for (let i = 0; i < 4; i += 1) await press('KeyK')
    expect(at()).toBe('r1')
    await press('KeyJ')
    expect(at()).toBe('r2')
    await press('Enter')
    for (let i = 0; i < 3; i += 1) await press('KeyJ')
    await press('Enter')
    expect(opened).toEqual([2, 4])
  })

  it('open the marked row with a plain Enter too: the one last pressed, but not from a field or a button', async () => {
    await mount()
    const enter = (o) => press('Enter', { altKey: false, key: 'Enter', ...o })
    expect(await enter()).toBe(false)                             // none marked
    await act(async () => { document.getElementById('r3').dispatchEvent(new MouseEvent('mousedown', { bubbles: true })) })
    expect(at()).toBe('r3')
    expect(await enter()).toBe(true)
    await enter({ repeat: true }); await enter({ shiftKey: true })
    expect(opened).toEqual([3])
    const b = host.appendChild(document.createElement('button')); b.focus()
    expect(await enter()).toBe(false)                             // the button's own
    await press('KeyK')                                           // moving on takes the focus off the button
    await enter()
    expect(opened).toEqual([3, 2])
    await open('x', RIGHT)
    await press('Digit3'); expect(await enter()).toBe(false)      // in the editor's field
    expect(opened).toEqual([3, 2])
  })

  it("step the title bar's tabs from anywhere, and with H L while on them; Enter goes to the list", async () => {
    await mount()
    await press('Equal'); expect(tab.now).toBe('b')
    await press('Minus'); await press('Minus'); expect(tab.now).toBe('a')      // the first: no way round
    await press('Digit2'); expect(document.activeElement.className).toBe('rl-tabname')
    await press('KeyL'); await press('KeyL'); expect(tab.now).toBe('c')
    await press('KeyL'); expect(tab.now).toBe('c')
    await press('Enter', { altKey: false, key: 'Enter' })
    expect(document.activeElement).toBe(document.body)
    expect(at()).toBeTruthy()
  })

  it('go to the editors: 3 the only one or the left, 4 the right; J K along the fields, [ ] and H L along the tabs', async () => {
    await mount()
    await press('Digit3'); expect(document.activeElement).toBe(document.body)      // none open
    await open('x', RIGHT); await open('y', RIGHT)
    await press('Digit3'); expect(document.activeElement.id).toBe('f11')
    await press('KeyJ'); expect(document.activeElement.id).toBe('f12')
    await press('KeyK'); expect(document.activeElement.id).toBe('f11')
    await press('BracketRight'); expect(P.current(RIGHT).id).toBe('y')               // the last: no way round
    // The tabs change at once by these keys: the strip holds its motion for that change only.
    const strip = host.appendChild(document.createElement('div')); strip.className = 'rl-strip-tabs'
    const still = vi.spyOn(strip.classList, 'add')
    await press('BracketLeft'); expect(P.current(RIGHT).id).toBe('x')
    expect(still).toHaveBeenCalledWith('rl-strip-still')
    await new Promise((r) => setTimeout(r, 5)); expect(strip.className).toBe('rl-strip-tabs')
    strip.remove()
    await press('BracketLeft'); expect(P.current(RIGHT).id).toBe('x')
    await press('KeyL'); expect(P.current(RIGHT).id).toBe('y')
    await press('Digit8')                                                           // y to the left: both sides
    expect(P.cols).toEqual([LEFT, RIGHT])
    await press('Digit4'); expect(document.activeElement.closest('[data-col]').dataset.col).toBe('1')
    await press('Digit3'); expect(document.activeElement.closest('[data-col]').dataset.col).toBe('0')
    await press('Digit1'); expect(P.hidden).toBe(true)                              // the list was gone: it is back
    expect(P.count).toBe(2)
  })

  it('place the editor: half, 5/8, half; full and back', async () => {
    await mount()
    await open('x', RIGHT)
    await press('Digit9'); expect(pct.now).toBe(50)
    await press('Digit9'); expect(pct.now).toBe(37.5)            // the list's share; all there already: fast or not, only the width changes
    await press('Digit9', { repeat: true }); expect(pct.now).toBe(37.5)
    await press('Digit9'); expect(pct.now).toBe(50)
    await press('Digit8'); expect(P.cols).toEqual([LEFT]); expect(pct.now).toBe(50)
    await press('Digit8'); expect(pct.now).toBe(50)              // the first press brought it: the second, fast, leaves the width
    await press('Digit8'); expect(pct.now).toBe(62.5)
    await press('Digit0'); expect(P.cols).toEqual([FULL])
    await press('Digit0'); expect(P.cols).toEqual([LEFT])
  })

  it('bring every tab to a side when pressed twice fast, the tab in hand still showing; slowly, only the width changes', async () => {
    const now = vi.spyOn(Date, 'now')
    try {
      let t = 1e6
      now.mockImplementation(() => t)
      await mount()
      for (const id of ['x', 'y', 'z']) await open(id, RIGHT)
      await act(async () => P.pick(RIGHT, 'y'))
      await press('Digit8'); expect(P.inCol(LEFT).map((x) => x.id)).toEqual(['y'])
      t += 1000
      await press('Digit8'); expect(pct.now).toBe(62.5); expect(P.cols).toEqual([LEFT, RIGHT])
      t += 200
      await press('Digit8'); expect(P.cols).toEqual([LEFT]); expect(P.count).toBe(3)
      expect(P.current(LEFT).id).toBe('y'); expect(pct.now).toBe(62.5)
      t += 1000
      await press('Digit9'); t += 200; await press('Digit9')
      expect(P.cols).toEqual([RIGHT]); expect(P.current(RIGHT).id).toBe('y'); expect(pct.now).toBe(50)
    } finally { now.mockRestore() }
  })

  it('close with W and X from inside an editor, and then with the next one in hand; ⇧W closes them all', async () => {
    await mount()
    for (const id of ['x', 'y', 'z', 'w']) await open(id, RIGHT)
    await press('KeyX'); expect(P.count).toBe(4)          // not in an editor
    await press('Digit3')
    await press('KeyX'); await press('KeyW'); expect(P.count).toBe(2)
    await press('KeyW', { shiftKey: true }); expect(P.count).toBe(0)
  })

  it("closes one column's tabs, the left one's too, and leaves the other's", async () => {
    await mount()
    await open('x', LEFT); await open('y', RIGHT)
    await act(async () => P.leaveAll(LEFT))
    expect(P.tabs.map((t) => t.id)).toEqual(['y'])
  })

  it('leave AltGr (Ctrl+Alt) and unknown keys alone', async () => {
    const onMenu = vi.fn()
    await mount({ onMenu })
    expect(await press('KeyM', { ctrlKey: true })).toBe(false)
    expect(await press('KeyZ')).toBe(false)
    expect(onMenu).not.toHaveBeenCalled()
    expect(await press('KeyM')).toBe(true)
    expect(onMenu).toHaveBeenCalledTimes(1)
  })

  it('go into a framed rack page, but not into a frame that would keep the keys (a mail, a PDF)', async () => {
    await mount()
    await open('one', RIGHT)
    const pane = document.querySelector('.rl-epane'), fr = document.createElement('iframe')
    pane.append(fr)
    await press('Digit3'); expect(document.activeElement.id).toBe(`f${RIGHT}1`)
    await press('Digit1')
    fr.className = 'rl-frame'
    await press('Digit3'); expect(document.activeElement).toBe(fr)
  })

  it("work from inside a mail's body, and scroll it where the editor has no field", async () => {
    await mount()
    await open('one', RIGHT)
    const pane = document.querySelector('.rl-epane'), fr = document.createElement('iframe')
    pane.append(fr); pane.querySelectorAll('input, textarea').forEach((f) => { f.disabled = true })
    frameKeys(fr)
    const scrollBy = vi.fn(); fr.contentWindow.scrollBy = scrollBy
    fr.focus()
    const inside = async (code, o) => {
      const e = new KeyboardEvent('keydown', { key: 'x', code, altKey: true, bubbles: true, cancelable: true, ...o })
      await act(async () => { fr.contentDocument.body.dispatchEvent(e) })
      return e.defaultPrevented
    }
    expect(await inside('KeyJ')).toBe(true)
    expect(scrollBy).toHaveBeenCalledWith(0, 80)
    expect(await inside('KeyC', { altKey: false, metaKey: true })).toBe(false)
    expect(await inside('Space', { altKey: false })).toBe(false)          // the body scrolls by itself
    await inside('KeyW'); expect(P.count).toBe(0)
  })

  it('are on the list again when the service is come back to, whatever was open', async () => {
    await mount()
    await open('one', RIGHT)
    await press('Digit3'); await press('KeyJ')
    expect(document.activeElement.closest('.rl-epane')).toBeTruthy()
    const shown = (on) => window.dispatchEvent(new MessageEvent('message', { data: { type: 'lilak:shown', on }, origin: window.location.origin, source: window }))
    shown(true); expect(document.activeElement.closest('.rl-epane')).toBeTruthy()      // it never went
    shown(false); shown(true)
    await press('KeyJ'); expect(at()).toBe('r1')
    await press('KeyJ'); expect(at()).toBe('r2')
  })

  it('list themselves on ⌥/, and do nothing else while the list is up', async () => {
    await mount()
    await press('Slash')
    const d = document.querySelector('dialog.rl-keys')
    expect(d.textContent).toContain('⌥ J  K')
    d.setAttribute('open', '')                                   // jsdom has no showModal
    await press('Equal'); expect(tab.now).toBe('a')
    await press('Slash'); expect(document.querySelector('dialog.rl-keys')).toBe(null)
  })
})

describe('the keys that had a ⌘', () => {
  it('answer to ⌥ as well: N, F, A, whatever letter a Mac makes of it', async () => {
    const onNew = vi.fn(), all = vi.fn(), ref = { current: null }
    const K = () => { useRackKeys({ onNew }); useFindKey(ref); useToggleKey(all); useFrameKeys(); return <input id="find" ref={ref} /> }
    host = document.createElement('div'); document.body.append(host); root = createRoot(host)
    await act(async () => root.render(<K />))
    await press('KeyN', { key: '˜' }); await press('KeyA', { key: 'å' }); await press('KeyF', { key: 'ƒ' })
    expect(onNew).toHaveBeenCalledTimes(1)
    expect(all).toHaveBeenCalledTimes(1)
    expect(document.activeElement.id).toBe('find')
    ref.current.blur()
    expect(await press('KeyF', { altKey: false, metaKey: true, key: 'f' })).toBe(false)      // the browser's own find
    expect(document.activeElement.id).not.toBe('find')
  })
})
