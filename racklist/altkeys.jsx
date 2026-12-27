import './strings.js'
import { useEffect, useRef, useState } from 'react'
import { FULL, LEFT, RIGHT, colInUse } from './panes.jsx'
import { altKey } from './hooks.js'
import { onShownAgain } from './portal.js'
import { tr } from 'lilak-ui/i18n.jsx'
import { RackX } from './iconbutton.jsx'

/**
 * The ⌥ (Alt) keys of a rack service that move about it. The page takes them before an editor or
 * the browser does, by the key's place (`e.code`: on a Mac ⌥J types a letter of its own). What
 * saves, finds, picks, closes or makes is ⌥ with a letter too, in hooks.js and bar.jsx beside its ⌘ key.
 *
 *   ⌥1 the list   ⌥2 the title bar's tabs (Enter: to the list)   ⌥3 ⌥4 the editors, left and right
 *   ⌥J ⌥K down, up   ⌥H ⌥L left, right — in whichever of those you are:
 *       list      rows · the table sideways (a calendar: a week · a month; choosing a filter: values · columns)
 *       tabs      — · the tab before, after
 *       editor    its fields · the tab before, after
 *   Enter, ⌥ or not, does on the row marked what a right click does; a row pressed is the one marked
 *
 * Where you are is where the focus is; with the focus nowhere, what was pressed or asked for last.
 * Come back to from another service, it is the list (⌥3 goes back to the field left).
 * It works on the page as drawn (.rl-row, .rl-epane, .rl-cal), so a service wires nothing but `o`:
 *
 *   const sheet = useAltKeys({ panes, split, findRef, showList, tabs: [ids, active, set], onMenu, … })
 *   … {sheet}                        // the list of keys (⌥/), when it is open
 */
const seen = (n) => !!n && n.getClientRects().length > 0
const listPane = () => [...document.querySelectorAll('.rl-pane:not(.rl-epane)')].find(seen)
const paneOf = (c) => document.querySelector(`.rl-epane[data-col="${c}"]`)
const tabButton = () => document.querySelector('.rl-bar .rl-tab.on .rl-tabname') || document.querySelector('.rl-bar .rl-tabname')
/** The rows a key moves through: the list's, or, while a filter is chosen, the values on offer. */
const rowsOf = (pane) => [...(pane?.querySelectorAll('.rl-tab-body .rl-row:not(.rl-head, .rl-skel *, [inert] *)') || [])].filter(seen)
const FIELDS = 'input:not([type=hidden], [type=file]), textarea, select, [contenteditable=true]'
const fieldsOf = (root) => [...root.querySelectorAll(FIELDS)].filter((f) => !f.disabled && seen(f) && !f.closest('.rl-strip')
  && !f.parentElement.closest('[contenteditable=true]'))

/** What a frame shows, where this page may reach into it. */
const docOf = (f) => { try { return f.contentDocument } catch { return null } }

/** The field before or after the one being typed in; with no field at all, the page scrolls. */
function fieldStep(root, d) {
  const fs = fieldsOf(root)
  const doc = !fs.length && [...root.querySelectorAll('iframe:not(.rl-frame)')].find((f) => seen(f) && docOf(f))
  if (doc) { doc.contentWindow.scrollBy(0, d * 80); return }
  if (!fs.length) { (root.querySelector('.rl-acts + .rl-rec:last-child') || root.querySelector('.rl-edit, .rl-tab-body'))?.scrollBy(0, d * 80); return }
  const i = fs.findIndex((f) => f.contains(document.activeElement))
  fs[i < 0 ? (d > 0 ? 0 : fs.length - 1) : i + d]?.focus()
}

/** The same key pressed in another window of this service: a page framed in this one, or the one framing it. */
function relay(e, target, win) {
  const ev = new win.KeyboardEvent('keydown', { key: e.key, code: e.code, altKey: true, shiftKey: e.shiftKey, repeat: e.repeat, bubbles: true, cancelable: true })
  ev.rackRelay = true
  return !target.dispatchEvent(ev)
}

/** A frame that runs no script of its own (a mail's body): the keys pressed in it, this page's too. Once a load:
 *  <iframe sandbox="allow-same-origin …" onLoad={(e) => frameKeys(e.currentTarget)}>. ⌘ and Ctrl stay the browser's. */
