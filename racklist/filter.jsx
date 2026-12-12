import './strings.js'
import { useCallback, useMemo, useState } from 'react'
import { NOT, RANGE, facetOf, passesFilter, rangeValue } from './sort.js'
import { tr } from 'lilak-ui/i18n.jsx'

/**
 * Filtering, the RACK way, in one place so every list service does it the same.
 *
 * It has a MODE. In it the column labels stop sorting and start choosing which
 * column you are picking values from; the values arrive as rows of the same
 * table, with how many each would keep, and the picks pile up across columns
 * until they are applied. AND across columns, OR inside one. Pressing a value
 * again turns it into an exclusion (-), and once more takes it off.
 *
 * The one search box searches the values on offer while the mode is on — a
 * column with two thousand values is not a list you scroll.
 *
 *   const f = useFacetFilter(scope, SORTERS, { sel: VIEW.fsel, on: VIEW.fon })
 *   <FilterBar f={f} />                     // on the command line
 *   <RackTable facet={f.tableFacet} …>      // labels become value pickers
 *     <FacetRows f={f} />                   // the values, while the mode is on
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

  const start = useCallback(() => { setMode(true); setFind('') }, [])
  const pick = useCallback((k) => { setCol(k); setFind('') }, [])
  const apply = useCallback(() => { setMode(false); setFind(''); setOn(total > 0) }, [total])
  const cancel = useCallback(() => { setMode(false); setFind('') }, [])
  const clear = useCallback(() => { setOn(false); setSel({}); setCol(null); setFind('') }, [])

  /** Does this record pass what has been applied? */
  const passes = useCallback((r) => passesFilter(r, sel, sorters), [sel, sorters])
  /** What RackTable needs to turn its labels into value pickers. */
  const tableFacet = mode ? { col, count: (k) => chosen(k).length + excluded(k).length, onPick: pick } : null
  /** The columns what has been applied is holding the list back by. */
  const lit = useMemo(() => (on && !mode ? Object.keys(sel).filter((k) => sel[k].length).map((k) => k.replace(/!$/, '')) : NONE),
    [on, mode, sel])

  return { mode, col, sel, on, find, setFind, setSel, setOn, facet, total, chosen, excluded,
           toggle, start, pick, apply, cancel, clear, passes, tableFacet, lit, dated, addRange, dropRange }
}

/** The three states on the command line: choose, applied, off. */
export function FilterBar({ f, labels = {} }) {
  const L = {
    choose: tr("rk_filter_choose"), apply: tr("rk_filter_apply"), cancel: tr("rk_cancel"),
    off: tr("rk_filter_off"), edit: tr("rk_filter_edit"), hint: tr("rk_filter_press_label"),
    ...labels,
  }
  if (f.mode) {
    return (
      <>
        <button type="button" className="rl-btn rl-go" onClick={f.apply}>
          {L.apply}{f.total ? ` (${f.total})` : ''}
        </button>
        <button type="button" className="rl-btn" onClick={f.cancel}>{L.cancel}</button>
        <span className="rl-hint">{L.hint}</span>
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

/** The values on offer, as rows of the table they will filter. */
export function FacetRows({ f, labels = {} }) {
  const L = {
    pickCol: tr("rk_filter_press_label_above"),
    empty: tr("rk_column_empty"),
    none: tr("rk_no_match_value"),
    ...labels,
  }
  if (!f.mode) return null
  if (!f.col) return <p className="rl-msg">{L.pickCol}</p>
  if (f.facet.length === 0) {
    return <p className="rl-msg">{f.find.trim() ? L.none : L.empty}</p>
  }
  return <>{f.dated && <RangeRow key={f.col} f={f} />}{f.facet.map(({ v, count }, i) => {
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
  })}</>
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
            <button type="button" className="rl-x" aria-label={tr("rk_close")} onClick={() => f.dropRange(v)}>×</button>
          </span>
        )
      })}
    </div>
  )
}
