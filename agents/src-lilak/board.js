/** Where the cards go — pure, so `node src-lilak/board.check.mjs` holds it to its word. */
const STATES = ['permission', 'waiting', 'working', 'idle', 'auto', 'ended']
const ms = (t) => Date.parse(t || '') || 0
/** What a card waits for: decide | check | working | auto | rest. */
export function needOf(r) {
  if (r.state === 'auto') return 'auto'
  if (r.state === 'permission' || r.asks || r.cat === 'blocked') return 'decide'
  if (r.review || r.cat === 'review_ready') return 'check'
  if (r.state === 'working') return 'working'
  return 'rest'
}
const waitSort = (a, b) => (!!a.seen - !!b.seen) || (ms(a.since || a.at) - ms(b.since || b.at))
const recentSort = (a, b) => ms(b.at) - ms(a.at)

/** Columns for an arrangement other than links: [[key, rows]]. */
export function columns(rows, arr) {
  if (arr === 'state') return STATES.map((s) => [`st_${s}`, rows.filter((r) => (r.state || 'idle') === s).sort(recentSort)])
  const by = (k) => rows.filter((r) => needOf(r) === k)
  const order = arr === 'check' ? ['check', 'decide'] : ['decide', 'check']
  return [...order.map((k) => [k, by(k).sort(waitSort)]), ['working', by('working').sort(recentSort)],
    ['rest', [...by('rest').sort(recentSort), ...by('auto').sort(recentSort)]]]
}

/** Who started whom, as a tree drawn left to right: {pos: Map(id → {col,row}), lines: [[from,to]]}. */
export function tree(rows) {
  const byApp = new Map(rows.filter((r) => r.app).map((r) => [r.app, r]))
  const kids = new Map()
  const roots = []
  for (const r of [...rows].sort(recentSort)) {
    const p = r.parent && byApp.get(r.parent)
    if (p && p !== r) kids.set(p.id, [...(kids.get(p.id) || []), r]); else roots.push(r)
  }
  const pos = new Map(), lines = []
  let row = 0
  const walk = (r, col) => {
    if (pos.has(r.id)) return
    pos.set(r.id, { col, row: row++ })
    for (const k of kids.get(r.id) || []) { lines.push([r.id, k.id]); walk(k, col + 1) }
  }
  roots.forEach((r) => walk(r, 0))
  return { pos, lines }
}


/** The latest alert: of what waits for a decision or a look and is not seen, the one that came last;
 *  with none, the session active last. */
export function latest(rows) {
  const want = rows.filter((r) => !r.seen && ['decide', 'check'].includes(needOf(r)))
  const pool = want.length ? want : rows
  const key = (r) => ms(want.length ? r.since || r.at : r.at)
  return pool.reduce((best, r) => (!best || key(r) > key(best) ? r : best), null)
}
