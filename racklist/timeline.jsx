import './strings.js'
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { tr } from 'lilak-ui/i18n.jsx'

/**
 * The calendar's Timeline mode: the days left to right, one after another, and
 * under each day three bands —
 *
 *   ½  the clock: what has a time of day (calendar.clock), drawn at that time,
 *      and the talk (calendar.mark) at its time, banded as the month bands it.
 *      09–18 is shown; when the days on screen (once the scroll stops) hold
 *      something before 09 or after 18, the band opens as far as that reaches,
 *      slowly, in place — the band keeps its height, the hours shrink. Lines
 *      at 09, 13 and 18 part the morning, the afternoon and the evening.
 *   ½  what has no time (or runs over several days) and what is not a record
 *      here, in one band: the bars on top, in lanes, painted as the month
 *      paints them — the trip light gray, the record's days in its colour, the
 *      talk's day banded (a timed record's trip is a bar here too) — and under
 *      each day's bars that day's items from another calendar and a note's
 *      to-dos, in what room the bars leave.
 *
 * Four days fill the width. A name here leaves the time out (`ev.bare`): where
 * it stands says it.
 *
 * It draws what RackCalendar has worked out (its `events`) and answers a press
 * the way the month does (`barProps`). Dragging moves: a block to another day
 * and time (15 minutes a step), a bar to another day, a talk on its own; a
 * block's lower edge, dragged, moves its end, its upper edge its start. The
 * wheel pressed goes back to today (`onToday`), as in the month. What is moved is put to
 * `onMove(rec, patch)`; one day of a repeating record is not. A line across
 * today's column says what time it is (in `zone`, as the times are).
 *
 * A press on the clock's ground lights that day's column and that hour's row
 * (a drag: as many as it crosses), darker where they meet; they stay lit, and
 * a right-click makes a new record there (`onNew(seed)`). The hours stand in
 * a column of their own at the left, over whatever scrolls under it.
 *
 *   calendar.clock: { start: 'startTime', end: 'endTime', mark: 'talkTime' }
 */

const GUT = 44          // px: the hours down the left
const HEAD = 24         // px: the days' names
const LANE = 22         // px: one bar in the band with no time
const DAY_MIN = 90      // px: a day never narrower than this, whatever the width
const PER = 4           // days across the width

/** 'HH:MM' → hours (10.5), or null. */
export const hourOf = (t) => {
  const m = /^(\d{1,2}):(\d{2})/.exec(String(t || ''))
  return m ? Math.min(24, Number(m[1]) + Number(m[2]) / 60) : null
}

/** When a record stands on the clock: { start, end } in hours, or null — no
 *  time, another calendar's item, or more than one day (that is a bar). */
export function clockOf(ev, clock) {
  if (ev.ext || ev.s !== ev.e || !clock) return null
  const start = hourOf(ev.r[clock.start])
  if (start == null) return null
  let end = hourOf(ev.r[clock.end])
  if (end == null || end <= start) end = Math.min(24, start + 1)
  return { start, end }
}

/** When its talk stands on the clock: { start, end } (half an hour), or null. */
export function talkOf(ev, clock) {
  if (ev.ext || !ev.mk || !clock?.mark) return null
  const start = hourOf(ev.r[clock.mark])
  return start == null ? null : { start: Math.min(start, 23.5), end: Math.min(24, start + 0.5) }
}

/** How a day of a bar is painted, as the month paints it: 3 the talk's, 2 the
 *  record's own (or the day it was handed in), 1 the trip's, 0 none. */
export const levelOf = (ev, d) => (d === ev.mk ? 3 : (d >= ev.s && d <= ev.e) || d === ev.sb ? 2 : ev.ts && d >= ev.ts && d <= ev.te ? 1 : 0)
/** A day of the record its trip does not cover (struck through). */
export const missOf = (ev, d) => ev.joined && (d === ev.mk || (d >= ev.s && d <= ev.e)) && (d < ev.ts || d > ev.te)

/** What a drag moves, by what was grabbed: a block or the bar of the record
 *  (its trip too) moves all its days; a talk, a marked day or a handed-in day
 *  only its own. */
