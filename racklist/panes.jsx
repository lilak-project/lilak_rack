import './strings.js'
import { createContext, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { RackTabs } from './table.jsx'
import { load, save } from './portal.js'
import { tr } from 'lilak-ui/i18n.jsx'
import KitIcon from 'lilak-ui/icons.jsx'
import { IC, IC_BIG } from './iconsize.js'

/**
 * The editors beside the list: some docked LEFT of it, some RIGHT, or all of
 * them FULL — the list gives up its width and every tab shares one column.
 * With both sides in use the two columns take the whole width, the list hidden.
 *
 * A record you are fixing is not one of the lists, so it has its own tabs. The
 * side a tab is on is the tab's own business (`col`: 0 left, 1 right), so the
 * arrangement is one array and the columns are drawn from it; `full` is the
 * whole screen's.
 *
 * Give it a storage key and the arrangement outlives the page: a record you
 * were in the middle of is still open when you come back from another service
 * in the portal, which unmounts this one. Pass nothing and nothing is kept.
 *
 *   const panes = useEditorPanes(projectKey('rm', 'panes'))
 *   panes.open({ id, label, … })      // whatever the service's tab is
 *   panes.cols.map((c) => …)          // 0 (left of the list) and/or 1 (right);
 *                                     // FULL: the one column FULL, every tab in it
 */
export const LEFT = 0
export const RIGHT = 1
export const FULL = 'full'
const V = 2       // the stored shape: before it, col 0 was the first column right of the list

/** Which tab a column shows once `id` leaves it: what it was showing, or if that
 *  is the one leaving, the tab whose link opened it (`from`), the nearest to its left, or else to its right. */
export function shownAfter(list, was, id) {
  const shown = list.find((x) => x.id === was) || list[list.length - 1]
  if (shown?.id !== id) return shown?.id ?? null
  if (shown?.from && shown.from !== id && list.some((x) => x.id === shown.from)) return shown.from
  const i = list.indexOf(shown)
  return (list[i - 1] || list[i + 1])?.id ?? null
}

/** The column being worked in, for a key that acts on "this" tab (⌥W): where
 *  the focus is, else the one last pressed, else the first. It was always the
 *  first — with an editor on each side of the list, ⌥W in the right one
 *  closed the left one's tab. */
export function colInUse(panes, el = document.activeElement) {
  const at = el?.closest?.('.rl-epane')?.dataset.col
  return panes.cols.find((c) => String(c) === at) ?? (panes.cols.includes(panes.col) ? panes.col : panes.cols[0])
}

/** The tabs closed, the last one last, to open again (RackReopen): the editors' and the title bar's
 *  (`at: 'list'`) in one line, the last CLOSED_MAX. Each is what its service opens it by, never what was
 *  typed in it — so not a draft, nor a job over many records (bulk, merge, move), nor a pick or a mail being written. */
export const CLOSED_MAX = 9
const PASSING = ['many', 'merge', 'move', 'browse', 'write']
export function rememberClosed(closed, t, at) {
  if (!t || PASSING.includes(t.kind) || ('who' in t && !t.who && t.kind !== 'view')) return closed
  const { seed, fresh, mount, from, ...tab } = t
  return [...closed.filter((x) => x.at !== at || x.tab.id !== t.id), { at, tab }].slice(-CLOSED_MAX)
}

export function useEditorPanes(key) {
  const was = useMemo(() => {
    const w = (key ? load(key, null) : null) || {}
    // From before the sides: every tab was right of the list.
    return w.v === V ? w : { ...w, tabs: (w.tabs || []).map((t) => ({ ...t, col: RIGHT })),
      active: w.active ? { [RIGHT]: Object.values(w.active).filter(Boolean).at(-1) || null } : {}, col: RIGHT }
  }, [key])
  const [tabs, setTabs] = useState(was.tabs || [])   // [{ …service's own, col }]
  const [active, setActive] = useState(was.active || {})  // { col: id }, and { full: id }
  const [col, setCol] = useState(was.col ?? RIGHT)    // where a new record opens
  const [full, setFull] = useState(!!was.full)       // every tab in one column, the list gone
  const [hidden, setHidden] = useState(!!was.hidden)  // out of sight, still open
  const [closed, setClosed] = useState((was.closed || []).slice(-CLOSED_MAX))
  useEffect(() => {
    if (key) save(key, { v: V, tabs, active, col, full, hidden, closed })
  }, [key, tabs, active, col, full, hidden, closed])

  // `t.col` (LEFT, RIGHT): a new tab asks for that side (the browsing tab, beside the one that opened it).
  // `t.from`: the tab whose link opens this one, new or open already — closing it goes back there.
  const open = useCallback((t) => {
    setHidden(false)
    setTabs((ts) => {
      const had = ts.find((x) => x.id === t.id)
      const to = had ? had.col : (t.col === LEFT || t.col === RIGHT ? t.col : col)
      setActive((a) => ({ ...a, [to]: t.id, [FULL]: t.id }))
      return !had ? [...ts, { ...t, col: to }] : t.from ? ts.map((x) => (x === had ? { ...x, from: t.from } : x)) : ts
    })
  }, [col])

  const close = useCallback((id) => {
    setTabs((ts) => {
      const gone = ts.find((x) => x.id === id)
      const left = ts.filter((x) => x.id !== id)
      if (gone) {
        setClosed((c) => rememberClosed(c, gone, 'edit'))
        const mine = left.filter((x) => x.col === gone.col)
        setActive((a) => ({ ...a, [gone.col]: shownAfter(ts.filter((x) => x.col === gone.col), a[gone.col], id),
          [FULL]: shownAfter(ts, a[FULL], id) }))
        if (!mine.length) setCol(left.length ? left[left.length - 1].col : RIGHT)
        if (!left.length) setFull(false)
      }
      return left
    })
  }, [])

  const closeAll = useCallback(() => {
    setTabs((ts) => { setClosed((c) => ts.reduce((all, t) => rememberClosed(all, t, 'edit'), c)); return [] })
    setActive({}); setCol(RIGHT); setFull(false)
  }, [])

  // Closing by hand (×, close all, ⌥W): an open editor says first whether it
  // could save (`guard`). One that could not stays, and in sight, saying why.
  const guards = useRef({})
  const guard = useCallback((id, fn) => {
    if (fn) guards.current[id] = fn
    else delete guards.current[id]
  }, [])
  const leave = useCallback(async (id) => {
    if (!guards.current[id] || await guards.current[id]()) close(id)
    else setHidden(false)
  }, [close])
  /** A step along a flow: `t` takes tab `id`'s place (or, open already, is
   *  shown and `id` goes) — once `id` has saved what it had. */
  const step = useCallback(async (id, t) => {
    if (id !== t.id && guards.current[id] && !await guards.current[id]()) return
    setTabs((ts) => {
      const old = ts.find((x) => x.id === id)
      if (!old) return ts
      const had = ts.find((x) => x.id === t.id)
      const to = had ? had.col : old.col
      setActive((a) => ({ ...a, [to]: t.id, [FULL]: t.id }))
      if (had && had !== old) return ts.filter((x) => x !== old).map((x) => (x === had ? { ...x, ...t, col: x.col } : x))
      return ts.map((x) => (x === old ? { from: old.from, ...t, col: old.col } : x.from === id ? { ...x, from: t.id } : x))
    })
  }, [])
  /** Every editor, or one column's. */
  const leaveAll = useCallback(async (c) => {
    for (const t of tabs.filter((x) => c == null || full || x.col === c)) await leave(t.id)
  }, [tabs, leave, full])

  /** This record to a side of the list (LEFT, RIGHT) — out of FULL, if the
   *  screen was — or every record FULL. */
  const dock = useCallback((id, side) => {
    if (side === FULL) { setActive((a) => ({ ...a, [FULL]: id })); setFull(true); return }
    setFull(false)
    setTabs((ts) => {
      const t = ts.find((x) => x.id === id)
      if (!t || t.col === side) return ts
      setActive((a) => ({ ...a, [side]: id, [t.col]: shownAfter(ts.filter((x) => x.col === t.col), a[t.col], id) }))
      return ts.map((x) => (x.id === id ? { ...x, col: side } : x))
    })
    setActive((a) => ({ ...a, [side]: id }))
    setCol(side)
  }, [])

  /** Every record to one side, the one already showing there still showing. */
  const dockAll = useCallback((side) => {
    setFull(false)
    setTabs((ts) => ts.map((x) => ({ ...x, col: side })))
    setCol(side)
  }, [])

  /** A tab for something the service no longer has cannot be shown. */
  const keep = useCallback((alive) => setTabs((ts) => (ts.every(alive) ? ts : ts.filter(alive))), [])

  const cols = useMemo(() => (full && tabs.length ? [FULL]
    : [...new Set(tabs.map((t) => t.col))].sort((a, b) => a - b)), [tabs, full])
  const inCol = useCallback((c) => (c === FULL ? tabs : tabs.filter((t) => t.col === c)), [tabs])
  const current = useCallback((c) => {
    const mine = inCol(c)
    return mine.find((t) => t.id === active[c]) || mine[mine.length - 1] || null
  }, [inCol, active])

  return {
    tabs, cols, open, close, closeAll, guard, leave, leaveAll, step, dock, dockAll, keep, inCol, current, col, setCol,
    pick: (c, id) => setActive((a) => ({ ...a, [c]: id })),
    full, setFull, hidden, setHidden, count: tabs.length, showing: tabs.length > 0 && !hidden,
    closed, setClosed,
  }
}

/** The second press of a double-click belongs to the double. Left to itself it
 *  moves another tab, or, the first press having taken this column away, lands
 *  on whatever stands there now (a sort header). */
function swallowNextClick() {
  const eat = (e) => e.stopPropagation()
  window.addEventListener('click', eat, { capture: true, once: true })
  setTimeout(() => window.removeEventListener('click', eat, true), 500)
}

/** The rack's bar and strip icons are Phosphor's (lilak-ui icons), a little larger than
 *  the hand-drawn ones they replaced; each still sits in the same box. */
/** The tabs of the pane an editor stands in — { tabs: [{ id, label, color? }], active, pick(id),
 *  leave?(id) } — for what inside that editor lists them: the toolbox's tabs tab (#40). A
 *  record framed alone (?solo=) has one tab and no leave; with no provider at all the
 *  toolbox lists just the record it belongs to. */
export const PaneTabs = createContext(null)

/** The three places an editor can be: half of a square (its left, mirrored, or its
 *  right), or the whole of it in dashes. */
const Where = ({ side }) => (side === FULL
  ? <KitIcon name="rectangle-dashed" size={IC} />
  : <KitIcon name="square-half" size={IC} mirrored={side === LEFT} />)
/** The eye; struck through while the editors are out of sight. */
const EyeIcon = ({ shut }) => <KitIcon name={shut ? 'eye-slash' : 'eye'} size={IC} />
/** For the title bar while the editors are out of sight: their strips went with
 *  them, so this is the way back. The number is how many; they stay open,
 *  half-typed text and all, and opening a record brings them back too. Shown,
 *  the eye is on each strip (RackPaneStrip). */
export function RackPaneTools({ panes }) {
  return (
    <button type="button" className="rl-bar-ic on" aria-pressed
      title={tr("rk_show_editors", panes.count)} onClick={() => panes.setHidden(false)}>
      <EyeIcon shut />
      <span className="rl-bar-ic-n">{panes.count}</span>
    </button>
  )
}

/** The title bar's first button: opens the tabs closed, the last one first, a press each. `closed`: the ones
 *  that can still be opened ({ at, tab }, panes.closed less those open again or gone); the number is how many. */
export function RackReopen({ panes, closed, name, openList }) {
  const last = closed[closed.length - 1]
  const back = () => {
    panes.setClosed((c) => c.filter((x) => x !== last))
    if (last.at === 'list') openList(last.tab)
    else panes.open(last.tab)
  }
  const title = last ? tr('rk_reopen_tab', name?.(last.tab) || last.tab.label) : tr('rk_reopen_none')
  return (
    <button type="button" className="rl-bar-ic rl-bar-back" disabled={!last} title={title} aria-label={title} onClick={back}>
      <KitIcon name="file-clock" size={IC_BIG} /><span>{closed.length}</span>
    </button>
  )
}

/** Close them all: the cards with an × (lilak-ui cards-x). */
export const CloseAllIcon = () => <KitIcon name="cards-x" size={IC} />
/** Show the column's tabs as a list down the left (Phosphor rows, filled). */
export const AllTabsIcon = () => <KitIcon name="rows" weight="fill" size={IC} />

/** A row of tabs that stays one row and scrolls, until it is asked to show them
 *  all; any press outside `box` folds it again, but for the button that asks
 *  from elsewhere (`data-spread`). `over`: there are more than fit.
 *  `active` is scrolled into view; `again` is anything else that redraws them. */
export function useTabSpread(box, count, active, again) {
  const [all, setAll] = useState(false)
  const [over, setOver] = useState(false)
  useEffect(() => {
    const el = box.current?.querySelector('.rl-tabs')
    if (!el || all) return undefined
    const read = () => setOver(el.scrollWidth > el.clientWidth)
    read()
    const seen = new ResizeObserver(read)
    seen.observe(el)
    return () => seen.disconnect()
  }, [box, count, all, again])
  useEffect(() => {
    // The strip scrolled by hand, and only the strip: `scrollIntoView` moves
    // every box round it that can scroll, and moved the editor pane sideways
    // under the menu (rack.css .rl-epane).
    const tab = all ? null : box.current?.querySelector('.rl-tab.on')   // not `!all && …`: `false?.closest` throws
    const strip = tab?.closest('.rl-tabs')
    if (!tab || !strip) return
    const t = tab.getBoundingClientRect(), r = strip.getBoundingClientRect()
    if (t.left < r.left) strip.scrollLeft -= r.left - t.left
    else if (t.right > r.right) strip.scrollLeft += t.right - r.right
  }, [box, active, all, again])
  useEffect(() => {
    if (!all) return undefined
    const off = () => setAll(false)
    const press = (e) => { if (!box.current?.contains(e.target) && !e.target.closest?.('[data-spread]')) off() }
    document.addEventListener('mousedown', press, true)
    window.addEventListener('blur', off)
    return () => {
      document.removeEventListener('mousedown', press, true)
      window.removeEventListener('blur', off)
    }
  }, [box, all])
  return { all, setAll, over }
}

/**
 * One editor column's strip: its tabs, and where the record shown is.
 *
 *   ◧  left of the list    ▣  every tab, the whole width    ◨  right of the list
 *
 * The one it is in is filled; pressing another moves it there (FULL takes
 * every tab; a side, pressed in FULL, takes this one there and the rest back
 * to theirs). Double-clicking a side takes every tab there; double-clicking the
 * tabs is FULL and back.
 *
 * The tabs keep to one row, all with their names as long as those fit (`fits`). When they do not,
 * only the one open shows its name; the others are folded to half
 * a button's width, numbered from the left. The pointer resting on any of them (PEEK) unfolds
 * them all until it has been off the strip as long; so does the button at the left end, as a tab left of the open one. Too many to fit, they scroll, and the open one starts
 * where the pointer says: on it, it stays where it is; on one to its left, it is pushed to the
 * right end at most; to its right, to the left end. The button at the left end gives every tab a line of
 * its own below the buttons' row, the strip growing down, until it is pressed again.
 */
const PEEK = 250          // ms
const UNFOLD = 140        // ms, as rack.css .rl-strip-tabs .rl-tab
export function RackPaneStrip({ panes, col, name }) {
  const cur = panes.current(col)
  const at = panes.full ? FULL : cur?.col
  // A tab's name is a READING of the record, not a copy taken when it opened:
  // a record renamed while it is open — a note whose title is typed after the
  // file was made — said `Untitled` on its tab until it was closed and opened
  // again. `name` answers for the ones it knows; the rest keep what they have.
  const tabs = panes.inCol(col).map((t) => {
    const now = name?.(t)
    return now && now !== t.label ? { ...t, label: now } : t
  })
  const box = useRef(null)
  // Which tab was showing when a press began (for the double-click below).
  const was = useRef(null)
  const [list, setList] = useState(false)       // a line for each tab
  const [grown, setGrown] = useState(0)          // the open tab has its full width: into sight again
  const { over } = useTabSpread(box, tabs.length, cur?.id, `${panes.hidden} ${grown}`)
  const [open, setOpen] = useState(false)       // every tab unfolded
  const [fits, setFits] = useState(false)       // there is room for every name: nothing folds
  const names = tabs.map((t) => t.label).join('\n')
  useLayoutEffect(() => {
    const strip = box.current?.querySelector('.rl-strip-tabs'), el = strip?.firstElementChild
    if (!el || list) return undefined
    // Read off the row as it is unfolded, unmoving.
    const read = () => {
      const W = el.clientWidth, t = el.querySelectorAll('.rl-tab')
      if (!W || !t.length) return            // not on the screen
      const folded = strip.classList.contains('rl-strip-fold'), still = strip.classList.contains('rl-strip-still')
      strip.classList.add('rl-strip-still')
      strip.classList.remove('rl-strip-fold')
      const all = t[t.length - 1].getBoundingClientRect().right - t[0].getBoundingClientRect().left
      strip.classList.toggle('rl-strip-fold', folded)
      void el.offsetWidth
      strip.classList.toggle('rl-strip-still', still)
      setFits(all <= W + .5)
    }
    read()
    const seen = new ResizeObserver(read)
    seen.observe(el)
    let live = true
    document.fonts?.ready.then(() => { if (live) read() })
    return () => { live = false; seen.disconnect() }
  }, [names, list, panes.hidden])
  const rest = useRef({ timer: 0, side: 0 })    // side: the tab the pointer is on is left (-1) or right (1) of the open one, or it (0)
  const restOn = (e) => {
    if (list) return
    if (open) { clearTimeout(rest.current.timer); return }   // back before it folded
    const tab = e.target.closest('.rl-tab, .rl-pane-all'), on = box.current.querySelector('.rl-tab.on')   // the list's button stands left of them all
    if (!tab) { clearTimeout(rest.current.timer); rest.current.timer = 0; return }
    if (e.movementX === 0 && e.movementY === 0) return       // a tab slid under a pointer that stands still
    rest.current.side = !on || tab === on ? 0 : tab.compareDocumentPosition(on) & Node.DOCUMENT_POSITION_FOLLOWING ? -1 : 1
    rest.current.timer ||= setTimeout(() => setOpen(true), PEEK)
  }
  const restOff = () => {
    clearTimeout(rest.current.timer)
    rest.current.timer = open ? setTimeout(() => { rest.current.timer = 0; setOpen(false) }, PEEK) : 0
  }
  // While they unfold, and fold again, the scroll goes with them frame by frame, so the open tab goes straight
  // from the place it has (x0) to the one it will have (x1) — read off the row as it will be, unmoving, first.
  const shown = useRef(false)
  useLayoutEffect(() => {
    const strip = box.current?.querySelector('.rl-strip-tabs'), el = strip?.firstElementChild
    if (!el || shown.current === open) return undefined
    shown.current = open
    if (list || fits) return undefined      // a line each, or room for all: nothing folds
    const at = () => {
      const t = el.querySelector('.rl-tab.on')?.getBoundingClientRect(), left = el.scrollLeft
      return t ? { x: t.left - el.getBoundingClientRect().left + left, w: t.width, left } : { x: 0, w: 0, left }
    }
    // How far it may scroll (rack.css): past its last tab too, for one that is to stay where it is.
    const room = (px) => el.style.setProperty('--rl-room', `${px}px`)
    const was = at(), x0 = was.x - was.left, W = el.clientWidth
    room(0)
    strip.classList.add('rl-strip-still')
    const end = at(), max = Math.max(0, el.scrollWidth - W), in_ = (s) => Math.max(0, Math.min(max, s))
    strip.classList.toggle('rl-strip-fold', open)
    at()
    strip.classList.remove('rl-strip-still')
    strip.classList.toggle('rl-strip-fold', !open)
    const { side } = rest.current
    const s1 = !open || !max ? in_(end.x - x0) : side < 0 ? in_(end.x + end.w - W) : side > 0 ? in_(end.x) : Math.max(0, end.x - x0)
    const x1 = end.x - s1, from = performance.now()
    let frame
    const keep = () => {
      const p = Math.min(1, (performance.now() - from) / UNFOLD), done = p === 1 && performance.now() - from > UNFOLD + 40
      const s = done ? s1 : Math.max(0, at().x - (x0 + (x1 - x0) * p * (2 - p)))
      room(done && s <= max ? 0 : s + W)
      el.scrollLeft = s
      if (!done) frame = requestAnimationFrame(keep)
    }
    keep()
    return () => cancelAnimationFrame(frame)
  }, [open])
  // A line each: only the strip's height moves, down and back up; the tabs are in their places at once.
  const lines = useRef({ move: null })
  const slide = (el, from, to) => el.animate?.({ height: [`${from}px`, `${to}px`], overflow: ['hidden', 'hidden'] },
    { duration: window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ? 0 : 160, easing: 'ease', fill: 'forwards' })
  const toLines = () => {
    const el = box.current.querySelector('.rl-tabs'), l = lines.current
    if (!list) { setList(true); return }
    if (l.shutting) return
    const from = el.offsetHeight
    l.move?.cancel()
    l.move = slide(el, from, 0)
    const shut = () => { l.shutting = false; setList(false); setGrown((n) => n + 1) }
    if (l.move) { l.shutting = true; l.move.onfinish = shut } else shut()
  }
  useLayoutEffect(() => {
    const strip = box.current?.querySelector('.rl-strip-tabs'), el = strip?.firstElementChild, l = lines.current
    l.move?.cancel()
    if (!el || !list) return
    strip.classList.add('rl-strip-still')          // no unfolding or folding sideways
    const to = el.offsetHeight
    strip.classList.remove('rl-strip-still')
    l.move = slide(el, 0, to)
    if (l.move) l.move.onfinish = () => l.move.cancel()
  }, [list])
  // The second press of a double-click falls where the first one's tab was: on another by now, or its ×.
  const moved = useRef(false)
  const listBtn = cur && (
    <span className="rl-where rl-where-all" onPointerMove={restOn} onPointerLeave={restOff}>
      <button type="button" className={`rl-btn rl-pane-btn rl-pane-all${list ? ' on' : ''}`} disabled={!list && !over && tabs.length < 2}
        aria-expanded={list} title={tr(list ? "rk_tabs_list_close" : "rk_tabs_list")} onClick={toLines}>
        <AllTabsIcon />
        <span className="rl-bar-ic-n">{tabs.length}</span>
      </button>
    </span>
  )
  const where = cur && (
        <span className="rl-where">
          {[[LEFT, tr("rk_dock_left")], [FULL, tr("rk_full_width")], [RIGHT, tr("rk_dock_right")]].map(([side, title]) => (
            <button key={side} type="button" className={`rl-btn rl-pane-btn${at === side ? ' on' : ''}`} title={title}
              onClick={() => {
                if (side !== FULL) swallowNextClick()
                if (side === FULL && panes.full) panes.setFull(false)
                else panes.dock(cur.id, side)
              }}
              onDoubleClick={side === FULL ? undefined : () => panes.dockAll(side)}>
              <Where side={side} />
            </button>
          ))}
          <button type="button" className="rl-btn rl-pane-btn" title={tr("rk_hide_editors")} onClick={() => panes.setHidden(true)}>
            <EyeIcon />
          </button>
          <button type="button" className="rl-btn rl-pane-btn" title={tr("rk_close_col_hint")} onClick={() => panes.leaveAll(col)}>
            <CloseAllIcon />
          </button>
        </span>
  )
  return (
    <div className="rl-strip" ref={box}>
      {/* The buttons come before the tabs: spread out, the tabs flow round them
          and take the whole width from the second row on (rack.css). Side by
          side, `order` puts them back at the right. */}
      {listBtn}
      {list && <span className="rl-strip-name">{tr("rk_tabs_title")}</span>}
      {where}
      {/* Two presses anywhere on the strip go full width and back — on a tab
          too, where the first of the two has already moved to that tab. That
          move is undone rather than forbidden: a double-click asked about the
          WIDTH, and it should not cost you the record you were reading. */}
      <div className={`rl-strip-tabs${list ? ' rl-strip-list' : open || fits ? '' : ' rl-strip-fold'}`} title={tr("rk_dbl_full_width")}
        onPointerDown={(e) => { if (e.detail <= 1) was.current = cur?.id }}
        onPointerMove={restOn} onPointerLeave={restOff}
        onWheel={(e) => { if (!list && Math.abs(e.deltaY) > Math.abs(e.deltaX)) e.currentTarget.firstElementChild.scrollLeft += e.deltaY }}
        onTransitionEnd={(e) => { if (!open && e.target.matches('.rl-tab.on')) setGrown((n) => n + 1) }}
        onClickCapture={(e) => { if (e.detail > 1 && moved.current) e.stopPropagation(); else moved.current = false }}
        onDoubleClick={() => {
          if (was.current && was.current !== panes.current(col)?.id) panes.pick(col, was.current)
          panes.setFull(!panes.full)
        }}>
        <RackTabs tabs={tabs} active={cur?.id} opened icon={list && 'browser'}
          onPick={(id) => { moved.current = !open && !fits && !list && id !== cur?.id; panes.pick(col, id) }} onClose={panes.leave} />
      </div>
    </div>
  )
}

/** Where the panes stand around the list: the LEFT column before it, the RIGHT
 *  (or FULL) one after it. And where the resize handle goes: beside the list
 *  (one side), or between the two (both sides, the list hidden). None while the
 *  editors are not shown. */
export function paneLayout(panes, showList, showEdit = true) {
  const left = panes.cols.filter((c) => c === LEFT)
  const right = panes.cols.filter((c) => c !== LEFT)
  // Without the list, editors on both sides still share a border to drag: `mid`.
  const handle = !showEdit ? null : !showList ? (left.length && right.length ? 'mid' : null)
    : left.length ? 'left' : right.length ? 'right' : null
  return { left, right, handle }
}

/** The styles and handle for that layout: { left, list, right } styles and the
 *  handle to put { before, after } the list. */
export function paneStyles(lay, split) {
  if (lay.handle === 'left') return { left: split.leftStyle, list: split.rightStyle, before: split.handleProps }
  if (lay.handle === 'mid') return { left: split.leftStyle, right: split.rightStyle, before: split.handleProps }
  if (lay.handle === 'right') return { list: split.leftStyle, right: split.rightStyle, after: split.handleProps }
  return {}
}
