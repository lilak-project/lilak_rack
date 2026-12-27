import './strings.js'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { load, save } from './portal.js'
import { tr } from 'lilak-ui/i18n.jsx'

/** Column widths, dragged by the edge and remembered per project. `prefix`
 *  separates two tables in one service (the records and their classes). */
/** What a column is known by in a dragged order: its key, or `id` where the key is only a slot
 *  (runboard's columns read from its document), so taking one out does not shift the others. */
export const colId = (c) => c.id || c.k
/** `cols` in the order they were dragged to. One the order does not name (new, or hidden when
 *  it was made) comes after the column declared before it; the fixed ones keep their ends. */
export function placeCols(cols, order) {
  if (!order?.length) return cols
  const free = cols.filter((c) => !c.fix)
  const out = order.map((id) => free.find((c) => colId(c) === id)).filter(Boolean)
  free.forEach((c, i) => { if (!out.includes(c)) out.splice(i ? out.indexOf(free[i - 1]) + 1 : 0, 0, c) })
  const lead = cols.findIndex((c) => !c.fix)
  return [...cols.filter((c, i) => c.fix && i < lead), ...out, ...cols.filter((c, i) => c.fix && i > lead)]
}
/** The order after `id` is dropped before `to` (null: at the end); `shown`: the ids on screen, as they
 *  stand. What the order names and the screen does not (another tab's columns) stays in it. */
export function moveCol(order, shown, id, to) {
  const all = [...(order || [])]
  shown.forEach((k, i) => { if (!all.includes(k)) all.splice(i ? all.indexOf(shown[i - 1]) + 1 : 0, 0, k) })
  if (to === id) return all
  const rest = all.filter((k) => k !== id)
  rest.splice(to == null ? rest.length : rest.indexOf(to), 0, id)
  return rest
}

/** Widths and order, kept in this browser per `key`. `drag(prefix)` is a table's `onDrag`: called, it
 *  drags an edge; its `.move` drops a column elsewhere, so every table that has the one has the other. */
export function useColumnWidths(key, allCols) {
  const [widths, setWidths] = useState(() => load(key, {}))
  useEffect(() => { save(key, widths) }, [key, widths])
  // `min` comes from the table, which holds the column being dragged: a tab of
  // a service's own has columns this hook was never given.
  const drag = useCallback((prefix) => Object.assign((k, startX, startW, min) => {
    const move = (e) => {
      const col = allCols.find((c) => c.k === k)
      const w = Math.max(min ?? col?.min ?? 34, Math.round(startW + (e.clientX - startX)))
      setWidths((s) => ({ ...s, [prefix + k]: w }))
    }
    const up = () => {
      window.removeEventListener('mousemove', move)
      window.removeEventListener('mouseup', up)
      document.body.classList.remove('rl-resizing')
    }
    document.body.classList.add('rl-resizing')
    window.addEventListener('mousemove', move)
    window.addEventListener('mouseup', up)
  }, { move: (shown, id, to) => setWidths((s) => ({ ...s, [`${prefix}:order`]: moveCol(s[`${prefix}:order`], shown, id, to) })) }), [allCols])
  /** Columns in their order, at their current width, minus the ones this window is too narrow
   *  for (a column leaves rather than the table scrolling sideways). */
  const sized = useCallback((cols, vw, prefix = '') => placeCols(cols, widths[`${prefix}:order`])
    .filter((c) => !(c.drop && vw < c.drop))
    .map((c) => ({ ...c, w: widths[prefix + c.k] ?? c.w })), [widths])
  return { widths, drag, sized }
}

/** The window's width, for the columns that leave and the pane that splits. */
export function useViewportWidth() {
  const [vw, setVw] = useState(() => (typeof window === 'undefined' ? 1400 : window.innerWidth))
  useEffect(() => {
    const on = () => setVw(window.innerWidth)
    window.addEventListener('resize', on)
    return () => window.removeEventListener('resize', on)
  }, [])
  return vw
}

/** Click picks one; shift-click picks everything between it and the last one.
 *  `rows` is what is on screen, so a range never crosses a hidden row. */
export function useSelection(rows) {
  const [picked, setPicked] = useState(() => new Set())
  const lastHit = useRef(null)
  const hit = useCallback((i, shift) => {
    const from = shift && lastHit.current != null ? lastHit.current : i
    const [lo, hi] = from <= i ? [from, i] : [i, from]
    const span = rows.slice(lo, hi + 1).map((r) => r.id)
    // The row you started from decides: shift-click extends a selection, and a
    // plain click on a picked row unpicks it.
    const turningOn = shift ? true : !picked.has(rows[i].id)
    setPicked((s) => {
      const n = new Set(s)
      span.forEach((id) => (turningOn ? n.add(id) : n.delete(id)))
      return n
    })
    if (!shift) lastHit.current = i
  }, [rows, picked])
  const all = rows.length > 0 && rows.every((r) => picked.has(r.id))
  const some = rows.some((r) => picked.has(r.id))
  const toggleAll = useCallback(() => setPicked((s) => {
    const n = new Set(s)
    rows.forEach((r) => (all ? n.delete(r.id) : n.add(r.id)))
    return n
  }), [rows, all])
  const clear = useCallback(() => { setPicked(new Set()); lastHit.current = null }, [])
  return { picked, setPicked, hit, all, some, toggleAll, clear }
}

