/** A small diagram written as a ```flow block: boxes and arrows, laid out by
 *  itself, drawn as SVG. Nothing to install — it is meant to be written by a
 *  person or an agent in a line or two:
 *
 *      ```flow
 *      raw data -> reconstruction -> DST
 *      reconstruction -(QA)-> plots
 *      ```
 *
 *  - `A -> B -> C`: a box for each name, an arrow between each two. A name is
 *    the words between the arrows, as written; the same words are the same box.
 *  - `A -(text)-> B`: the arrow says `text`.
 *  - `A <- B` (B points at A), `A <-> B` (both ways), `A -- B` (a plain line);
 *    two dashes make any of them dashed: `-->`, `<--`, `<-->`, `--`, `-(text)-->`;
 *    `=` for the dash makes them thick: `=>`, `==>`, `<=>`, `==`.
 *  - `(name)`: a round box (a start, an end, a state).
 *  - A line with one name and no arrow is a box on its own.
 *  - `name {red}`: that box in a colour — red orange yellow green cyan blue
 *    purple pink gray, or a `#hex`. Said once, anywhere the name is written.
 *  - `down` alone on the first line: top to bottom instead of left to right.
 *  - `# …` is a comment.
 *
 *  Layout: each box goes one step after the furthest box that points at it
 *  (an arrow back, in a loop, is drawn but does not push), and the boxes of a
 *  step stand in a column (a row, `down`) in the order they were first named.
 *  Sizes are in em, so it scales with the text round it (MD, slides). */

/** The colours a box can be said to be: strong enough for its edge, and mixed
 *  thin into the page for its fill (note.css), so they read in dark mode too. */
export const FLOW_COLOURS = {
  red: '#dc2626', orange: '#ea580c', yellow: '#ca8a04', green: '#16a34a', cyan: '#0891b2',
  blue: '#2563eb', purple: '#9333ea', pink: '#db2777', gray: '#64748b', grey: '#64748b',
}
const colourOf = (word) => {
  const k = word.toLowerCase()
  // Own keys only: `{constructor}` is not a colour.
  return Object.hasOwn(FLOW_COLOURS, k) ? FLOW_COLOURS[k] : /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.test(word) ? word : null
}
/** `name {colour}` → [name, colour word]; a name without braces → [name, null].
 *  Read from the end, not by a pattern: a pattern with two lazy runs took
 *  seconds on a line of spaces and froze the page. */
const nameAndColour = (written) => {
  if (!written.endsWith('}')) return [written, null]
  const open = written.lastIndexOf('{')
  const name = written.slice(0, Math.max(open, 0)).trim()
  return open > 0 && name ? [name, written.slice(open + 1, -1).trim()] : [written, null]
}

/** One arrow as written: `<`?, one or two dashes, `(text)` and its dashes, `>`?
 *  A single dash with no head is part of a name (`real-time`). */
const ARROW = /(<?)(--?|==?)(?:\(([^)]*)\)(--?|==?))?(>?)/g
/** A line as names and the arrows between them: [name, arrow, name, arrow, …]. */
function tokens(line) {
  const out = []
  let last = 0
  for (const m of line.matchAll(ARROW)) {
    const [all, lt, d1, label, d2, gt] = m
    if (!lt && !gt && label == null && d1.length < 2) continue
    const d = label != null ? d2 : d1
    out.push(line.slice(last, m.index), {
      label: (label || '').trim(), dashed: d === '--', thick: d[0] === '=',
      head: lt && gt ? 'both' : lt ? 'back' : gt ? 'end' : 'none',
    })
    last = m.index + all.length
  }
  out.push(line.slice(last))
  return out
}

export function readFlow(text) {
  const nodes = [], edges = [], at = new Map()
  let down = false
  const node = (written) => {
    const [said, word] = nameAndColour(written)
    const round = /^\(.+\)$/.test(said)
    const name = round ? said.slice(1, -1).trim() : said
    if (!at.has(name)) { at.set(name, nodes.length); nodes.push({ name }) }
    if (round) nodes[at.get(name)].round = true
    const colour = word != null ? colourOf(word) : null
    if (colour) nodes[at.get(name)].colour = colour
    return at.get(name)
  }
  String(text || '').split('\n').forEach((raw, i) => {
    const line = raw.trim()
    if (!line || line.startsWith('#')) return
    if (i === 0 && /^down$/i.test(line)) { down = true; return }
    const parts = tokens(line)               // name, arrow, name, arrow, name …
    let prev = null
    for (let k = 0; k < parts.length; k += 2) {
      const name = (parts[k] || '').trim()
      if (!name) { prev = null; continue }
      const id = node(name)
      const a = parts[k - 1]
      if (prev != null) {
        // `A <- B` is B pointing at A: stored (and laid out) as B -> A.
        const e = a.head === 'back' ? { from: id, to: prev, label: a.label } : { from: prev, to: id, label: a.label }
        if (a.head === 'both' || a.head === 'none') e.head = a.head
        if (a.dashed) e.dashed = true
        if (a.thick) e.thick = true
        edges.push(e)
      }
      prev = id
    }
  })
  return { nodes, edges, down }
}