export function movesOf(cal, what) {
  const t = cal.clock || {}
  if (what === 'talk') return { dates: [cal.mark], times: [t.mark] }
  if (what === 'mark') return { dates: [cal.mark], times: [] }
  if (what === 'submit') return { dates: [cal.submit], times: [] }
  const dates = [cal.start, cal.end, cal.mark, cal.outline?.start, cal.outline?.end]
  return { dates, times: what === 'clock' ? [t.start, t.end] : [] }
}

const toMin = (t) => { const h = hourOf(t); return h == null ? null : Math.round(h * 60) }
const hhmm = (m) => `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`

/** The fields that change when a record is moved `days` days and `mins`
 *  minutes: the dates it has, and its times, kept within the day. */
export function shifted(r, { dates = [], times = [] }, days, mins) {
  const out = {}
  if (days) for (const k of dates) if (k && /^\d{4}-\d{2}-\d{2}/.test(String(r[k] || ''))) out[k] = addDay(String(r[k]).slice(0, 10), days)
  const ts = mins ? times.filter(Boolean).map((k) => [k, toMin(r[k])]).filter(([, m]) => m != null) : []
  if (ts.length) {
    const lo = Math.min(...ts.map(([, m]) => m)), hi = Math.max(...ts.map(([, m]) => m))
    const d = Math.max(-lo, Math.min(23 * 60 + 59 - hi, mins))
    if (d) for (const [k, m] of ts) out[k] = hhmm(m + d)
  }
  return out
}

/** The hours the clock shows for these blocks: 09–18, and as much earlier or
 *  later as one of them reaches — to the whole hour, no further. */
export const hoursFor = (blocks) => [
  Math.min(9, ...blocks.map((b) => Math.floor(b.start))),
  Math.max(18, ...blocks.map((b) => Math.ceil(b.end))),
]

/** The days and hours lit between two presses: { d0, d1, h0, h1 }, each pair in order. */
export const litOf = (a, b) => ({ d0: Math.min(a.i, b.i), d1: Math.max(a.i, b.i), h0: Math.min(a.h, b.h), h1: Math.max(a.h, b.h) })

/** Blocks of one day side by side where they overlap: each gets { col, cols } —
 *  its column, and how many its knot of overlapping blocks needs. */
export function packColumns(blocks) {
  const out = blocks.map((b) => ({ ...b }))
  const order = out.map((b, i) => i).sort((i, j) => out[i].start - out[j].start || out[j].end - out[i].end)
  let knot = [], ends = [], reach = -1
  const close = () => { for (const i of knot) out[i].cols = ends.length; knot = []; ends = [] }
  for (const i of order) {
    const b = out[i]
    if (b.start >= reach) close()
    let c = ends.findIndex((e) => e <= b.start)
    if (c < 0) { c = ends.length; ends.push(b.end) } else ends[c] = b.end
    b.col = c
    knot.push(i)
    reach = Math.max(reach, b.end)
  }
  close()
  return out
}

/** Bars over days `a`..`b` (indices) into lanes, longest first where they start
 *  together: each gets { lane }. */
export function laneBars(bars) {
  const out = bars.map((x) => ({ ...x }))
  const ends = []
  for (const x of [...out].sort((p, q) => p.a - q.a || (q.b - q.a) - (p.b - p.a))) {
    let l = ends.findIndex((e) => e < x.a)
    if (l < 0) { l = ends.length; ends.push(x.b) } else ends[l] = x.b
    x.lane = l
  }
  return out
}

/** A block's edge moved `mins` minutes — its end (the lower edge) or, with
 *  `edge: 'begin'`, its start: the two never nearer than a quarter of an hour,
 *  neither past the day. One with no end had an hour (clockOf); moving its
 *  start writes that end down, so the lower edge stays where it was. */
