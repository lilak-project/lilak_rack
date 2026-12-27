import './strings.js'
import { useCallback, useMemo, useRef, useState } from 'react'
import { NOT, RANGE, facetOf, passesFilter, rangeValue } from './sort.js'
import { tr } from 'lilak-ui/i18n.jsx'
import { BarIcon } from './bar.jsx'
import { RackX } from './iconbutton.jsx'

/**
 * Filtering, the RACK way, in one place so every list service does it the same.
 *
 * It has a MODE. In it the column labels stop sorting and start choosing which
 * column you are picking values from; the values come in above the list and push
 * it down, with how many each would keep (the label again takes them away). The
 * list below follows every pick, to look at only: nothing in it can be pressed
 * until the picks are applied, or cancelled, which puts back what was. AND across columns, OR inside one. Pressing a value
 * again turns it into an exclusion (-), and once more takes it off.
 *
 * The one search box searches the values on offer while the mode is on — a
 * column with two thousand values is not a list you scroll.
 *
 *   const f = useFacetFilter(scope, SORTERS, { sel: VIEW.fsel, on: VIEW.fon })
 *   rows = f.live ? scope.filter(f.passes) : scope
 *   <FilterBar f={f} />                     // in the menu
 *   <FilterIcons f={f} />                   // the same on the title bar
 *   <RackTable facet={f.tableFacet} …>      // labels become value pickers
 *     <FacetRows f={f} />                   // the values, while a column is chosen
 *     <FilteredRows f={f}>…rows…</FilteredRows>
 */
const NONE = []

export function useFacetFilter(scope, sorters, initial = {}) {
  const [mode, setMode] = useState(false)
  const [col, setCol] = useState(null)
  const [sel, setSel] = useState(initial.sel || {})
  const [on, setOn] = useState(!!initial.on)
  const [find, setFind] = useState('')

  const chosen = useCallback((k) => sel[k] || [], [sel])
  const total = Object.values(sel).reduce((t, v) => t + v.length, 0)

  // Counted over the tab's own rows, not the filtered ones: a value that would
  // empty the list is still worth seeing.
  const all = useMemo(() => facetOf(scope, sorters[col]), [scope, sorters, col])
  const facet = useMemo(() => {
    const q = find.trim().toLowerCase()
    return q ? all.filter((x) => x.v.toLowerCase().includes(q)) : all
  }, [all, find])

  const excluded = useCallback((k) => sel[NOT(k)] || [], [sel])
  const toggle = useCallback((v) => setSel((s) => {
    const yes = s[col] || [], no = s[NOT(col)] || []
    if (yes.includes(v)) return { ...s, [col]: yes.filter((x) => x !== v), [NOT(col)]: [...no, v] }
    if (no.includes(v)) return { ...s, [NOT(col)]: no.filter((x) => x !== v) }
    return { ...s, [col]: [...yes, v] }
  }), [col])

  // A column of dates (most of its values ISO dates) offers a range too (#36).
  const dated = useMemo(() => {
    const some = all.slice(0, 60)
    return some.length > 0 && some.filter((x) => /^\d{4}-\d{2}/.test(x.v)).length >= some.length * 0.8
  }, [all])
  const addRange = useCallback((from, to) => {
    if (!from && !to) return
    const v = rangeValue(from, to)
    setSel((s) => ((s[col] || []).includes(v) ? s : { ...s, [col]: [...(s[col] || []), v] }))
  }, [col])
  const dropRange = useCallback((v) => setSel((s) => ({ ...s, [col]: (s[col] || []).filter((x) => x !== v),
    [NOT(col)]: (s[NOT(col)] || []).filter((x) => x !== v) })), [col])

  const was = useRef({})
  const start = useCallback(() => { was.current = sel; setMode(true); setCol(null); setFind('') }, [sel])
  const pick = useCallback((k) => { setCol((c) => (c === k ? null : k)); setFind('') }, [])
  const apply = useCallback(() => { setMode(false); setFind(''); setOn(total > 0) }, [total])
  const cancel = useCallback(() => { setMode(false); setSel(was.current); setFind('') }, [])
  const clear = useCallback(() => { setMode(false); setOn(false); setSel({}); setCol(null); setFind('') }, [])

  /** Is the list held back — by what was applied, or, in the mode, by the picks so far? */
  const live = mode ? total > 0 : on
  /** Does this record pass the picks? */
  const passes = useCallback((r) => passesFilter(r, sel, sorters), [sel, sorters])
  /** What RackTable needs to turn its labels into value pickers. */
  const tableFacet = mode ? { col, count: (k) => chosen(k).length + excluded(k).length, onPick: pick, onClear: clear } : null
  /** The columns what has been applied is holding the list back by. */
  const lit = useMemo(() => (on && !mode ? Object.keys(sel).filter((k) => sel[k].length).map((k) => k.replace(/!$/, '')) : NONE),
    [on, mode, sel])

  return { mode, live, col, sel, on, find, setFind, setSel, setOn, facet, total, chosen, excluded,
           toggle, start, pick, apply, cancel, clear, passes, tableFacet, lit, dated, addRange, dropRange }
}

