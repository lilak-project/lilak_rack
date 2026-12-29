import './strings.js'
import { asSorts } from './sort.js'
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { colId } from './hooks.js'
import { tr } from 'lilak-ui/i18n.jsx'
import KitIcon from 'lilak-ui/icons.jsx'
import { IC_ROW } from './iconsize.js'
import { RackX, Ico } from './iconbutton.jsx'

/**
 * The table shell: one column template, a sticky head, draggable edges, and
 * labels that drag their column to another place.
 *
 * The head and every row read the SAME `cols`, so a column is a column all the
 * way down, whatever the reader drags it to. Nothing here knows what the rows
 * are about — cells arrive as a { key: value } map.
 */
const sortRank = (sort, k) => asSorts(sort).findIndex((s) => s.k === k)

export function RackTable({ cols, onDrag, head, sort, onSort, facet, lit, children }) {
  const tmpl = `${cols.map((c) => `${c.w}px`).join(' ')} 1fr`
  // When the table is wider than the room it has — a narrow window, or the
  // editor taking half — the columns that fall off the end are reached by the
  // arrows at the edges rather than by a scrollbar lying across the rows.
  const body = useRef(null)
  const [edge, setEdge] = useState({ left: false, right: false })
  const look = useCallback(() => {
    const el = body.current
    if (!el) return
    const more = el.scrollWidth - el.clientWidth
    const next = { left: el.scrollLeft > 2, right: more > 2 && el.scrollLeft < more - 2 }
    // Only when it changed: this runs after every commit, and a setState that
    // always fires is a render loop.
    setEdge((cur) => (cur.left === next.left && cur.right === next.right ? cur : next))
  }, [])
  // After every commit, because the thing that changes the width is usually a
  // render — the editor opening beside the list. A ResizeObserver was tried
  // and does not fire for that in every embedding.
  useLayoutEffect(look)
  useEffect(() => {
    const el = body.current
    if (!el) return undefined
    el.addEventListener('scroll', look)
    const ro = new ResizeObserver(look)
    ro.observe(el)
    return () => { el.removeEventListener('scroll', look); ro.disconnect() }
  }, [look])
  const slide = (dir) => {
    const el = body.current
    if (!el) return
    // One column at a time, from where we are: a fixed number of pixels lands
    // mid-column and reads as a broken table.
    let x = 0
    const stops = cols.map((c) => { x += c.w; return x })
    const at = el.scrollLeft
    const next = dir > 0 ? stops.find((s) => s > at + 2)
      : [...stops].reverse().find((s) => s < at - 2) ?? 0
    // Plain, not smooth: a smooth scroll is a nicety that some embeddings
    // drop on the floor, and then the arrow does nothing at all.
    el.scrollLeft = Math.max(0, next ?? at)
  }
  // A label pressed and dragged takes its whole column along (onDrag.move, hooks.js); the columns it
  // passes step aside, and the place it will land in is coloured. The rows are the caller's, so
  // the cells are moved by their place in the row, from one <style>.
  // ponytail: within what is on screen; a column scrolled out of sight is reached in two drags.
  const [mv, setMv] = useState(null)         // { from, at, w, left, h }: cols' index, and the index it goes before
  const grab = (e, from) => {
    if (!onDrag?.move || cols[from].fix || e.button || e.target.closest('.rl-colhead')) return
    const el = body.current, x0 = e.clientX
    const room = el.getBoundingClientRect().left - el.scrollLeft
    // Where the free columns stand before anything moves: what the pointer is measured against.
    const box = [...e.currentTarget.parentNode.children].slice(0, cols.length)
      .map((c, i) => ({ i, l: c.getBoundingClientRect().left - room, w: c.getBoundingClientRect().width })).filter((b) => !cols[b.i].fix)
    const me = box.find((b) => b.i === from), first = box[0], last = box.at(-1)
    let at
    const move = (ev) => {
      if (at === undefined && Math.abs(ev.clientX - x0) < 6) return    // still a click: it sorts
      const x = ev.clientX - room
      at = box.find((b) => x < b.l + b.w / 2)?.i ?? last.i + 1
      const dx = Math.min(last.l + last.w - me.w - me.l, Math.max(first.l - me.l, ev.clientX - x0))
      el.style.setProperty('--rl-dx', `${dx}px`)
      document.body.classList.add('rl-moving')
      const left = at > from + 1 ? box.filter((b) => b.i < at).reduce((n, b) => n + b.w, first.l) - me.w
        : at < from ? box.find((b) => b.i === at).l : me.l
      const next = { from, at, w: me.w, left, h: el.scrollHeight }
      setMv((m) => (m?.at === at ? m : next))
    }
    const up = () => {
      window.removeEventListener('mousemove', move)
      window.removeEventListener('mouseup', up)
      if (at === undefined) return
      document.body.classList.remove('rl-moving')
      el.style.removeProperty('--rl-dx')
      setMv(null)
      // The click that ends a drag is not a click on the label.
      const eat = (ev) => { ev.stopPropagation(); ev.preventDefault() }
      window.addEventListener('click', eat, { capture: true, once: true })
      setTimeout(() => window.removeEventListener('click', eat, { capture: true }), 0)
      if (at !== from && at !== from + 1) {
        onDrag.move(cols.filter((x) => !x.fix).map(colId), colId(cols[from]), at > last.i ? null : colId(cols[at]))
      }
    }
    window.addEventListener('mousemove', move)
    window.addEventListener('mouseup', up)
  }
  const nth = '.rl-tab-body[data-mv] .rl-row:not(.rl-frow) > :nth-child'
  const aside = mv && (mv.at > mv.from + 1 ? [mv.from + 2, mv.at, -mv.w] : [mv.at + 1, mv.from, mv.w])
  const mark = (c) => (lit?.includes(c.k) ? <> <Ico name="filter" /></> : null)      // a filter is on it
  return (
    <div className="rl-tab-wrap">
      {edge.left && (
        <button type="button" className="rl-edge rl-edge-l" title={tr("rk_left_column")}
          onClick={() => slide(-1)}><Ico name="caret-left" /></button>
      )}
      {edge.right && (
        <button type="button" className="rl-edge rl-edge-r" title={tr("rk_right_column")}
          onClick={() => slide(1)}><Ico name="caret-right" /></button>
      )}
      <div className="rl-tab-body" ref={body} data-mv={mv ? '' : undefined}>
      {mv && <>
        <style>{`${nth}(${mv.from + 1}) { transform: translateX(var(--rl-dx)); transition: none; position: relative; z-index: 1;
            background: var(--rk-panel); box-shadow: 0 0 6px rgb(0 0 0 / .25); }
          ${nth}(n+${aside[0]}):nth-child(-n+${aside[1]}) { transform: translateX(${aside[2]}px); }`}</style>
        <i className="rl-land" style={{ left: mv.left, width: mv.w, height: mv.h }} />
      </>}
      <div className="rl-row rl-head" style={{ gridTemplateColumns: tmpl }}>
        {cols.map((c, i) => (
          <span key={c.k} data-col={c.fix ? undefined : colId(c)} onMouseDown={(e) => grab(e, i)}
            title={onDrag?.move && !c.fix ? tr('rk_col_move') : undefined}
            className={`${c.k === 'num' ? 'rl-gut' : 'rl-c'}`
              + `${c.num ? ' rl-num' : ''}${c.k === 'chk' ? ' rl-chk' : ''}${lit?.includes(c.k) ? ' rl-lit-head' : ''}${c.cls ? ` ${c.cls}` : ''}`}>
            {facet && i === 0 && c.fix ? (
              // Where every row was picked from: while a filter is chosen, what clears it.
              <button type="button" className="rl-fclear" title={tr("rk_filter_off")} aria-label={tr("rk_filter_off")}
                onClick={facet.onClear}><KitIcon name="x" size={IC_ROW} /></button>
            ) : c.k === 'chk' && head ? (
              <input type="checkbox" checked={head.all}
                ref={(el) => { if (el) el.indeterminate = !head.all && head.some }}
                onChange={head.onAll} aria-label={tr("rk_select_all")} />
            ) : facet && !c.fix ? (
              // In filter mode the label stops sorting and starts choosing
              // which column you are picking values from.
              <button type="button" className={`rl-sort rl-facet${facet.col === c.k ? ' on' : ''}`}
                onClick={() => facet.onPick(c.k)}>
                {c.label}{mark(c)}
                {facet.count(c.k) > 0 && <i className="rl-arrow">{facet.count(c.k)}</i>}
              </button>
            ) : onSort && !c.fix ? (
              // The label IS the sort control: press it again and the arrow
              // turns over.
              <button type="button" className="rl-sort" onClick={() => onSort(c.k)}>
                {c.label}{mark(c)}
                {/* Every one it is ordered by wears its arrow; when they are several, its place
                    in the stack beside it, so a column you sorted three clicks ago still says
                    it is doing something, and that the number is about the order. */}
                {sortRank(sort, c.k) >= 0 && (
                  <i className={`rl-arrow${sortRank(sort, c.k) ? ' rl-dim' : ''}`}>
                    {`${asSorts(sort)[sortRank(sort, c.k)].dir > 0 ? '↑' : '↓'}${asSorts(sort).length > 1 ? sortRank(sort, c.k) + 1 : ''}`}
                  </i>
                )}
              </button>
            ) : <>{c.label}{mark(c)}</>}
            {/* col.head: a control of the column's own beside its label (run the picked rows). */}
            {c.head && head && <span className="rl-colhead">{c.head(head)}</span>}
            {!c.fix && <i className="rl-grip" onMouseDown={(e) => {
              e.preventDefault(); e.stopPropagation(); onDrag(c.k, e.clientX, c.w, c.min)
            }} />}
          </span>
        ))}
        <span className="rl-c" />
        {mv && <i className="rl-land" style={{ left: mv.left, width: mv.w, height: '100%' }} />}
      </div>
      {children}
      </div>
    </div>
  )
}