/** Ctrl+key inside an editor that keeps Ctrl for itself (`data-ctrl-keys`:
 *  note's vim — Ctrl+F pages, Ctrl+R redoes, Ctrl+V picks a block): not the
 *  page's shortcut. ⌘ stays the page's. */
export const ctrlTaken = (e) => e.ctrlKey && !e.metaKey && !!e.target?.closest?.('[data-ctrl-keys]')

/** ⌥ (Alt) with the key at `code` — by its place: on a Mac ⌥N types a letter of its own. Not
 *  Ctrl+Alt, which is how a European keyboard's AltGr arrives. */
export const altKey = (e, code, shift = false) => e.code === code && e.altKey && !e.metaKey && !e.ctrlKey && !!e.shiftKey === shift

/** ⌥F: the table's own search. ⌘F / Ctrl+F is left to the browser's find. */
export function useFindKey(ref) {
  useEffect(() => {
    const on = (e) => {
      if (altKey(e, 'KeyF')) {
        e.preventDefault()
        ref.current?.focus()
        ref.current?.select()
      }
    }
    window.addEventListener('keydown', on)
    return () => window.removeEventListener('keydown', on)
  }, [ref])
}

/** ⌥A, or ⌘Enter / Ctrl+Enter, toggles every row now on screen. It is the one thing a
 *  keyboard is wanted for here — search, then take all of it — and the modifier
 *  is what keeps a stray Enter from selecting a hundred rows. It fires wherever
 *  the focus is, including inside the search field you just typed in. */
export function useToggleKey(toggleAll) {
  const fn = useRef(toggleAll)
  fn.current = toggleAll
  useEffect(() => {
    const on = (e) => {
      if (!altKey(e, 'KeyA') && (e.key !== 'Enter' || !(e.metaKey || e.ctrlKey) || ctrlTaken(e))) return
      e.preventDefault()
      fn.current?.()
    }
    window.addEventListener('keydown', on)
    return () => window.removeEventListener('keydown', on)
  }, [])
}

/** One line of status, and it clears itself. */
export function useNote(ms = 4000) {
  const [note, setNote] = useState('')
  useEffect(() => {
    if (!note) return
    const t = setTimeout(() => setNote(''), ms)
    return () => clearTimeout(t)
  }, [note, ms])
  return [note, setNote]
}

/** How this project was left: the tabs you opened, which one you were on, the
 *  sort and the applied filter. Read once — a starting point, not a live store.
 *  Picking mode and the drawers are not states you come back to. */
export function useViewState(key) {
  const first = useMemo(() => (typeof localStorage === 'undefined' ? {} : load(key, {})), [key])
  return [first, useCallback((v) => save(key, v), [key])]
}

/** The line between the list and the editor, dragged.
 *
 *  A pane that is always half the width is right for nobody: a wide record
 *  wants more, a long list wants less. The ratio is remembered per project,
 *  because it is a working habit rather than a preference about the app.
 *
 *  `edge: 'right'` measures the pane on the RIGHT of its handle instead (an
 *  editor docked right of the list, with another on the left): its share is
 *  `edgeStyle`. `min`/`max` bound the share, in percent.
 */