/** How wide a name is, in em: a CJK letter is a full em, the rest about half. */
const wide = (s) => [...s].reduce((w, c) => w + (/[ᄀ-ᇿ　-鿿가-힯＀-￯]/.test(c) ? 1 : 0.56), 0)

export function layoutFlow({ nodes, edges, down }) {
  // Steps: longest path from a box nothing points at, skipping arrows back.
  const step = nodes.map(() => 0)
  const into = nodes.map(() => [])
  for (const e of edges) into[e.to].push(e.from)
  const state = nodes.map(() => 0)          // 0 new, 1 on the way, 2 done
  const back = new Set()
  const visit = (v) => {
    state[v] = 1
    let s = 0
    for (const u of into[v]) {
      if (state[u] === 1) { back.add(`${u}>${v}`); continue }
      if (state[u] === 0) visit(u)
      s = Math.max(s, step[u] + 1)
    }
    step[v] = s
    state[v] = 2
  }
  nodes.forEach((_, v) => { if (!state[v]) visit(v) })
  const cols = []
  nodes.forEach((_, v) => { (cols[step[v]] ||= []).push(v) })
  // Within a step, each box beside the boxes it is joined to (the mean place of
  // its neighbours one step back, then one step on, and back again): in the
  // order first named, arrows crossed each other all over a bigger drawing.
  const pos = []
  const place = () => cols.forEach((c) => c.forEach((v, k) => { pos[v] = k - (c.length - 1) / 2 }))
  const near = nodes.map(() => ({ in: [], out: [] }))
  for (const e of edges) {
    if (step[e.from] < step[e.to]) { near[e.to].in.push(e.from); near[e.from].out.push(e.to) }
  }
  const mean = (v, side) => (near[v][side].length ? near[v][side].reduce((t, u) => t + pos[u], 0) / near[v][side].length : pos[v])
  place()
  for (const [side, order] of [['in', 1], ['out', -1], ['in', 1]]) {
    const idx = cols.map((_, i) => i)
    for (const i of order > 0 ? idx : idx.reverse()) {
      const was = new Map(cols[i].map((v) => [v, pos[v]]))
      cols[i].sort((a, b) => mean(a, side) - mean(b, side) || was.get(a) - was.get(b))
      place()
    }
  }

  // Roomy: a box well clear of its words, an arrow long enough to be one —
  // and to hold the longest thing an arrow says (across; down it stands beside).
  const says = Math.max(0, ...edges.map((e) => wide(e.label || '') * 0.85))
  const PAD = 1.2, H = 2.6, GAP_MAIN = Math.max(down ? 2.6 : 3.4, down ? 0 : says + 2), GAP_CROSS = 1.8, M = 0.15
  const w = nodes.map((n) => wide(n.name) + 2 * PAD)
  // Main axis: each step as long as its longest box (across: widest; down: one height).
  const main = cols.map((c) => (down ? H : Math.max(...c.map((v) => w[v]))))
  const cross = cols.map((c) => c.reduce((s, v) => s + (down ? w[v] : H), 0) + GAP_CROSS * (c.length - 1))
  let span = Math.max(0, ...cross)
  // Across the flow first: where each box stands in its step.
  const mid = [], lead = []          // a box's middle across the flow; how far into its step it begins
  cols.forEach((c, i) => {
    let off = M + (span - cross[i]) / 2
    for (const v of c) {
      const size = down ? w[v] : H
      mid[v] = off + size / 2
      lead[v] = down ? 0 : (main[i] - w[v]) / 2
      off += size + GAP_CROSS
    }
  })
  // Then each box level with what it is joined to (the mean of them), kept
  // apart in its step and the step moved as one to sit as near as it can: a
  // step of eight centred against a step of two left long leaning arrows.
  // On from the first step, back from the last, and on again.
  const size = (v) => (down ? w[v] : H)
  const settle = (c, side) => {
    const want = (v) => (near[v][side].length ? near[v][side].reduce((t, u) => t + mid[u], 0) / near[v][side].length : mid[v])
    let edge = -Infinity
    for (const v of c) { mid[v] = Math.max(want(v), edge + size(v) / 2); edge = mid[v] + size(v) / 2 + GAP_CROSS }
    const shift = c.reduce((t, v) => t + want(v) - mid[v], 0) / c.length
    for (const v of c) mid[v] += shift
  }
  for (const [side, order] of [['in', 1], ['out', -1], ['in', 1]]) {
    const idx = cols.map((_, i) => i)
    for (const i of order > 0 ? idx.slice(1) : idx.reverse().slice(1)) settle(cols[i], side)
  }
  const top = nodes.length ? Math.min(...nodes.map((_, v) => mid[v] - size(v) / 2)) : M
  nodes.forEach((_, v) => { mid[v] += M - top })
  span = Math.max(0, ...nodes.map((_, v) => mid[v] + size(v) / 2)) - M
  // Then along it: a step begins a gap after the one before — and further, as
  // far as it takes for no arrow into it to lean more than 45° off the flow
  // (as far along as it goes across). Two boxes close together and far apart
  // sideways made a steep arrow that looked about to fall over.
  const start = []
  cols.forEach((c, i) => {
    let at = i ? start[i - 1] + main[i - 1] + GAP_MAIN : M
    for (const e of edges) {
      if (step[e.to] !== i || step[e.from] >= i) continue
      const u = e.from, from = start[step[u]] + lead[u] + (down ? H : w[u])     // where the arrow leaves
      for (const v of c) if (v === e.to) at = Math.max(at, from + Math.abs(mid[v] - mid[u]) - lead[v])
    }
    start[i] = at
  })
  const box = []
  nodes.forEach((_, v) => {
    const size = down ? w[v] : H
    box[v] = down
      ? { x: mid[v] - size / 2, y: start[step[v]], w: w[v], h: H }
      : { x: start[step[v]] + lead[v], y: mid[v] - size / 2, w: w[v], h: H }
  })
  const end = cols.length ? start[cols.length - 1] + main[cols.length - 1] + M : 1
  const width = down ? span + 2 * M : end
  const height = down ? end : span + 2 * M
  return { box, width: Math.max(width, 1), height: Math.max(height, 1), back }
}