/** The words the search box asked for, lit where a cell shows them. */
function lit(text, q) {
  const low = text.toLowerCase()
  const k = q.toLowerCase()
  if (!k || !low.includes(k)) return text
  const out = []
  let i = 0
  for (let j = low.indexOf(k); j >= 0; j = low.indexOf(k, i)) {
    if (j > i) out.push(text.slice(i, j))
    out.push(<mark key={j} className="rl-hl">{text.slice(j, j + k.length)}</mark>)
    i = j + k.length
  }
  if (i < text.length) out.push(text.slice(i))
  return out
}

/** One line. `mark` lights the search's words in the cells that show them.
 *  `tone` marks a column's colour class by key, e.g.
 *  { name: 'ink', journal: 'dim' } — the service says which, not this file. */
export function RackRow({ cols, cell, tone = {}, paint = {}, className, onClick, onContextMenu, mark }) {
  const tmpl = `${cols.map((c) => `${c.w}px`).join(' ')} 1fr`
  const show = (v) => (mark && typeof v === 'string' ? lit(v, mark) : v)
  return (
    <div className={`rl-row ${className || ''}`} style={{ gridTemplateColumns: tmpl }}
      onMouseDown={(e) => { if (e.shiftKey && onClick) e.preventDefault() }}   // shift-click picks a range of rows, not their text
      onClick={onClick} onContextMenu={onContextMenu}>
      {cols.map((c) => (
        <span key={c.k}
          className={`${c.k === 'num' ? 'rl-gut' : 'rl-c'}`
            + `${c.k === 'chk' ? ' rl-chk' : ''}${c.num ? ' rl-num' : ''}`
            + `${tone[c.k] ? ` rl-${tone[c.k]}` : ''}${paint[c.k] ? ` rl-paint-${paint[c.k]}` : ''}${c.cls ? ` ${c.cls}` : ''}`}>
          {show(cell[c.k])}
        </span>
      ))}
      <span className="rl-c" />
    </div>
  )
}

