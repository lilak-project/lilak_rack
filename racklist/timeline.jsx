import './strings.js'
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { tr } from 'lilak-ui/i18n.jsx'

/**
 * The calendar's Timeline mode: the days left to right, one after another, and
 * under each day three bands —
 *
 *   ⅔  the clock: what has a time of day (calendar.clock), drawn at that time,
 *      and the talk (calendar.mark) at its time, banded as the month bands it.
 *      09–18 is shown; when the days on screen (once the scroll stops) hold
 *      something before 09 or after 18, the band opens as far as that reaches,
 *      slowly, in place — the band keeps its height, the hours shrink. Lines
 *      at 09, 13 and 18 part the morning, the afternoon and the evening.
 *   ⅓  what has no time (or runs over several days) and what is not a record
 *      here, in one band: the bars on top, in lanes, painted as the month
 *      paints them — the trip light gray, the record's days in its colour, the
 *      talk's day banded (a timed record's trip is a bar here too) — and under
 *      each day's bars that day's items from another calendar and a note's
 *      to-dos, in what room the bars leave.
 *
 * The two bands share the height — two thirds and a third to begin with — and each grows
 * as far as what it holds needs: the clock until the shortest block on screen
 * has room for a line of its name (hourFor), the lower band until the longest
 * day's items are all in it. What then no longer fits scrolls up and down, the
 * days' names staying at the top — and the lower band staying at the foot, as
 * much of it as two fifths of the height (the rest of it comes with the last of
 * the scroll), so what has no time is in sight whatever hour the clock is at.
 * A gap parts the two.
 *
 * The hour's height (scaleFor): tall enough for the shortest block on screen to
 * hold a line. But where that leaves more than four in five of the blocks two
 * lines tall or more — a few short ones among many longer — the hour is as tall
 * as those longer ones need for one line, and a shorter one is drawn a line
 * tall all the same, beside the block it then runs into: the day in two halves.
 * If a day would need more than two, the first height stands.
 *
 * Four days fill the width, or seven (`per`). A day asked for (Today) comes with
 * half of the day before it showing; and if it is today, the clock is scrolled
 * to now where now is out of sight.
 *
 * Only the days near the screen have their blocks and items drawn (WIN days
 * to either side): the rest come as the scroll nears them. Coming in, the bands
 * are drawn at their size at once — nothing slides (`ready` comes after the
 * first look, and only then do the slides in rack.css apply). Later, when the
 * hours shown change, the bands slide to their new size in a quarter of a
 * second, the blocks plain gray boxes with no names meanwhile (`settling`). A name here has no time (`ev.at` is the month's): where
 * it stands says it.
 *
 * It draws what RackCalendar has worked out (its `events`) and answers a press
 * the way the month does (`barProps`). Dragging moves: a block to another day
 * and time (15 minutes a step), a bar to another day, a talk on its own; a
 * block's lower edge, dragged, moves its end, its upper edge its start. The
 * wheel pressed goes back to today (`onToday`), as in the month. What is moved is put to
 * `onMove(rec, patch)`; one day of a repeating record is not. A line across
 * all the days, behind the blocks, says what time it is (in `zone`, as the
 * times are), the time written at its left; what is over by then is faint
 * (unless `dim` is off), and what is on now has a frame (whenOf).
 *
 * A press on the clock's ground lights that day's column and that hour's row
 * (a drag: as many as it crosses), darker where they meet; they stay lit, and
 * a right-click makes a new record there (`onNew(seed)`). A press on the ground
 * of the band under the clock lights whole days the same way, and the record a
 * right-click makes there has no time: it lasts the day. The hours stand in a
 * column of their own at the left, over whatever scrolls under it; in the band
 * under the clock that column says what the band is ("All day").
 *
 *   calendar.clock: { start: 'startTime', end: 'endTime', mark: 'talkTime' }
 */

const GUT = 44          // px: the hours down the left
const HEAD = 24         // px: the days' names
const LANE = 22         // px: one bar in the band with no time
const DAY_MIN = 90      // px: a day never narrower than this, whatever the width
const GAP = 10          // px: between the clock and the band under it
const LINE = 18         // px: one line of a block's name, with its padding
const WIN = 10          // days drawn beyond each side of the screen
const SETTLE = 300      // ms: the bands' slide (.25s in rack.css), and a little
const STILL = 120       // ms: a width that has not changed for this long is the new width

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