export function stretched(r, clock, mins, edge = 'end') {
  const start = toMin(r[clock.start])
  if (start == null || !mins) return {}
  const was = toMin(r[clock.end])
  const end0 = Math.min(23 * 60 + 59, was != null && was > start ? was : start + 60)
  if (edge === 'begin') {
    // No later than a quarter before the end — and never earlier for it: one begun at 23:50 has no
    // quarter left, and stays. The end is written down only where there was none: an end already
    // there is the record's own, the one past midnight too (01:00 after 23:00), and is left alone.
    const to = Math.max(0, Math.min(Math.max(start, end0 - 15), start + mins))
    if (to === start) return {}
    return { [clock.start]: hhmm(to), ...(was == null ? { [clock.end]: hhmm(end0) } : {}) }
  }
  // The day's end wins over the quarter of an hour: a record begun at 23:50 ends at 23:59, never "24:05".
  const end = Math.min(23 * 60 + 59, Math.max(start + 15, end0 + mins))
  return end === was ? {} : { [clock.end]: hhmm(end) }
}

/** The day and the hour it is now, as a clock in `zone` reads (the browser's with none). */
export function nowIn(zone, at = new Date()) {
  const read = (o) => at.toLocaleString('sv-SE', o).split(' ')
  let got
  // A zone this browser does not know (a name kept from another one) is a RangeError: the browser's own clock then.
  try { got = read(zone ? { timeZone: zone } : undefined) } catch { got = read() }
  return { day: got[0], hour: hourOf(got[1]) }
}

const dayIdx = (days, d) => {
  if (!days.length) return -1
  const i = Math.round((Date.parse(d) - Date.parse(days[0])) / 864e5)
  return i >= 0 && i < days.length ? i : -1
}