export function frameKeys(frame) {
  docOf(frame)?.addEventListener('keydown', (e) => {
    if (e.metaKey || e.ctrlKey) return
    const ev = new KeyboardEvent('keydown', { key: e.key, code: e.code, altKey: e.altKey, shiftKey: e.shiftKey, repeat: e.repeat, bubbles: true, cancelable: true })
    if (!frame.dispatchEvent(ev)) e.preventDefault()
  })
}

const TWICE = 350          // ms: ⌥8 ⌥8 or ⌥9 ⌥9 within it is one double press
const STEP = { KeyJ: 1, KeyK: -1, KeyL: 1, KeyH: -1 }
const LIST_KEYS = ['KeyJ', 'KeyK', 'KeyH', 'KeyL', 'Enter', 'KeyG']

export function useAltKeys(o) {
  const fns = useRef(o)
  fns.current = o
  const at = useRef('list')          // list, tabs or edit: for when the focus says nothing
  const byKey = useRef(false)        // the last thing done was a key: a closed tab hands the focus on
  const lastRow = useRef(0)
  const lastField = useRef(new WeakMap())
  const lastPlace = useRef({})
  const [sheet, setSheet] = useState(false)

  useEffect(() => {
    const after = (fn) => setTimeout(fn, 0)        // once what was just set has been drawn
    const flash = (el) => {
      document.querySelectorAll('[data-zone]').forEach((x) => x.removeAttribute('data-zone'))
      if (!el) return
      el.setAttribute('data-zone', '')
      setTimeout(() => el.removeAttribute('data-zone'), 900)
    }
    const zone = () => {
      const el = document.activeElement, { panes, showList } = fns.current
      if (el?.closest?.('.rl-epane')) return 'edit'
      if (el?.closest?.('.rl-bar .rl-tabs')) return 'tabs'
      if (!panes.showing || listPane()?.contains(el)) return 'list'
      return showList ? at.current : 'edit'
    }

    // ── the list ──
    const mark = (row, i, still = false) => {
      document.querySelectorAll('.rl-row[data-at]').forEach((r) => r.removeAttribute('data-at'))
      if (!row) return
      row.setAttribute('data-at', '')
      lastRow.current = i
      if (still) return
      // The list alone is scrolled: scrollIntoView moves every box round it that can.
      const values = row.closest('.rl-fpick > div')
      const box = values || row.closest('.rl-tab-body')
      const b = box.getBoundingClientRect(), r = row.getBoundingClientRect()
      const top = b.top + (values ? 0 : box.querySelector('.rl-head')?.offsetHeight || 0)
      if (r.top < top) box.scrollTop -= top - r.top
      else if (r.bottom > b.bottom) box.scrollTop += r.bottom - b.bottom
    }
    const marked = (rows) => rows.findIndex((r) => r.hasAttribute('data-at'))
    const rowStep = (d) => {
      const rows = rowsOf(listPane())
      if (!rows.length) return
      document.activeElement?.blur?.()                  // out of the find box, off a button: Enter is the row's now
      let i = marked(rows)
      if (i >= 0) i += d
      else if (lastRow.current) i = lastRow.current     // the one marked is gone: the one now in its place
      else {                                            // none yet: the first in sight
        const box = rows[0].closest('.rl-tab-body')
        const top = box.getBoundingClientRect().top + (box.querySelector('.rl-head')?.offsetHeight || 0)
        i = rows.findIndex((r) => r.getBoundingClientRect().top > top - 2)
      }
      i = Math.max(0, Math.min(rows.length - 1, i))
      mark(rows[i], i)
    }
    const openRow = () => {
      const row = rowsOf(listPane()).find((r) => r.hasAttribute('data-at'))
      if (!row) return
      // A row opens with the right button; one that has nothing there (a mail, a filter's value), with the left.
      if (row.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true }))) row.click()
    }
    const sideways = (d) => {
      const pane = listPane()
      const step = pane?.querySelector(`.rl-cal [data-rk="${d > 0 ? 'next' : 'prev'}"]`)
      if (step) { step.click(); return }
      const cols = [...(pane?.querySelectorAll('.rl-facet') || [])]
      if (cols.length) {
        const i = cols.findIndex((c) => c.classList.contains('on'))
        const c = cols[i < 0 ? (d > 0 ? 0 : cols.length - 1) : i + d]
        lastRow.current = 0
        c?.click()
        return
      }
      pane?.querySelector('.rl-tab-body')?.scrollBy(d * 120, 0)
    }
    const downUp = (d) => {
      const cal = listPane()?.querySelector('.rl-cal-body, .rl-tl')
      if (cal) cal.scrollBy(0, d * (cal.querySelector('[data-week]')?.offsetHeight || 120))
      else rowStep(d)
    }
    const toList = () => {
      if (!fns.current.showList) fns.current.panes.setHidden(true)     // the eye on the bar brings the editors back
      at.current = 'list'
      after(() => {
        document.activeElement?.blur?.()
        window.focus()
        const rows = rowsOf(listPane())
        if (rows.length && marked(rows) < 0) rowStep(0)
        flash(listPane())
      })
    }

    // ── the title bar's tabs ──
    const tabStep = (d) => {
      const [ids, on, set] = fns.current.tabs
      const i = ids.indexOf(on), to = ids[i < 0 ? 0 : i + d]
      if (!to) return                     // the first, the last: it stops there
      const stay = zone() === 'tabs'
      lastRow.current = 0
      set(to)
      if (stay) after(() => tabButton()?.focus())
    }

    // ── the editors ──
    const enter = (c, field) => {
      at.current = 'edit'
      if (c !== FULL) fns.current.panes.setCol(c)
      after(() => {
        const pane = paneOf(c)
        if (!pane) return
        const frame = pane.querySelector('iframe.rl-frame')     // a rack page hands its keys back; a mail's body or a PDF would keep them
        const was = lastField.current.get(pane)
        const to = field && (frame || (was?.isConnected && seen(was) ? was : fieldsOf(pane)[0]))
        ;(to || pane).focus({ preventScroll: !to })
        flash(pane)
      })
    }
    const toEditor = (n) => {
      const { panes } = fns.current
      if (!panes.count) { fns.current.say?.(tr('rk_keys_no_editor')); return }
      panes.setHidden(false)
      enter(panes.cols[n] ?? panes.cols[0], true)
    }
    const editStep = (d) => {
      const { panes } = fns.current
      if (!panes.showing) return
      const c = colInUse(panes), mine = panes.inCol(c)
      const i = mine.findIndex((t) => t.id === panes.current(c)?.id)
      if (!mine[i + d]) return            // the first, the last: it stops there, not round to the other end
      const stay = zone() === 'edit'
      // At once, without the folding motion (rack.css): the key may be held down.
      const strips = document.querySelectorAll('.rl-strip-tabs')
      strips.forEach((s) => s.classList.add('rl-strip-still'))
      panes.pick(c, mine[i + d].id)
      after(() => strips.forEach((s) => { void s.offsetWidth; s.classList.remove('rl-strip-still') }))
      if (stay) enter(c, false)
    }
    /** The tab in hand to a side, half the width; there already, 5/8, and half again. Pressed twice fast, every
     *  tab comes to that side, the width as the first press left it. FULL (always every tab): there and back. */
    const place = (side) => {
      const { panes, split } = fns.current
      const cur = panes.count && panes.current(colInUse(panes))
      if (!cur) return
      const was = panes.showing
      panes.setHidden(false)
      if (side === FULL) {
        const back = panes.full && was
        if (back) panes.setFull(false); else panes.dock(cur.id, FULL)
        enter(back ? cur.col : FULL, false)
        return
      }
      const twice = lastPlace.current.side === side && Date.now() - lastPlace.current.t < TWICE
      const bring = twice && lastPlace.current.apart         // all there before the first press: the second is an "again"
      lastPlace.current = twice ? {} : { side, t: Date.now(), apart: panes.full || panes.tabs.some((t) => t.col !== side) }
      if (bring) { panes.dockAll(side); enter(side, false); return }
      const here = was && !panes.full && cur.col === side
      const share = side === LEFT ? split.pct : 100 - split.pct
      const w = here && Math.abs(share - 50) < 2 ? 62.5 : 50
      if (!here) panes.dock(cur.id, side)
      split.setPct(side === LEFT ? w : 100 - w)
      enter(side, false)
    }

    const act = (e) => {
      const f = fns.current
      if (altKey(e, 'KeyG', true)) return f.onFilterClear
      if (altKey(e, 'KeyW', true)) return () => f.panes.leaveAll()
      if (e.shiftKey) return null
      const z = zone(), d = STEP[e.code]
      switch (e.code) {
        case 'KeyJ': case 'KeyK':
          return z === 'edit' ? () => { const c = colInUse(f.panes); const p = paneOf(c); if (p) fieldStep(p, d) }
            : z === 'tabs' ? toList : () => downUp(d)
        case 'KeyH': case 'KeyL': return () => (z === 'edit' ? editStep(d) : z === 'tabs' ? tabStep(d) : sideways(d))
        case 'Enter': return z === 'tabs' ? toList : z === 'list' ? openRow : null
        case 'KeyG': return f.onFilter
        case 'KeyM': return f.onMenu
        case 'KeyT': { const b = listPane()?.querySelector('.rl-cal [data-rk="today"]'); return b && (() => b.click()) }
        case 'Slash': return () => setSheet((s) => !s)
        case 'Digit1': return toList
        case 'Digit2': return () => { at.current = 'tabs'; tabButton()?.focus() }
        case 'Digit3': return () => toEditor(0)
        case 'Digit4': return () => toEditor(1)
        case 'Digit8': return () => place(LEFT)
        case 'Digit9': return () => place(RIGHT)
        case 'Digit0': return () => place(FULL)
        case 'Minus': return () => tabStep(-1)
        case 'Equal': return () => tabStep(1)
        case 'BracketLeft': return () => editStep(-1)
        case 'BracketRight': return () => editStep(1)
        default: return null
      }
    }
    const key = (e) => {
      const f = fns.current
      if (!e.altKey) {
        // On the tabs the plain keys do as well: Enter goes to the list, ← → along them.
        if (e.metaKey || e.ctrlKey || e.shiftKey) return
        const el = document.activeElement
        if (!el?.closest?.('.rl-bar .rl-tabname')) {
          // Enter with the focus on nothing that has a use for it: the marked row's.
          if (e.key !== 'Enter' || e.repeat || e.isComposing || zone() !== 'list') return
          if (el && el !== document.body && !el.matches('.rl-row input[type=checkbox]')) return
          if (document.querySelector('dialog[open], [role=dialog], .nt-show')) return
          const inside = f.frame?.()
          if (!inside && marked(rowsOf(listPane())) < 0) return
          e.preventDefault()
          e.stopPropagation()
          byKey.current = true
          if (inside) relay(e, inside.document.activeElement || inside.document.body, inside); else openRow()
          return
        }
        const go = { Enter: toList, ArrowLeft: () => tabStep(-1), ArrowRight: () => tabStep(1) }[e.key]
        if (go) { e.preventDefault(); e.stopPropagation(); byKey.current = true; go() }
        return
      }
      if (e.metaKey || e.ctrlKey) return
      if (e.code !== 'Slash' && document.querySelector('.rl-keys[open]')) return
      // A bare list framed in another service has rows and a filter; the rest is that page's (useFrameKeys).
      if (f.bare && !LIST_KEYS.includes(e.code)) return
      // A tab that is another service's list: its keys go to the page inside.
      const inside = !e.rackRelay && LIST_KEYS.includes(e.code) && zone() === 'list' && f.frame?.()
      if (e.repeat && /^Digit[089]$/.test(e.code)) { e.preventDefault(); return }     // held down is one press
      const go = inside ? () => relay(e, inside.document.activeElement || inside.document.body, inside) : act(e)
      if (!go) return
      e.preventDefault()
      e.stopPropagation()
      byKey.current = true
      go()
    }
    const press = (e) => {
      byKey.current = false
      at.current = e.target.closest?.('.rl-epane') ? 'edit' : 'list'
      const row = at.current === 'list' && e.target.closest?.('.rl-row')
      const i = row ? rowsOf(listPane()).indexOf(row) : -1
      if (i >= 0) mark(row, i, true)
    }
    const focused = (e) => { const p = e.target.closest?.('.rl-epane'); if (p && e.target.matches(FIELDS)) lastField.current.set(p, e.target) }
    window.addEventListener('keydown', key, true)
    window.addEventListener('mousedown', press, true)
    window.addEventListener('focusin', focused, true)
    const off = onShownAgain(() => {
      if (!fns.current.showList) return                 // the editor is all there is
      at.current = 'list'
      const el = document.activeElement
      if (el?.closest?.('.rl-epane')) el.blur()
    })
    return () => {
      off()
      window.removeEventListener('keydown', key, true)
      window.removeEventListener('mousedown', press, true)
      window.removeEventListener('focusin', focused, true)
    }
  }, [])

  // An editor closed by its key takes the focus with it: the next one there has it, or the list.
  const { panes } = o
  useEffect(() => { lastRow.current = 0 }, [o.tabs?.[1]])
  const now = panes.showing ? panes.cols.map((c) => panes.current(c)?.id).join() : ''
  useEffect(() => {
    if (!byKey.current || at.current !== 'edit' || document.activeElement !== document.body) return
    const c = now && colInUse(panes)
    if (now) paneOf(c)?.focus({ preventScroll: true })
    else at.current = 'list'
  }, [now])   // eslint-disable-line react-hooks/exhaustive-deps

  return sheet && <KeySheet o={o} onClose={() => setSheet(false)} />
}

