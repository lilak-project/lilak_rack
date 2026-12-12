// @vitest-environment jsdom
import { describe, it, expect, vi } from 'vitest'
import { createElement } from 'react'
import { createRoot } from 'react-dom/client'
import { act } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { useRackKeys } from '../racklist/hooks.js'
import { RackSkeleton } from '../racklist/table.jsx'

globalThis.IS_REACT_ACT_ENVIRONMENT = true

describe('the close key (#43)', () => {
  it('is ⌥W with the focus in an editor tab; ⌘X is cut and ⌘W the browser\'s', () => {
    const onClose = vi.fn()
    const host = document.createElement('div')
    host.innerHTML = '<div class="rl-epane"><textarea id="in"></textarea></div><input id="out">'
    document.body.append(host)
    const root = createRoot(document.createElement('div'))
    function K() { useRackKeys({ onClose }); return null }
    act(() => root.render(createElement(K)))
    const press = (id, key, mods = { metaKey: true }) => {
      document.getElementById(id).focus()
      const e = new KeyboardEvent('keydown', { key, code: `Key${key.toUpperCase()}`, ...mods, bubbles: true, cancelable: true })
      window.dispatchEvent(e)
      return e.defaultPrevented
    }
    expect(press('in', 'x')).toBe(false)           // ⌘X is cut
    expect(press('in', 'w')).toBe(false)           // ⌘W is the browser's
    expect(onClose).not.toHaveBeenCalled()
    const alt = { altKey: true }
    expect(press('out', '∑', alt)).toBe(false)     // the list, not an editor
    expect(onClose).not.toHaveBeenCalled()
    // ⌥W on a Mac: the key says '∑', its place says KeyW.
    document.getElementById('in').focus()
    const e = new KeyboardEvent('keydown', { key: '∑', code: 'KeyW', altKey: true, bubbles: true, cancelable: true })
    window.dispatchEvent(e)
    expect(e.defaultPrevented).toBe(true)
    expect(onClose).toHaveBeenCalledTimes(1)
    act(() => root.unmount())
  })
})

describe('the table before its rows (#37)', () => {
  it('draws no bar where a checkbox, a number or a star will be', () => {
    const cols = [{ k: 'chk', w: 26 }, { k: 'fav', w: 26 }, { k: 'num', w: 30 }, { k: 'title', w: 200, label: 't' }]
    const html = renderToStaticMarkup(createElement(RackSkeleton, { cols, rows: 1 }))
    expect(html.match(/rl-skel-bar/g)).toHaveLength(1)
  })
})