/** How tall an hour must be (px) for the shortest of these blocks to hold one
 *  line of its name — a block shorter than ten minutes counting as ten, so an
 *  hour is never more than six lines. 0 with no blocks. */
export const hourFor = (blocks, line = LINE) => (blocks.length
  ? line / Math.max(1 / 6, Math.min(...blocks.map((b) => b.end - b.start))) : 0)

/** The hour's height for these days' blocks (`byDay`: a list of blocks per day), and how
 *  short a block may be drawn: { hour px, minDur hours }.
 *  - `floor`: the height an hour has anyway (the band's share of the screen).
 *  - First, tall enough for the shortest block to hold a line (hourFor).
 *  - If more than four in five of the blocks are then two lines or more, the hour is only as
 *    tall as the shortest of THOSE needs for one line; a shorter block is drawn one line tall
 *    (minDur) and stands beside what it runs into. Unless a day then needs more than two
 *    columns: the first height stands. */
export function scaleFor(byDay, floor = 0, line = LINE) {
  const all = byDay.flat()
  const first = { hour: Math.max(floor, hourFor(all, line)), minDur: 0 }
  if (!all.length) return first
  const tall = all.filter((b) => (b.end - b.start) * first.hour >= 2 * line - 1e-6)
  if (tall.length / all.length <= 0.8) return first
  const hour = Math.max(floor, line / Math.min(...tall.map((b) => b.end - b.start)))
  if (hour >= first.hour) return first
  const minDur = line / hour
  const fits = byDay.every((day) => packColumns(day.map((b) => ({ start: b.start, end: Math.max(b.end, b.start + minDur) }))).every((b) => b.cols <= 2))
  return fits ? { hour, minDur } : first
}

/** The days and hours lit between two presses: { d0, d1, h0, h1 }, each pair in order. */
export const litOf = (a, b) => ({ d0: Math.min(a.i, b.i), d1: Math.max(a.i, b.i), h0: Math.min(a.h, b.h), h1: Math.max(a.h, b.h) })
/** The same from a press in the band under the clock: whole days, no hours (`all`). */
export const litDays = (a, b) => ({ d0: Math.min(a.i, b.i), d1: Math.max(a.i, b.i), all: true })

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

/** Where a block stands to now: 'past' once it has ended, 'now' while it is on, '' before.
 *  `day` its day, `start`/`end` its hours; `now` { day, hour }. */
export function whenOf(day, start, end, now) {
  if (!now?.day || now.hour == null) return ''
  if (day < now.day || (day === now.day && end <= now.hour)) return 'past'
  return day === now.day && start <= now.hour ? 'now' : ''
}

/** The day and the hour it is now, as a clock in `zone` reads (the browser's with none). */
export function nowIn(zone, at = new Date()) {
  const read = (o) => at.toLocaleString('sv-SE', o).split(' ')
  let got
  // A zone this browser does not know (a name kept from another one) is a RangeError: the browser's own clock then.
  try { got = read(zone ? { timeZone: zone } : undefined) } catch { got = read() }
  return { day: got[0], hour: hourOf(got[1]) }
}

/** `run`, once what calls it has been quiet for `ms`: of a burst of calls, the last alone. `.stop()` drops one waiting. */
export function lastOnly(run, ms) {
  let t
  const f = (...a) => { clearTimeout(t); t = setTimeout(() => run(...a), ms) }
  f.stop = () => clearTimeout(t)
  return f
}

const dayIdx = (days, d) => {
  if (!days.length) return -1
  const i = Math.round((Date.parse(d) - Date.parse(days[0])) / 864e5)
  return i >= 0 && i < days.length ? i : -1
}