// Keys this page's own frame answers in place of a page framed in it (a record's editor, a bare list).
const UP = new Set([...LIST_KEYS, 'KeyN', 'KeyA', 'KeyW', 'KeyX', 'KeyM', 'KeyT', 'Slash', 'Minus', 'Equal', 'BracketLeft', 'BracketRight',
  'Digit0', 'Digit1', 'Digit2', 'Digit3', 'Digit4', 'Digit8', 'Digit9'])

/** In a page framed in another rack service: ⌥J ⌥K go through its fields, and what else that
 *  service answers is handed to it. */
export function useFrameKeys(on = true) {
  useEffect(() => {
    if (!on) return undefined
    const key = (e) => {
      if (!e.altKey || e.metaKey || e.ctrlKey || e.defaultPrevented || e.rackRelay) return
      if (altKey(e, 'KeyJ') || altKey(e, 'KeyK')) { e.preventDefault(); fieldStep(document.body, STEP[e.code]); return }
      if (!UP.has(e.code) || window.parent === window) return
      try {
        if (window.parent.__rackPage && relay(e, window.frameElement, window.parent)) e.preventDefault()
      } catch { /* framed by another origin */ }
    }
    window.addEventListener('keydown', key)
    return () => window.removeEventListener('keydown', key)
  }, [on])
}