/** The three states on the command line: choose, applied, off. */
export function FilterBar({ f, labels = {} }) {
  const L = {
    choose: tr("rk_filter_choose"), apply: tr("rk_filter_apply"), cancel: tr("rk_cancel"),
    off: tr("rk_filter_off"), edit: tr("rk_filter_edit"),
    ...labels,
  }
  if (f.mode) {
    return (
      <>
        <button type="button" className="rl-btn rl-go" onClick={f.apply}>
          {L.apply}{f.total ? ` (${f.total})` : ''}
        </button>
        <button type="button" className="rl-btn rl-sub" onClick={f.cancel}>{L.cancel}</button>
      </>
    )
  }
  if (f.on) {
    return (
      <>
        <button type="button" className="rl-btn rl-danger" onClick={f.clear}>{L.off}</button>
        <button type="button" className="rl-btn" onClick={f.start}>{L.edit}</button>
      </>
    )
  }
  return <button type="button" className="rl-btn" title={tr("rk_filter_choose_hint")} onClick={f.start}>{L.choose}</button>
}

/** The same on the title bar, as one icon that keeps its size: filter (again to change it), and while
 *  choosing, apply. What clears it stands at the head's left meanwhile (table.jsx).
 *  `f` null: this tab has nothing to filter. */
export function FilterIcons({ f }) {
  if (f?.mode) return <BarIcon icon="check" title={tr("rk_filter_apply")} n={f.total} onClick={f.apply} />
  return <BarIcon icon="filter" title={tr(f?.on ? "rk_filter_edit" : "rk_filter_choose_hint")} lit={!!f?.on} n={f?.on ? f.total : 0} disabled={!f} onClick={f?.start} />
}

/** The list a filter is over. While values are being chosen it is only looked at: no press, no focus. */
export function FilteredRows({ f, children }) {
  return <div className="rl-fview" inert={f.mode}>{children}</div>
}

/** The values on offer, over the list they filter. */
export function FacetRows({ f, labels = {} }) {
  const L = {
    empty: tr("rk_column_empty"),
    none: tr("rk_no_match_value"),
    ...labels,
  }
  if (!f.mode || !f.col) return null
  return <div className="rl-fpick"><div>{f.facet.length === 0 && <p className="rl-msg">{f.find.trim() ? L.none : L.empty}</p>}{f.facet.length > 0 && f.dated && <RangeRow key={f.col} f={f} />}{f.facet.map(({ v, count }, i) => {
    const on = f.chosen(f.col).includes(v)
    const no = f.excluded(f.col).includes(v)
    return (
      <div key={v} className={`rl-row rl-frow rl-hit${on ? ' on' : ''}${no ? ' no' : ''}`}
        title={tr("rk_filter_cycle")} onClick={() => f.toggle(v)}>
        <span className="rl-chk">
          {/* `indeterminate` is the box's own -, and is only ever set from script. */}
          <input type="checkbox" checked={on} tabIndex={-1} readOnly aria-label={tr("rk_pick_value", v)}
            ref={(el) => { if (el) el.indeterminate = no }} />
        </span>
        <span className="rl-gut">{i + 1}</span>
        <span className={`rl-c rl-ink${no ? ' rl-gone' : ''}`}>{v}</span>
        <span className="rl-c rl-num">{count}</span>
      </div>
    )
  })}</div></div>
}

/** Over a column of dates: a range from one day to another, either end open,
 *  picked like any value (it ORs with the days picked); the ones picked below. */
function RangeRow({ f }) {
  const [from, setFrom] = useState('')
  const [to, setTo] = useState('')
  const picked = [...f.chosen(f.col), ...f.excluded(f.col)].filter((v) => RANGE.test(v))
  return (
    <div className="rl-frange">
      <span className="rl-hint">{tr("rk_filter_range")}</span>
      <input type="date" className="rl-in" value={from} max={to || undefined} onChange={(e) => setFrom(e.target.value)} aria-label={tr("rk_filter_from")} />
      <span>–</span>
      <input type="date" className="rl-in" value={to} min={from || undefined} onChange={(e) => setTo(e.target.value)} aria-label={tr("rk_filter_to")} />
      <button type="button" className="rl-btn" disabled={!from && !to}
        onClick={() => { f.addRange(from, to); setFrom(''); setTo('') }}>{tr("rk_filter_range_add")}</button>
      {picked.map((v) => {
        const [, a, b] = RANGE.exec(v)
        const no = f.excluded(f.col).includes(v)
        return (
          <span key={v} className={`rl-tag${no ? ' rl-gone' : ''}`} title={tr("rk_filter_cycle")}>
            <button type="button" className="rl-tagname" onClick={() => f.toggle(v)}>{a || '…'} – {b || '…'}</button>
            <RackX aria-label={tr("rk_close")} onClick={() => f.dropRange(v)} />
          </span>
        )
      })}
    </div>
  )
}