export function RackTimeline({ days, events, cal, zone, today, barProps, picked, editing, aim, onEdge, onAt, onMove, onNew, onToday }) {
  const clock = cal.clock
  // What time it is: looked at again each minute.
  const [now, setNow] = useState(() => nowIn(zone))
  useEffect(() => {
    setNow(nowIn(zone))
    const t = setInterval(() => setNow(nowIn(zone)), 60000)
    return () => clearInterval(t)
  }, [zone])
  const box = useRef(null)
  const [size, setSize] = useState({ w: 0, h: 0 })
  useLayoutEffect(() => {
    const el = box.current
    if (!el) return undefined
    const ro = new ResizeObserver(() => setSize({ w: el.clientWidth, h: el.clientHeight }))
    ro.observe(el)
    setSize({ w: el.clientWidth, h: el.clientHeight })
    return () => ro.disconnect()
  }, [])
  const dayW = Math.max(DAY_MIN, (size.w - GUT) / PER)
  const bandH = Math.max(0, size.h - HEAD)
  const lowH = bandH / 2          // the band under the clock: bars, and the items under them

  // The three kinds, worked out once per draw of the events.
  const { timed, bars, outside } = useMemo(() => {
    const timed = [], bars = [], outside = new Map()
    const last = days[days.length - 1]
    for (const ev of events) {
      if (ev.copy) continue
      if (ev.ext) {
        for (let d = ev.s; d <= ev.e; d = addDay(d)) {
          const i = dayIdx(days, d)
          if (i >= 0) outside.set(i, [...(outside.get(i) || []), ev])
        }
        continue
      }
      const c = clockOf(ev, clock), t = talkOf(ev, clock)
      if (c && dayIdx(days, ev.s) >= 0) timed.push({ ev, i: dayIdx(days, ev.s), what: 'clock', ...c })
      if (t && dayIdx(days, ev.mk) >= 0) timed.push({ ev, i: dayIdx(days, ev.mk), what: 'talk', ...t })
      // Its pieces as bars — but not the one the clock already shows: the
      // record's own day (with no trip joined to it), or a talk at its time.
      for (const p of ev.pieces || [{ key: 'main', from: ev.s, to: ev.e }]) {
        if ((p.key === 'main' && c && !ev.joined) || (p.key === 'mark' && t)) continue
        if (p.to < days[0] || p.from > last) continue
        bars.push({ ev, p, a: p.from < days[0] ? 0 : dayIdx(days, p.from), b: p.to > last ? days.length - 1 : dayIdx(days, p.to) })
      }
    }
    const byDay = new Map()
    for (const t of timed) byDay.set(t.i, [...(byDay.get(t.i) || []), t])
    return { timed: [...byDay.values()].flatMap(packColumns), bars: laneBars(bars), outside }
  }, [events, days, clock])

  // The hours shown: those of the days on screen, worked out once the scroll stops.
  const [hours, setHours] = useState([9, 18])
  const settle = useRef(0)
  const look = () => {
    const el = box.current
    if (!el || !dayW) return
    const i0 = Math.floor(el.scrollLeft / dayW), i1 = Math.ceil((el.scrollLeft + el.clientWidth - GUT) / dayW)
    const seen = timed.filter((t) => t.i >= i0 && t.i <= i1)
    const [lo, hi] = hoursFor(seen)
    setHours((h) => (h[0] === lo && h[1] === hi ? h : [lo, hi]))
    onAt?.(days[Math.min(days.length - 1, i0 + 1)] || '')
    // More days before the left edge is reached, or after the right.
    if (el.scrollLeft < el.clientWidth) onEdge?.(-1)
    else if (el.scrollWidth - el.scrollLeft - el.clientWidth < el.clientWidth) onEdge?.(1)
  }
  const onScroll = () => { clearTimeout(settle.current); settle.current = setTimeout(look, 180) }
  useEffect(() => () => clearTimeout(settle.current), [])
  useEffect(() => { look() }, [timed, dayW])   // eslint-disable-line react-hooks/exhaustive-deps

  // A new width for a day (the window's): the view stays on the days it was on.
  const wasW = useRef(dayW)
  useLayoutEffect(() => {
    const el = box.current
    if (el && wasW.current && dayW !== wasW.current) el.scrollLeft = (el.scrollLeft / wasW.current) * dayW
    wasW.current = dayW
  }, [dayW])
  // Days added at the front: the view stays on the days it was on.
  const first = useRef(days[0])
  useLayoutEffect(() => {
    const el = box.current
    if (el && first.current && days[0] && days[0] < first.current) {
      el.scrollLeft += Math.round((Date.parse(first.current) - Date.parse(days[0])) / 864e5) * dayW
    }
    first.current = days[0]
  }, [days[0]])   // eslint-disable-line react-hooks/exhaustive-deps
  // A day asked for (today, a month): it at the left edge, the day before showing.
  useLayoutEffect(() => {
    const el = box.current, i = aim ? dayIdx(days, aim.day) : -1
    // Not before the width is known: a day is 90px wide till then, and the place would be another day's.
    if (el && i >= 0 && size.w) el.scrollTo({ left: Math.max(0, (i - 1) * dayW), behavior: aim.smooth ? 'smooth' : 'auto' })
  }, [aim?.n, size.w > 0])   // eslint-disable-line react-hooks/exhaustive-deps

  // ── dragging: what is held, how far it has gone, and what that makes of it.
  const clockBox = useRef(null)
  const held = useRef(null)          // { ev, what, x, y, moved }
  const dragged = useRef(false)      // a drag just ended: its click is not a pick
  const [mv, setMv] = useState(null) // { key, days, mins }: the one being moved, drawn there
  const grab = (e, ev, what, key) => {
    if (e.button !== 0 || e.metaKey || e.ctrlKey || ev.occ || ev.copy || ev.ext || !onMove) return
    e.preventDefault()
    held.current = { ev, what, key, x: e.clientX, y: e.clientY, moved: false }
  }
  const step = useRef({})
  step.current = { dayW, span: hours[1] - hours[0], h: clockBox.current?.clientHeight || 1 }
  useEffect(() => {
    const move = (e) => {
      const g = held.current
      if (!g) return
      const dx = e.clientX - g.x, dy = e.clientY - g.y
      if (!g.moved && Math.abs(dx) + Math.abs(dy) < 5) return
      if (!g.moved) { g.moved = true; barProps(g.ev).onMouseLeave?.() }
      const { dayW: w, span, h } = step.current
      const edge = g.what === 'end' || g.what === 'begin' ? g.what : ''     // an edge: the day stays
      const days = edge ? 0 : Math.round(dx / w)
      const mins = edge || g.what === 'clock' || g.what === 'talk' ? Math.round(((dy / h) * span * 60) / 15) * 15 : 0
      g.days = days; g.mins = mins
      setMv((m) => (m?.key === g.key && m.days === days && m.mins === mins ? m : { key: g.key, days, mins, edge }))
    }
    const up = () => {
      const g = held.current
      held.current = null
      if (!g?.moved) return
      dragged.current = true
      const patch = g.what === 'end' || g.what === 'begin' ? stretched(g.ev.r, cal.clock, g.mins || 0, g.what) : shifted(g.ev.r, movesOf(cal, g.what), g.days || 0, g.mins || 0)
      if (Object.keys(patch).length) Promise.resolve(onMove(g.ev.r, patch)).finally(() => setMv(null))
      else setMv(null)
    }
    window.addEventListener('mousemove', move)
    window.addEventListener('mouseup', up)
    return () => { window.removeEventListener('mousemove', move); window.removeEventListener('mouseup', up) }
  }, [cal, onMove])   // eslint-disable-line react-hooks/exhaustive-deps
  const off = (key) => (mv?.key === key ? mv : null)

  // ── lighting: the day and the hour under a press on the clock's ground.
  const [lit, setLit] = useState(null)   // { d0, d1, h0, h1 }: day indices, whole hours
  const sweep = useRef(null)             // the press a drag began at: { i, h }
  const cellAt = (e) => {
    const r = clockBox.current.getBoundingClientRect(), [a, b] = hours
    const i = Math.floor((e.clientX - r.left - GUT) / dayW)
    const h = Math.floor(a + ((e.clientY - r.top) / r.height) * (b - a))
    return { i: Math.max(0, Math.min(days.length - 1, i)), h: Math.max(a, Math.min(b - 1, h)), gut: e.clientX - box.current.getBoundingClientRect().left < GUT }
  }
  const cellRef = useRef(cellAt)
  cellRef.current = cellAt
  useEffect(() => {
    const move = (e) => { if (sweep.current) setLit(litOf(sweep.current, cellRef.current(e))) }
    const up = () => { sweep.current = null }
    window.addEventListener('mousemove', move)
    window.addEventListener('mouseup', up)
    return () => { window.removeEventListener('mousemove', move); window.removeEventListener('mouseup', up) }
  }, [])
  const inLit = (c) => lit && c.i >= lit.d0 && c.i <= lit.d1 && c.h >= lit.h0 && c.h <= lit.h1
  const ground = {
    onMouseDown: (e) => {
      if (e.button !== 0) return
      const c = cellAt(e)
      if (c.gut) return
      e.preventDefault()
      // The one lit cell pressed again: dark.
      if (lit && lit.d0 === lit.d1 && lit.h0 === lit.h1 && inLit(c)) { setLit(null); return }
      sweep.current = c
      setLit(litOf(c, c))
    },
    // A new record: over what is lit, if the press is on it — else at that day and hour.
    onContextMenu: (e) => {
      const c = cellAt(e)
      if (c.gut || !onNew || !clock) return
      e.preventDefault()
      const x = inLit(c) ? lit : litOf(c, c)
      onNew({ [cal.start]: days[x.d0], ...(x.d1 > x.d0 && cal.end ? { [cal.end]: days[x.d1] } : {}),
        [clock.start]: hhmm(x.h0 * 60), ...(clock.end ? { [clock.end]: hhmm(Math.min(23 * 60 + 59, (x.h1 + 1) * 60)) } : {}) })
      setLit(null)
    },
  }

  const [lo, hi] = hours
  const pct = (h) => `${((h - lo) / (hi - lo)) * 100}%`
  // The bars may take the band but for three lines of items; more than that fold into "+n".
  const lanes = Math.max(1, Math.floor((lowH - 4) / LANE) - 3)
  const name = (ev) => ev.bare ?? ev.label          // the name without its time
  const left = (i) => GUT + i * dayW
  const litCol = lit && <i className="rl-tl-lit" style={{ left: left(lit.d0), width: (lit.d1 - lit.d0 + 1) * dayW, top: 0, bottom: 0 }} />
  const cls = (ev) => `${picked?.has(ev.base || ev.id) ? ' on' : ''}${editing?.has(ev.base || ev.id) ? ' editing' : ''}`
  // The month's press, but a left-button drag here moves rather than copies.
  const props = (ev, what, key) => {
    const p = { ...barProps(ev) }
    const down = p.onMouseDown
    p.onMouseDown = (e) => { if (e.button === 0 && !e.metaKey && !e.ctrlKey && !ev.ext) { e.stopPropagation(); grab(e, ev, what, key) } else down?.(e) }
    return p
  }
  const hidden = new Map()
  for (const x of bars) if (x.lane >= lanes) for (let i = x.a; i <= x.b; i++) hidden.set(i, (hidden.get(i) || 0) + 1)
  // How many lanes each day's bars take: its items begin under them.
  const used = new Map()
  for (const x of bars) for (let i = x.a; i <= x.b; i++) used.set(i, Math.max(used.get(i) || 0, Math.min(lanes, x.lane + 1) + (x.lane >= lanes ? 1 : 0)))

  return (
    <div className={`rl-tl${mv ? ' moving' : ''}`} ref={box} onScroll={onScroll}
      onMouseDown={(e) => { if (e.button === 1 && onToday) { e.preventDefault(); onToday() } }}
      onClickCapture={(e) => { if (dragged.current) { dragged.current = false; e.stopPropagation() } }}>
      <div className="rl-tl-in" style={{ width: GUT + days.length * dayW, '--dayw': `${dayW}px` }}>
        <div className="rl-tl-days" style={{ height: HEAD }}>
          <div className="rl-tl-gut" />
          {days.map((d, i) => {
            const dt = new Date(`${d}T00:00:00`), first = dt.getDate() === 1
            return (
              <span key={d} className={`rl-tl-day${d === today ? ' today' : ''}${[0, 6].includes(dt.getDay()) ? ' rest' : ''}${first ? ' first' : ''}`}
                style={{ left: left(i), width: dayW }}>
                {first ? tr('rk_tl_month_day', dt.getMonth() + 1, dt.getDate()) : dt.getDate()} <small>{tr('rk_tl_dow', dt.getDay())}</small>
              </span>
            )
          })}
        </div>
        {/* ½: the clock. */}
        <div className="rl-tl-clock" ref={clockBox} style={{ height: bandH / 2 }} {...ground}>
          {/* The hours, in a column that stays at the left over what scrolls under it. */}
          <div className="rl-tl-gut">
            {Array.from({ length: 24 }, (_, h) => (
              <span key={h} className={`${h < lo || h >= hi ? 'off' : ''}${h === lo ? ' top' : ''}`} style={{ top: pct(h) }}>{String(h).padStart(2, '0')}</span>
            ))}
          </div>
          <div className="rl-tl-cols">{days.map((d, i) => <i key={d} className={d === today ? 'today' : ''} style={{ left: left(i), width: dayW }} />)}</div>
          {litCol}
          {lit && <i className="rl-tl-lit" style={{ left: GUT, right: 0, top: pct(lit.h0), height: `calc(${pct(lit.h1 + 1)} - ${pct(lit.h0)})` }} />}
          {Array.from({ length: 25 }, (_, h) => (
            <div key={h} className={`rl-tl-hour${h < lo || h > hi ? ' off' : ''}${[9, 13, 18].includes(h) ? ' mark' : ''}`} style={{ top: pct(h) }} />
          ))}
          {dayIdx(days, now.day) >= 0 && now.hour != null && (
            <div className="rl-tl-now" style={{ left: left(dayIdx(days, now.day)), width: dayW, top: pct(now.hour) }} />
          )}
          {timed.map(({ ev, i, what, start, end, col, cols }) => {
            const key = `${ev.id}:${what}`, o = off(key), d = o ? o.days : 0, m = o ? o.mins / 60 : 0
            const top = o?.edge === 'end' ? start : o?.edge === 'begin' ? Math.max(0, Math.min(Math.max(start, end - 0.25), start + m)) : start + m
            const foot = o?.edge === 'end' ? Math.max(start + 0.25, end + m) : o?.edge === 'begin' ? end : end + m
            const whole = o && !o.edge                      // carried: the day's whole width, not its column
            const own = what === 'clock' && !ev.occ && onMove
            // Tall enough for a grip at each end and something to carry it by between them.
            const tall = ((end - start) / (hi - lo)) * (bandH / 2) >= 18
            return (
              <div key={key} className={`rl-tl-block ${what}${ev.hatch ? ' hatch' : ''}${o ? ' held' : ''}${cls(ev)}`} title={ev.label}
                style={{ '--c': ev.color, left: left(i + d) + 2 + (whole ? 0 : (col * (dayW - 4)) / cols), width: whole ? dayW - 6 : (dayW - 4) / cols - 2,
                  top: pct(top), height: `calc(${pct(foot)} - ${pct(top)})` }}
                {...props(ev, what, key)}>
                {name(ev)}
                {own && tall && (
                  <b className="rl-tl-grip top" title={tr('rk_move_start')}
                    onMouseDown={(e) => { if (e.button !== 0) return; e.stopPropagation(); grab(e, ev, 'begin', key) }} />
                )}
                {own && (
                  <b className="rl-tl-grip" title={tr('rk_move_end')}
                    onMouseDown={(e) => { if (e.button !== 0) return; e.stopPropagation(); grab(e, ev, 'end', key) }} />
                )}
              </div>
            )
          })}
        </div>
        {/* ½: no time of day — the bars, and under each day's bars what is not a record here. */}
        <div className="rl-tl-band" style={{ height: lowH }}>
          <div className="rl-tl-gut" />
          <div className="rl-tl-cols">{days.map((d, i) => <i key={d} className={d === today ? 'today' : ''} style={{ left: left(i), width: dayW }} />)}</div>
          {litCol}
          {days.map((d, i) => outside.has(i) && (
            <div key={d} className="rl-tl-cell" style={{ left: left(i), width: dayW, top: (used.get(i) || 0) * LANE + 2 }}>
              {outside.get(i).map((ev) => (
                <div key={ev.id} className={`rl-tl-item${typeof ev.ext?.done === 'boolean' ? ' todo' : ''}${ev.ext?.done ? ' done' : ''}${ev.ext?.urgent && !ev.ext.done ? ' urgent' : ''}`} style={{ '--c': ev.color }} {...props(ev)}>
                  {typeof ev.ext?.done === 'boolean' && <i className={`rl-cal-box${ev.ext.done ? '' : ' open'}`} title={tr('rk_todo_tick')}>{ev.ext.done ? '☑' : ''}</i>}
                  {ev.label}
                </div>
              ))}
            </div>
          ))}
          {bars.filter((x) => x.lane < lanes).map(({ ev, p, a, b, lane }) => {
            const key = `${ev.id}:${p.key}`, o = off(key)
            return (
              <div key={key} className={`rl-tl-bar${ev.hatch ? ' hatch' : ''}${ev.paper ? ' paper' : ''}${ev.framed ? ' framed' : ''}${o ? ' held' : ''}${cls(ev)}`} title={ev.label}
                style={{ '--c': ev.color, left: left(a + (o ? o.days : 0)) + 2, width: (b - a + 1) * dayW - 4, top: 2 + lane * LANE }} {...props(ev, p.key, key)}>
                <span className="rl-cal-fill">
                  {Array.from({ length: b - a + 1 }, (_, k) => { const d = days[a + k]; return <i key={d} className={`lv${levelOf(ev, d)}${missOf(ev, d) ? ' miss' : ''}`} /> })}
                </span>
                <span className="rl-tl-name">{ev.online && <i className="rl-cal-online" />}{name(ev)}</span>
              </div>
            )
          })}
          {[...hidden].map(([i, n]) => <span key={i} className="rl-tl-more" style={{ left: left(i), width: dayW, top: 2 + lanes * LANE }}>{tr('rk_tl_more', n)}</span>)}
        </div>
      </div>
    </div>
  )
}

function addDay(d, n = 1) {
  const t = new Date(`${d}T00:00:00Z`)
  t.setUTCDate(t.getUTCDate() + n)
  return t.toISOString().slice(0, 10)
}