export function usePaneSplit(key, initial = 50, { edge = 'left', min = 20, max = 80 } = {}) {
  const [pct, setPct] = useState(() => {
    const v = Number(load(key, initial))
    return Number.isFinite(v) && v >= min && v <= max ? v : initial
  })
  const [dragging, setDragging] = useState(false)
  const box = useRef(null)
  const span = useRef(null)
  // A bound the page sets as it goes (a calendar keeping its width): the drag stops there.
  const limit = useRef({})
  const [pushed, setPushed] = useState(0)      // drags pressed past that bound, counted
  useEffect(() => { save(key, pct) }, [key, pct])
  // A drag that is still on when the handle goes leaves the page unclickable.
  useEffect(() => () => document.body.classList.remove('rl-resizing'), [])

  // Pointer capture, not window listeners: the pane next door may hold an
  // iframe (a PDF), and an iframe eats every mouse event over it — the drag
  // stopped following, and the mouseup that would have ended it never
  // arrived, so afterwards the line moved with the bare pointer.
  const onPointerDown = useCallback((e) => {
    e.preventDefault()
    const parent = box.current?.parentElement
    if (!parent) return
    span.current = parent.getBoundingClientRect()
    try { e.currentTarget.setPointerCapture(e.pointerId) } catch { /* no capture */ }
    setDragging(true)
    document.body.classList.add('rl-resizing')
  }, [])

  const onPointerMove = useCallback((e) => {
    if (!dragging || !span.current) return
    const { left, width } = span.current
    const at = edge === 'right' ? left + width - e.clientX : e.clientX - left
    const lo = Math.max(min, limit.current.min ?? min), hi = Math.min(max, limit.current.max ?? max)
    const want = (at / width) * 100
    if ((limit.current.min != null && want < lo) || (limit.current.max != null && want > hi)) setPushed((n) => n + 1)
    setPct(Math.min(hi, Math.max(lo, want)))
  }, [dragging, edge, min, max])

  const stop = useCallback(() => {
    setDragging(false)
    document.body.classList.remove('rl-resizing')
  }, [])

  return {
    pct,
    /** For a pane that opens at a width worked out from the room it has —
     *  note's tools take exactly what the pane gains by going full width. */
    setPct: (v) => setPct(Math.min(max, Math.max(min, v))),
    reset: () => setPct(initial),
    /** End a drag whose handle is going away (a pane taking the whole width under it). */
    stop,
    /** { min, max } in % beyond the hook's own, or {}: a drag stops there. */
    setLimit: (l) => { limit.current = l || {} },
    /** Goes up each time a drag is pressed against that bound. */
    pushed,
    /** on the pane that comes first */
    leftStyle: { flex: `0 0 ${pct}%`, maxWidth: `${pct}%` },
    /** on the one after the handle */
    rightStyle: { flex: '1 1 auto', minWidth: 0 },
    /** with `edge: 'right'`: on the pane after the handle, which this measures */
    edgeStyle: { flex: `0 0 ${pct}%`, maxWidth: `${pct}%` },
    /** spread onto a <div className="rl-split"> between them */
    handleProps: {
      ref: box,
      onPointerDown,
      onPointerMove,
      onPointerUp: stop,
      onPointerCancel: stop,
      onLostPointerCapture: stop,
      style: { touchAction: 'none' },
      onDoubleClick: () => setPct(initial),
      role: 'separator',
      title: tr("rk_drag_resize"),
      className: `rl-split${dragging ? ' on' : ''}`,
    },
  }
}

/** The three keys a rack-list service answers, wherever you are in it. (Those that move
 *  about it are in altkeys.jsx, which also lists them all: ⌥/.)
 *
 *   ⌥S, ⌘S / Ctrl+S   save the record you are in
 *   ⌥W, ⌥X        close its tab — only with the focus in an editor tab
 *                 (`.rl-epane`). It was ⌘X, which in a note's editor is
 *                 "cut this line" (#43); then ⌘W, which a browser tab keeps
 *                 for itself and closes the whole portal with. ⌥W is the same
 *                 key on every system, read by its place (`e.code`: on a Mac
 *                 ⌥W types '∑', which is kept out) and not vim's Ctrl+W.
 *   ⌥N            a new one of whatever this tab is about — and plain `n`
 *                 outside a field. ⌘N / Ctrl+N too, but only in an app window:
 *                 a browser tab keeps it for its own new window
 *
 * Pass only the ones that make sense where you call it: the app knows how to
 * open and close, the editor knows how to save.
 */
export function useRackKeys({ onNew, onSave, onClose } = {}) {
  const fns = useRef({})
  fns.current = { onNew, onSave, onClose }
  useEffect(() => {
    const on = (e) => {
      const { onNew: n, onSave: s, onClose: c } = fns.current
      const el = document.activeElement
      const field = el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA'
        || el.isContentEditable)
      // Plain `n` where there is nothing to type into: ⌘N belongs to the
      // browser, which opens a window with it and tells the page nothing.
      if (!e.metaKey && !e.ctrlKey && !e.altKey && !e.shiftKey
        && (e.key === 'n' || e.key === 'N') && !field && n) {
        e.preventDefault()
        n()
        return
      }
      const alt = altKey(e, 'KeyN') ? n : altKey(e, 'KeyS') ? s : null
      if (alt) { e.preventDefault(); e.stopPropagation(); alt(); return }
      // ⌥W, ⌥X: close the editor tab the focus is in.
      if (altKey(e, 'KeyW') || altKey(e, 'KeyX')) {
        if (!c || !el?.closest?.('.rl-epane')) return
        e.preventDefault()
        e.stopPropagation()
        c()
        return
      }
      if (!(e.metaKey || e.ctrlKey) || e.altKey || e.shiftKey) return
      // Ctrl+N is vim's in its editor; Ctrl+S still saves.
      if (ctrlTaken(e) && e.key.toLowerCase() !== 's') return
      switch (e.key.toLowerCase()) {
        case 's':
          if (!s) return
          break
        case 'n':
          if (!n) return
          break
        default:
          return
      }
      e.preventDefault()
      e.stopPropagation()
      const run = { s, n }[e.key.toLowerCase()]
      run?.()
    }
    window.addEventListener('keydown', on, true)
    return () => window.removeEventListener('keydown', on, true)
  }, [])
}