/** Every key, in one list: [⌥ and …, the older key that still does it, what it does, what a page must have for it]. */
const SHEET = [
  ['rk_keys_go', [
    ['1', '', 'rk_keys_to_list'], ['2', '', 'rk_keys_to_tabs'], ['3', '', 'rk_keys_to_edit'], ['4', '', 'rk_keys_to_edit2'],
    ['J  K', '', 'rk_keys_down_up'], ['H  L', '', 'rk_keys_left_right'], ['Enter', 'Enter', 'rk_keys_open'],
    ['-  =', '', 'rk_keys_tabs'], ['[  ]', '', 'rk_keys_etabs'], ['T', '', 'rk_keys_today', 'calendar'],
  ]],
  ['rk_keys_do', [
    ['N', 'n', 'rk_keys_new'], ['F', '', 'rk_keys_find'], ['A', '⌘Enter', 'rk_keys_all', 'picks'], ['S', '⌘S', 'rk_keys_save'],
    ['G', '', 'rk_keys_filter', 'onFilter'], ['⇧ G', '', 'rk_keys_filter_off', 'onFilter'],
    ['M', '', 'rk_keys_menu'], ['R', '⌘R', 'rk_keys_reload'], ['/', '', 'rk_keys_this'],
  ]],
  ['rk_keys_place', [
    ['8', '', 'rk_keys_left'], ['9', '', 'rk_keys_right'], ['0', '', 'rk_keys_full'],
    ['W  X', '', 'rk_keys_close'], ['⇧ W', '', 'rk_keys_close_all'],
  ]],
]

function KeySheet({ o, onClose }) {
  const box = useRef(null)
  useEffect(() => { box.current?.showModal?.() }, [])
  return (
    <dialog ref={box} className="rl-keys" aria-label={tr('rk_keys')} onClose={onClose}
      onKeyDown={(e) => { if (e.key === 'Escape') e.stopPropagation() }}
      onClick={(e) => { if (e.target === box.current) onClose() }}>
      <div>
        <header><b>{tr('rk_keys')}</b><span>{tr('rk_keys_alt')}</span>
          <RackX title={tr('rk_close')} aria-label={tr('rk_close')} onClick={onClose} /></header>
        {SHEET.map(([title, rows]) => (
          <section key={title}>
            <h3>{tr(title)}</h3>
            <dl>{rows.filter(([, , , need]) => !need || o[need]).map(([k, was, what]) => (
              <div key={k}><dt><kbd>⌥ {k}</kbd></dt><dd>{tr(what)}{was && <span>{was}</span>}</dd></div>
            ))}</dl>
          </section>
        ))}
      </div>
    </dialog>
  )
}