/** The table before its rows are in: the head and the columns as they will be,
 *  and grey bars where the rows go, coming in one after another — in the
 *  columns of words only: no box where a checkbox or a star will stand. */
export function RackSkeleton({ cols, rows = 14 }) {
  const bar = Object.fromEntries(cols.filter((c) => !['chk', 'num', 'fav'].includes(c.k)).map((c) => [c.k, <i className="rl-skel-bar" />]))
  return (
    <div className="rl-skel" aria-busy="true" aria-label={tr("rk_loading")}>
      <RackTable cols={cols}>
        {Array.from({ length: rows }, (_, i) => (
          <div key={i} className="rl-skel-row" style={{ '--i': i }}>
            <RackRow cols={cols} cell={bar} />
          </div>
        ))}
      </RackTable>
    </div>
  )
}

/** A strip of tabs. `fixed` are the ones that are always there (no ×); the rest
 *  carry one, and wear a different colour so you can tell before you look. `icon`: stands before every name. */
export function RackTabs({ tabs, active, onPick, onClose, fixed = [], opened = false, icon }) {
  return (
    <div className="rl-tabs">
      {tabs.map((t) => {
        const isFixed = !opened && fixed.some((f) => f === t.id || f?.id === t.id)
        return (
          <span key={t.id} className={`rl-tab${isFixed ? '' : ' rl-opened'}${t.id === active ? ' on' : ''}`}
            style={t.color ? { '--tone': t.color } : undefined}>
            <button type="button" className="rl-tabname" title={t.label}
              onClick={() => onPick(t.id)}>{icon && <Ico name={icon} />}{t.label}</button>
            {!isFixed && onClose && (
              <RackX title={tr("rk_close")}
                onClick={() => onClose(t.id)} aria-label={tr("rk_close_named", t.label)} />
            )}
          </span>
        )
      })}
    </div>
  )
}