export function RackTimeline({ days, events, cal, zone, holidays = {}, ownDays, today, barProps, picked, editing, aim, onEdge, onAt, onMove, onNew, onToday, per = 4, dim = true }) {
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
    const fit = () => setSize((s) => (s.w === el.clientWidth && s.h === el.clientHeight ? s : { w: el.clientWidth, h: el.clientHeight }))
    // A width still changing (the portal's sidebar sliding open beside the service: a new width every
    // frame) is not followed step by step — each step would set every day and block anew. The days
    // keep their width until it has been still a moment (STILL), and are set once.
    const later = lastOnly(fit, STILL)
    const ro = new ResizeObserver(later)
    ro.observe(el)
    fit()
    return () => { ro.disconnect(); later.stop() }
  }, [])
  const [minDur, setMinDur] = useState(0)        // hours: no block is drawn shorter (scaleFor)
  const dayW = Math.max(DAY_MIN, (size.w - GUT) / per)
  const bandH = Math.max(0, size.h - HEAD - GAP)   // what the two bands share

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
    // `end` is the end as drawn — no block shorter than minDur (scaleFor) — and `end0` the record's own.
    const drawn = (t) => ({ ...t, end0: t.end, end: Math.max(t.end, t.start + minDur) })
    return { timed: [...byDay.values()].flatMap((day) => packColumns(day.map(drawn))), bars: laneBars(bars), outside }
  }, [events, days, clock, minDur])

  // The hours shown: those of the days on screen, worked out once the scroll stops.
  const [hours, setHours] = useState([9, 18])
  const [hourMin, setHourMin] = useState(0)     // px: an hour no shorter than this (hourFor)
  const [lowNeed, setLowNeed] = useState(0)     // px: what the lower band's days on screen hold
  const settle = useRef(0)
  // The days whose blocks and items are drawn: those on screen and WIN to either side.
  const [win, setWin] = useState(() => { const i = Math.max(0, dayIdx(days, aim?.day || today)); return [i - WIN - 1, i + per + WIN] })
  const begun = useRef(false)        // the first look has been taken (below, once the width is known)
  const sync = () => {
    const el = box.current
    if (!el || !dayW) return
    const i0 = Math.floor(el.scrollLeft / dayW)
    setWin((w) => (i0 - w[0] < 4 || w[1] - (i0 + per) < 4 ? [i0 - WIN, i0 + per + WIN] : w))
  }
  // Plain boxes while the bands slide to their size; the names after.
  const [settling, setSettling] = useState(false)
  const [ready, setReady] = useState(false)      // the first look is done: from now on a change of size slides
  const settled = useRef(0)
  const now0 = useRef({ hours: '', min: -1 })
  const look = () => {
    const el = box.current
    if (!el || !dayW) return
    sync()                       // the days drawn are those on screen, whatever brought it here
    const i0 = Math.floor(el.scrollLeft / dayW), i1 = Math.ceil((el.scrollLeft + el.clientWidth - GUT) / dayW)
    const seen = timed.filter((t) => t.i >= i0 && t.i <= i1)
    const real = seen.map((t) => ({ i: t.i, start: t.start, end: t.end0 }))
    const [lo, hi] = hoursFor(real)
    const byDay = [...real.reduce((m, t) => m.set(t.i, [...(m.get(t.i) || []), t]), new Map()).values()]
    const scale = scaleFor(byDay, ((bandH * 2) / 3) / (hi - lo))
    const min = scale.hour
    setMinDur(scale.minDur)
    // The bands are about to slide: plain boxes until they are there.
    const slides = begun.current && (now0.current.hours !== `${lo}-${hi}` || now0.current.min !== min)
    now0.current = { hours: `${lo}-${hi}`, min }
    if (slides) setSettling(true)
    clearTimeout(settled.current)
    settled.current = setTimeout(() => setSettling(false), slides ? SETTLE : 0)
    setHours((h) => (h[0] === lo && h[1] === hi ? h : [lo, hi]))
    setHourMin(min)
    // Asked for today: now in sight too, once the bands have their size — a third of the way down
    // what shows of the clock, unless it is in sight already.
    if (toNow.current) {
      toNow.current = false
      const at = nowIn(zone)
      if (at.hour != null && at.hour >= lo && at.hour <= hi) {
        setTimeout(() => {
          const clockH = Math.max((bandH * 2) / 3, min * (hi - lo))
          const y = HEAD + ((at.hour - lo) / (hi - lo)) * clockH
          const low = el.querySelector('.rl-tl-band')
          const shows = el.clientHeight - HEAD - (low ? Math.max(0, el.getBoundingClientRect().bottom - low.getBoundingClientRect().top) : 0)
          if (y < el.scrollTop + HEAD || y > el.scrollTop + HEAD + shows) el.scrollTo({ top: Math.max(0, y - HEAD - shows / 3), behavior: 'smooth' })
        }, slides ? SETTLE : 0)
      }
    }
    // The lower band: as tall as the fullest day on screen — its bars' lanes, and its items under them.
    let need = 0
    for (const c of el.querySelectorAll('.rl-tl-cell')) {
      const i = Number(c.dataset.i)
      if (i >= i0 && i <= i1) need = Math.max(need, c.offsetTop + c.offsetHeight)
    }
    for (const b of el.querySelectorAll('.rl-tl-bar')) need = Math.max(need, b.offsetTop + b.offsetHeight)
    setLowNeed(Math.ceil(need) + 6)
    onAt?.(days[Math.min(days.length - 1, i0 + 1)] || '')
    // More days before the left edge is reached, or after the right.
    if (el.scrollLeft < el.clientWidth) onEdge?.(-1)
    else if (el.scrollWidth - el.scrollLeft - el.clientWidth < el.clientWidth) onEdge?.(1)
  }
  const onScroll = () => { sync(); clearTimeout(settle.current); settle.current = setTimeout(look, 180) }
  useEffect(() => () => { clearTimeout(settle.current); clearTimeout(settled.current) }, [])
  useEffect(() => {
    const t = setTimeout(() => { if (begun.current) look() }, 0)
    return () => clearTimeout(t)
  }, [timed, bars, outside, dayW])   // eslint-disable-line react-hooks/exhaustive-deps

  // A new width for a day (the window's): the view stays on the days it was on.
  const wasW = useRef(dayW)
  useLayoutEffect(() => {
    const el = box.current
    if (el && wasW.current && dayW !== wasW.current) { el.scrollLeft = (el.scrollLeft / wasW.current) * dayW; sync() }
    wasW.current = dayW
  }, [dayW])
  // Days added at the front: the view stays on the days it was on.
  const first = useRef(days[0])
  useLayoutEffect(() => {
    const el = box.current
    if (el && first.current && days[0] && days[0] < first.current) {
      el.scrollLeft += Math.round((Date.parse(first.current) - Date.parse(days[0])) / 864e5) * dayW
      sync()                      // the days' numbers have all moved up: the window with them
    }
    first.current = days[0]
  }, [days[0]])   // eslint-disable-line react-hooks/exhaustive-deps
  // A day asked for (today, a month): it near the left edge, half of the day before showing.
  const toNow = useRef(false)        // it is today that was asked for: the next look brings now in sight
  useLayoutEffect(() => {
    const el = box.current, i = aim ? dayIdx(days, aim.day) : -1
    // Not before the width is known: a day is 90px wide till then, and the place would be another day's.
    if (el && i >= 0 && size.w) {
      const left = Math.max(0, (i - 0.5) * dayW)
      toNow.current = aim.day === nowIn(zone).day
      el.scrollTo({ left, behavior: aim.smooth ? 'smooth' : 'auto' })
      // Already there: no scroll comes to bring the look that scrolls to now.
      if (Math.abs(el.scrollLeft - left) < 2) { clearTimeout(settle.current); settle.current = setTimeout(look, 180) }
    }
  }, [aim?.n, size.w > 0])   // eslint-disable-line react-hooks/exhaustive-deps
  // Coming in: the first look before anything is painted, so the bands are there at their size
  // at once; two frames later the slides are let on (`ready`), for what changes from then.
  useLayoutEffect(() => {
    if (!size.w || begun.current) return undefined
    look()
    begun.current = true
    const f = requestAnimationFrame(() => requestAnimationFrame(() => setReady(true)))
    return () => cancelAnimationFrame(f)
  }, [size.w > 0])   // eslint-disable-line react-hooks/exhaustive-deps

  // ── dragging: what is held, how far it has gone, and what that makes of it.
  const clockBox = useRef(null)
  const held = useRef(null)          // { ev, what, x, y, moved }
  const dragged = useRef(false)      // a drag just ended: its click is not a pick
  const [mv, setMv] = useState(null) // { key, days, mins }: the one being moved, drawn there
  const grab = (e, ev, what, key) => {
    if (e.button !== 0 || e.altKey || e.metaKey || e.ctrlKey || ev.occ || ev.copy || ev.ext || !onMove) return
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
  const [lit, setLit] = useState(null)   // { d0, d1, h0, h1 }: day indices, whole hours — or { d0, d1, all }: whole days
  const sweep = useRef(null)             // the press a drag began at: { i, h } (and `all` from the lower band)
  const cellAt = (e) => {
    const r = clockBox.current.getBoundingClientRect(), [a, b] = hours
    const i = Math.floor((e.clientX - r.left - GUT) / dayW)
    const h = Math.floor(a + ((e.clientY - r.top) / r.height) * (b - a))
    return { i: Math.max(0, Math.min(days.length - 1, i)), h: Math.max(a, Math.min(b - 1, h)), gut: e.clientX - box.current.getBoundingClientRect().left < GUT }
  }
  const cellRef = useRef(cellAt)
  cellRef.current = cellAt
  useEffect(() => {
    const move = (e) => { if (sweep.current) setLit((sweep.current.all ? litDays : litOf)(sweep.current, cellRef.current(e))) }
    const up = () => { sweep.current = null }
    window.addEventListener('mousemove', move)
    window.addEventListener('mouseup', up)
    return () => { window.removeEventListener('mousemove', move); window.removeEventListener('mouseup', up) }
  }, [])
  const inLit = (c) => lit && !lit.all && c.i >= lit.d0 && c.i <= lit.d1 && c.h >= lit.h0 && c.h <= lit.h1
  const ground = {
    onMouseDown: (e) => {
      if (e.button !== 0) return
      const c = cellAt(e)
      if (c.gut) return
      e.preventDefault()
      // The one lit cell pressed again: dark.
      if (lit && !lit.all && lit.d0 === lit.d1 && lit.h0 === lit.h1 && inLit(c)) { setLit(null); return }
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
  // The same on the ground of the band under the clock: whole days, and a record with no time.
  const inDays = (c) => lit?.all && c.i >= lit.d0 && c.i <= lit.d1
  const ground2 = {
    onMouseDown: (e) => {
      if (e.button !== 0) return
      const c = cellAt(e)
      if (c.gut) return
      e.preventDefault()
      if (lit?.all && lit.d0 === lit.d1 && inDays(c)) { setLit(null); return }     // the one lit day pressed again: dark
      sweep.current = { ...c, all: true }
      setLit(litDays(c, c))
    },
    onContextMenu: (e) => {
      const c = cellAt(e)
      if (c.gut || !onNew) return
      e.preventDefault()
      const x = inDays(c) ? lit : litDays(c, c)
      onNew({ [cal.start]: days[x.d0], ...(x.d1 > x.d0 && cal.end ? { [cal.end]: days[x.d1] } : {}) })
      setLit(null)
    },
  }

  const [lo, hi] = hours
  const pct = (h) => `${((h - lo) / (hi - lo)) * 100}%`
  const nowOn = now.hour != null && now.hour >= lo && now.hour <= hi      // the line is within the hours shown
  // The two bands: two thirds of the height for the clock and a third under it, and each as much more as it needs.
  const clockH = Math.max((bandH * 2) / 3, hourMin * (hi - lo))
  const lowH = Math.max(bandH - clockH, lowNeed, 3 * LANE)
  // How much of the lower band stays in sight at the foot while the clock scrolls: two fifths of the height at most.
  const lowUnder = Math.max(0, lowH - Math.max(3 * LANE, size.h * 0.4))
  const lanes = 99                                  // the band grows for its bars: none fold into "+n"
  const left = (i) => GUT + i * dayW
  const litCol = lit && <i className="rl-tl-lit" style={{ left: left(lit.d0), width: (lit.d1 - lit.d0 + 1) * dayW, top: 0, bottom: 0 }} />
  const cls = (ev) => `${picked?.has(ev.base || ev.id) ? ' on' : ''}${editing?.has(ev.base || ev.id) ? ' editing' : ''}`
  // The month's press, but a left-button drag here moves rather than copies.
  const props = (ev, what, key) => {
    const p = { ...barProps(ev) }
    const down = p.onMouseDown
    p.onMouseDown = (e) => { if (e.button === 0 && !e.altKey && !e.metaKey && !e.ctrlKey && !ev.ext) { e.stopPropagation(); grab(e, ev, what, key) } else down?.(e) }
    return p
  }
  const hidden = new Map()
  for (const x of bars) if (x.lane >= lanes) for (let i = x.a; i <= x.b; i++) hidden.set(i, (hidden.get(i) || 0) + 1)
  // How many lanes each day's bars take: its items begin under them.
  const used = new Map()
  for (const x of bars) for (let i = x.a; i <= x.b; i++) used.set(i, Math.max(used.get(i) || 0, Math.min(lanes, x.lane + 1) + (x.lane >= lanes ? 1 : 0)))

  return (
    <div className={`rl-tl${mv ? ' moving' : ''}${settling ? ' settling' : ''}${ready ? ' ready' : ''}`} ref={box} onScroll={onScroll}
      onMouseDown={(e) => { if (e.button === 1 && onToday) { e.preventDefault(); onToday() } }}
      onClickCapture={(e) => { if (dragged.current) { dragged.current = false; e.stopPropagation() } }}>
      <div className="rl-tl-in" style={{ width: GUT + days.length * dayW, '--dayw': `${dayW}px` }}>
        <div className="rl-tl-days" style={{ height: HEAD }}>
          <div className="rl-tl-gut" />
          {days.map((d, i) => {
            const dt = new Date(`${d}T00:00:00`), first = dt.getDate() === 1
            return (
              <span key={d} className={`rl-tl-day${d === today ? ' today' : ''}${[0, 6].includes(dt.getDay()) ? ' rest' : ''}${first ? ' first' : ''}${holidays[d] ? ' hol' : ''}${ownDays?.has(d) ? ' own' : ''}`}
                style={{ left: left(i), width: dayW }} title={holidays[d] || undefined}>
                {first ? tr('rk_tl_month_day', dt.getMonth() + 1, dt.getDate()) : dt.getDate()} <small>{tr('rk_tl_dow', dt.getDay())}</small>
                {holidays[d] && <small className="rl-tl-hol"> {holidays[d]}</small>}
              </span>
            )
          })}
        </div>
        {/* ⅔: the clock. */}
        <div className="rl-tl-clock" ref={clockBox} style={{ height: clockH }} {...ground}>
          {/* The hours, in a column that stays at the left over what scrolls under it. */}
          <div className="rl-tl-gut">
            {Array.from({ length: 24 }, (_, h) => (
              <span key={h} className={`${h < lo || h >= hi ? 'off' : ''}${h === lo ? ' top' : ''}`} style={{ top: pct(h) }}>{String(h).padStart(2, '0')}</span>
            ))}
            {nowOn && <span className="now" style={{ top: pct(now.hour) }}>{hhmm(Math.floor(now.hour * 60))}</span>}
          </div>
          <div className="rl-tl-cols">{days.map((d, i) => <i key={d} className={d === today ? 'today' : ''} style={{ left: left(i), width: dayW }} />)}</div>
          {lit && !lit.all && litCol}
          {lit && !lit.all && <i className="rl-tl-lit" style={{ left: GUT, right: 0, top: pct(lit.h0), height: `calc(${pct(lit.h1 + 1)} - ${pct(lit.h0)})` }} />}
          {Array.from({ length: 25 }, (_, h) => (
            <div key={h} className={`rl-tl-hour${h < lo || h > hi ? ' off' : ''}${[9, 13, 18].includes(h) ? ' mark' : ''}`} style={{ top: pct(h) }} />
          ))}
          {/* Now: a line across all the days, under the blocks (they come after it). */}
          {nowOn && <div className="rl-tl-now" style={{ top: pct(now.hour) }} />}
          {timed.filter((t) => t.i >= win[0] && t.i <= win[1]).map(({ ev, i, what, start, end, end0, col, cols }) => {
            const key = `${ev.id}:${what}`, o = off(key), d = o ? o.days : 0, m = o ? o.mins / 60 : 0
            const top = o?.edge === 'end' ? start : o?.edge === 'begin' ? Math.max(0, Math.min(Math.max(start, end - 0.25), start + m)) : start + m
            const foot = o?.edge === 'end' ? Math.max(start + 0.25, end + m) : o?.edge === 'begin' ? end : end + m
            const whole = o && !o.edge                      // carried: the day's whole width, not its column
            const own = what === 'clock' && !ev.occ && onMove
            // Tall enough for a grip at each end and something to carry it by between them.
            const px = ((end - start) / (hi - lo)) * clockH
            const tall = px >= 18
            // Room for fewer than three lines: the name on one, cut with "…" — not broken over two
            // where it is a little longer than the day is wide. (The whole name is in the tooltip.)
            const one = px < 3 * LINE
            // Drawn longer than it lasts (a line tall all the same): how much of its height is its own time.
            const part = end0 != null && end > end0 + 1e-9 ? (end0 - start) / (end - start) : 1
            const at = whenOf(days[i], start, end0 ?? end, now)
            const when = at === 'past' && !dim ? '' : at          // what is over is faint only where asked (`dim`)
            return (
              <div key={key} className={`rl-tl-block ${what}${one ? ' one' : ''}${part < 1 ? ' short' : ''}${when ? ` ${when}` : ''}${ev.hatch ? ' hatch' : ''}${o ? ' held' : ''}${cls(ev)}`}
                style={{ '--c': ev.color, ...(part < 1 ? { '--own': `${part * 100}%` } : {}), left: left(i + d) + 2 + (whole ? 0 : (col * (dayW - 4)) / cols), width: whole ? dayW - 6 : (dayW - 4) / cols - 2,
                  top: pct(top), height: `calc(${pct(foot)} - ${pct(top)})` }}
                {...props(ev, what, key)}>
                {ev.label}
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
        {/* No time of day — the bars, and under each day's bars what is not a record here. Its top edge is the gap. */}
        <div className="rl-tl-band" style={{ height: lowH, borderTopWidth: GAP, bottom: -lowUnder }} {...ground2}>
          <div className="rl-tl-gut"><b>{tr('rk_tl_allday')}</b></div>
          <div className="rl-tl-cols">{days.map((d, i) => <i key={d} className={d === today ? 'today' : ''} style={{ left: left(i), width: dayW }} />)}</div>
          {litCol}
          {days.map((d, i) => i >= win[0] && i <= win[1] && outside.has(i) && (
            <div key={d} data-i={i} className="rl-tl-cell" style={{ left: left(i), width: dayW, top: (used.get(i) || 0) * LANE + 2 }}>
              {outside.get(i).map((ev) => (
                <div key={ev.id} className={`rl-tl-item${typeof ev.ext?.done === 'boolean' ? ' todo' : ''}${ev.ext?.done ? ' done' : ''}${ev.ext?.urgent && !ev.ext.done ? ' urgent' : ''}`} style={{ '--c': ev.color }} {...props(ev)}>
                  {typeof ev.ext?.done === 'boolean' && <i className={`rl-cal-box${ev.ext.done ? '' : ' open'}`} title={tr('rk_todo_tick')}>{ev.ext.done ? '☑' : ''}</i>}
                  {ev.at && <small className="rl-cal-at">{ev.at}</small>}{ev.label}
                </div>
              ))}
            </div>
          ))}
          {bars.filter((x) => x.lane < lanes).map(({ ev, p, a, b, lane }) => {
            const key = `${ev.id}:${p.key}`, o = off(key)
            return (
              <div key={key} className={`rl-tl-bar${dim && days[b] < now.day ? ' past' : ''}${ev.hatch ? ' hatch' : ''}${ev.paper ? ' paper' : ''}${ev.framed ? ' framed' : ''}${o ? ' held' : ''}${cls(ev)}`}
                style={{ '--c': ev.color, left: left(a + (o ? o.days : 0)) + 2, width: (b - a + 1) * dayW - 4, top: 2 + lane * LANE }} {...props(ev, p.key, key)}>
                <span className="rl-cal-fill">
                  {Array.from({ length: b - a + 1 }, (_, k) => { const d = days[a + k]; return <i key={d} className={`lv${levelOf(ev, d)}${missOf(ev, d) ? ' miss' : ''}`} /> })}
                </span>
                <span className="rl-tl-name">{ev.online && <i className="rl-cal-online" />}{ev.label}</span>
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