const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]))
const n2 = (x) => Math.round(x * 100) / 100

/** The SVG, as markup. Its colours are the text's (currentColor), so it is
 *  drawn the same on the page, on a slide and in dark mode. */
/** Each drawing's arrowhead under a name of its own: a `url(#…)` finds the
 *  FIRST element of that id in the page, and the first may be in the slides'
 *  hidden measuring page, where it is not drawn. */
let seq = 0
export function flowSvg(text) {
  const flow = readFlow(text)
  if (!flow.nodes.length) return ''
  const mark = `nt-flow-arrow-${seq += 1}`
  const { box, width, height } = layoutFlow(flow)
  const { down } = flow
  const parts = []
  for (const e of flow.edges) {
    const a = box[e.from], b = box[e.to]
    if (!a || !b || e.from === e.to) continue
    // From the side facing the other box to the side facing back.
    const ac = [a.x + a.w / 2, a.y + a.h / 2], bc = [b.x + b.w / 2, b.y + b.h / 2]
    const fwd = down ? bc[1] > ac[1] : bc[0] > ac[0]
    const x1 = down ? ac[0] : (fwd ? a.x + a.w : a.x), y1 = down ? (fwd ? a.y + a.h : a.y) : ac[1]
    const x2 = down ? bc[0] : (fwd ? b.x : b.x + b.w), y2 = down ? (fwd ? b.y : b.y + b.h) : bc[1]
    const head = e.head || 'end'
    const ends = (head === 'end' || head === 'both' ? ` marker-end="url(#${mark})"` : '')
      + (head === 'both' ? ` marker-start="url(#${mark})"` : '')
    parts.push(`<line x1="${n2(x1)}" y1="${n2(y1)}" x2="${n2(x2)}" y2="${n2(y2)}"${ends}${e.dashed ? ' stroke-dasharray=".4 .3"' : ''}${e.thick ? ' class="nt-flow-thick"' : ''}/>`)
    if (e.label) {
      // ON the line, at its middle, with a halo of the page behind it (note.css):
      // the line is broken by its words rather than crowded by them.
      parts.push(`<text class="nt-flow-label" x="${n2((x1 + x2) / 2)}" y="${n2((y1 + y2) / 2)}" text-anchor="middle" dominant-baseline="central">${esc(e.label)}</text>`)
    }
  }
  flow.nodes.forEach((n, v) => {
    const b = box[v]
    const c = n.colour ? ` style="stroke:${n.colour};fill:color-mix(in srgb, ${n.colour} 16%, var(--nt-deck-bg, var(--rk-panel, #fff)))"` : ''
    parts.push(`<rect x="${n2(b.x)}" y="${n2(b.y)}" width="${n2(b.w)}" height="${n2(b.h)}"${n.round ? ` rx="${n2(b.h / 2)}"` : ''}${c}/>`)
    parts.push(`<text x="${n2(b.x + b.w / 2)}" y="${n2(b.y + b.h / 2)}" text-anchor="middle" dominant-baseline="central">${esc(n.name)}</text>`)
  })
  return `<svg class="nt-flow" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${n2(width)} ${n2(height)}" `
    + `style="width:${n2(width)}em;height:${n2(height)}em;max-width:100%" role="img" aria-label="${esc(flow.nodes.map((n) => n.name).join(', '))}">`
    + `<defs><marker id="${mark}" viewBox="0 0 10 10" refX="10" refY="5" markerWidth=".55" markerHeight=".55" markerUnits="userSpaceOnUse" orient="auto-start-reverse">`
    + '<path d="M0,0 L10,5 L0,10 z" fill="currentColor"/></marker></defs>'
    + parts.join('') + '</svg>'
}
