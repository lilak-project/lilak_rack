import './strings.js'
import { useEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { RangeSet, StateEffect, StateField } from '@codemirror/state'
import { BlockType, Decoration, EditorView, GutterMarker, ViewPlugin, WidgetType, gutter } from '@codemirror/view'
import { Rendered } from './reading.jsx'
import { notePicSize, cutPages, pageTexts, ruleLines, blankHeights, figureLine, figureList, tagLine, blankComments, dropComments, keepBlanks } from './marks.js'
import { tr } from 'lilak-ui/i18n.jsx'
import { pdfPage, pdfDoc } from './pdfdeck.js'
import KitIcon from 'lilak-ui/icons.jsx'
import { IC_BIG } from 'racklist/iconsize.js'

/** A markdown note as slides (the `slide` mode).
 *
 *  A slide is 1000 wide, as tall as its ratio says, with its own type size. The note is cut by DRAWING it
 *  on that page, off screen, with the renderer the slide show uses, and asking
 *  where each block came out: the width of the pane plays no part, and where
 *  the editor says a slide ends is where the show ends it.
 *  Slide 1 is the note's title and the first line under it (`cutPages`).
 *
 *  The editor draws the page as the show does, fitted to the pane (`--nt-k`,
 *  SourceArea): the same words on the same lines, at whatever size that is. A
 *  pane too wide for it keeps the page in the middle and shows nothing beside it.
 */
const W = 1000, PAD_Y = 40      // note.css `.nt-deck`

/** The ratios a deck can be, the first being what a note that never chose is.
 *  `4x3` and not `4:3`: it is written in the front matter, where YAML reads
 *  4:3 as a number. */
export const RATIOS = [['4x3', '4:3', 750], ['16x9', '16:9', 562], ['1x1', '1:1', 1000]]
/** A PDF note's ratio is its first page's size (`1280x720`, pdfdeck.js pdfRatio). */
export const slideH = (ratio) => {
  const r = RATIOS.find((x) => x[0] === ratio)
  if (r) return r[2]
  const m = /^(\d+(?:\.\d+)?)x(\d+(?:\.\d+)?)$/.exec(String(ratio || ''))
  return m && +m[1] > 0 && +m[2] > 0 ? Math.round(W * m[2] / m[1]) : RATIOS[0][2]
}
/** The `@page` name of a ratio: a PDF's (`1280x720`) is a name of its own. */
const pageName = (ratio) => `nt-deck-${(RATIOS.find((r) => r[0] === ratio) || [String(ratio || RATIOS[0][0]).replace(/[^\w]/g, '_')])[0]}`

/** What was drawn, as blocks that can start a slide: a list goes item by item,
 *  and anything written over several lines goes line by line — a run of
 *  `![[…]]` lines is ONE paragraph, and straight under a list item, with no
 *  blank line between, it is part of that ITEM. */
export function blocksOf(root) {
  const base = root.getBoundingClientRect().top
  const out = []
  const push = (line, r, rule, h1) => { if (line) out.push({ line, top: r.top - base, bottom: r.bottom - base, rule, h1 }) }
  // A list item's own words, then each item of a list inside it: a top item
  // with a long list under it was ONE block, taller than a slide, and no
  // slide could start inside it — it ran off the bottom of its page.
  const nested = (n) => n.nodeType === 1 && n.matches('ul,ol')
  const lines = (el) => {
    const line = Number(el.dataset.line)
    const kids = [...el.childNodes]
    const inner = kids.filter(nested)
    // Each written line in a box of its own (reading.jsx rehypeLineBoxes): a line each.
    const boxes = kids.filter((n) => n.nodeType === 1 && n.classList.contains('nt-ln'))
    if (boxes.length) {
      boxes.forEach((b, k) => push(line + k, b.getBoundingClientRect()))
      for (const list of inner) for (const li of list.children) item(li)
      return
    }
    if (!inner.length && !el.querySelector(':scope > br')) { push(line, el.getBoundingClientRect()); return }
    let k = 0, first = null, last = null
    const flush = () => {
      if (!first) return
      const r = document.createRange()
      r.setStartBefore(first)
      r.setEndAfter(last)
      push(line + k, r.getBoundingClientRect())
      first = null
    }
    for (const n of kids) {
      if (nested(n)) break
      // A line of space (`&nbsp;`, marks.js keepBlanks) is a line: a slide may
      // start on it, so Enter after Enter goes on down the next slide.
      if (n.nodeName === 'BR') { flush(); k += 1 } else if (n.nodeType === 1 || n.textContent.replace(/[ \t\r\n]+/g, '')) { first ??= n; last = n }
    }
    flush()
    for (const list of inner) for (const li of list.children) item(li)
  }
  // An item in a loose list holds its words in a <p>.
  const item = (li) => lines(li.children.length === 1 && li.firstElementChild.matches('p') ? li.firstElementChild : li)
  for (const el of root.children) {
    if (el.matches('ul,ol')) for (const li of el.children) item(li)
    else if (el.matches('p')) lines(el)
    else push(Number(el.dataset.line), el.getBoundingClientRect(), el.matches('hr'), el.matches('h1'))
  }
  return out
}

/** The off-screen page. Measures when the text settles, and again whenever a
 *  picture arrives or the fonts do, since both move everything under them. */
export function DeckMeasure({ body, h, onPages }) {
  const root = useRef(null)
  const told = useRef('')
  const [text, setText] = useState(body)
  useEffect(() => {
    // A line more or less (Enter, a line taken out) is cut again at once: a
    // quarter second late, the slide being typed in grows past its size and
    // then comes back. Letters typed wait, so typing stays light.
    if (body.split('\n').length !== text.split('\n').length) { setText(body); return undefined }
    const t = setTimeout(() => setText(body), 250)
    return () => clearTimeout(t)
  }, [body])   // eslint-disable-line react-hooks/exhaustive-deps
  const says = useRef(onPages)
  says.current = onPages
  const room = useRef(0)
  room.current = h - 2 * PAD_Y
  const drawn = useRef('')
  drawn.current = text
  const measure = useRef(() => {
    // Printing hides this page (note.css), and a picture or a font arriving
    // then would measure nothing and cut the deck into nothing.
    if (!root.current || !root.current.getBoundingClientRect().width || window.matchMedia?.('print').matches) return
    const src = dropComments(drawn.current).split('\n')
    const pages = cutPages(blocksOf(root.current).map((b) => ({ ...b, tags: tagLine(src[b.line - 1]) })), room.current)
    const key = JSON.stringify(pages)
    // How many lines the text it was cut from had: a cut that comes back after
    // the text has moved on is not taken for slides made or merged (deckField).
    pages.lines = src.length
    if (key !== told.current) { told.current = key; says.current(pages) }
  }).current
  useEffect(measure, [text, h, measure])
  useEffect(() => {
    const el = root.current
    // Every picture of the deck loads here first: its size is kept for the
    // editor, which then draws it at that size before it loads (marks.js).
    const seen = (e) => { notePicSize(e.target); measure() }
    el.addEventListener('load', seen, true)
    document.fonts?.ready.then(measure)
    return () => el.removeEventListener('load', seen, true)
  }, [measure])
  return (
    <div className="nt-deck nt-deck-flow" ref={root} aria-hidden="true" style={{ '--nt-deck-h': `${h}px` }}>
      <Rendered lines figures={0}>{keepBlanks(dropComments(text))}</Rendered>
    </div>
  )
}

// ── in the editor ─────────────────────────────────────────────────────────
/** What the title slide says under the title: the deck's own fields, never
 *  the body (cutPages). `when` is the date of the talk, not the note's. */
export const COVER = ['subtitle', 'presenter', 'when']
export const coverOf = (fields) => Object.fromEntries(COVER.map((k) => [k, String(fields?.[k] ?? '')]))

/** The title slide in the editor: the title, and the cover's fields written
 *  where they stand on the slide. A word typed goes up as `nt-cover` (App.jsx
 *  keeps it in the note's fields); the boxes are updated in place, never drawn
 *  anew, so the one being typed in keeps its caret. */
class Cover extends WidgetType {
  constructor(title, cover) { super(); this.title = title; this.cover = cover || coverOf() }
  eq(other) { return other.title === this.title && COVER.every((k) => other.cover[k] === this.cover[k]) }
  toDOM() {
    const box = document.createElement('div')
    box.className = 'nt-deck-cover-ed'
    const h = document.createElement('h1')
    box.appendChild(h)
    const field = (k, cls) => {
      const i = document.createElement('input')
      i.className = `nt-cover-in ${cls}`
      i.dataset.k = k
      i.placeholder = tr(`nt_cover_${k}`)
      i.spellcheck = false
      i.addEventListener('input', () => i.dispatchEvent(new CustomEvent('nt-cover', { bubbles: true, detail: { k, v: i.value } })))
      return i
    }
    box.appendChild(field('subtitle', 'nt-cover-sub'))
    const by = document.createElement('div')
    by.className = 'nt-cover-by'
    by.append(field('presenter', 'nt-cover-who'), field('when', 'nt-cover-when'))
    box.appendChild(by)
    this.updateDOM(box)
    return box
  }
  updateDOM(box) {
    box.querySelector('h1').textContent = this.title
    for (const i of box.querySelectorAll('input')) if (i !== document.activeElement) i.value = this.cover[i.dataset.k] || ''
    return true
  }
  ignoreEvent() { return true }
}
/** How much empty page stands above the line into slide `i`: what the slide
 *  before it left over, and its bottom margin. The title slide fills itself. */
export const gapBefore = (pages, i) => (i > 1 ? pages[i - 1].spare + PAD_Y : 0)
const cutBox = (gap, end) => {
  const box = document.createElement('div')
  box.className = end ? 'nt-deck-cut nt-deck-end' : 'nt-deck-cut'
  box.style.setProperty('--nt-gap', gap)
  return box
}
/** A cut easing open or shut moves everything under it — the caret too, off
 *  the bottom of the box when Enter made a new slide. While it moves (and a
 *  little after) the box keeps the caret in sight, a frame at a time, so it
 *  glides along with the slide. Only if the caret was in sight to begin with:
 *  a slide re-measured while you scroll elsewhere does not pull you back. */
const following = new WeakMap()
function follow(view) {
  if (!view.hasFocus) return
  const box = view.scrollDOM
  const at = () => {
    const c = view.coordsAtPos(view.state.selection.main.head)
    return c && { c, r: box.getBoundingClientRect() }
  }
  const was = following.get(view)
  following.set(view, Date.now() + 500)
  if (was && was > Date.now()) return          // already following
  let first = true
  const step = () => {
    // Read in the frame after, not here: toDOM runs inside the editor's
    // update, where reading its layout is refused.
    if (first) {
      first = false
      const p = at()
      if (!p || p.c.bottom < p.r.top || p.c.top > p.r.bottom) return following.delete(view)
    }
    if (!view.dom.isConnected || !view.hasFocus) return following.delete(view)
    const p = at(), m = 48
    if (p) {
      if (p.c.bottom > p.r.bottom - m) box.scrollTop += p.c.bottom - (p.r.bottom - m)
      else if (p.c.top < p.r.top + m) box.scrollTop -= p.r.top + m - p.c.top
    }
    if (Date.now() < following.get(view)) requestAnimationFrame(step)
    else following.delete(view)
  }
  requestAnimationFrame(step)
}
/** Between two slides: the empty end of one, the line, the top margin of the
 *  next — so that a slide stands as tall on the screen as it is. */
class Cut extends WidgetType {
  // `born`: when this cut first appeared as a NEW slide (Date.now()), 0 for one
  // that was there — only a slide just made opens with the line drawn across.
  // `gone`: when the slide after it was merged into the one before (Date.now()):
  // the cut stays a moment and closes, its line taken away, then is dropped.
  // `head`: above a PDF note's first slide, which has no title slide before it —
  // the slide's top margin, with no line drawn (note.css nt-deck-head).
  constructor(gap, end = false, born = 0, gone = 0, head = false) { super(); this.gap = gap; this.end = end; this.born = born; this.gone = gone; this.head = head }
  eq(other) { return other.gap === this.gap && other.end === this.end && other.gone === this.gone && other.head === this.head }
  toDOM(view) {
    const box = cutBox(this.gap, this.end)
    if (this.head) box.classList.add('nt-deck-head')
    if (this.born && Date.now() - this.born < 700) box.classList.add('nt-cut-new')
    if (this.gone) {        // drawn anew rather than kept: it still closes, from a bare band
      box.classList.add('nt-cut-gone')
      setTimeout(() => { if (view.dom.isConnected) view.dispatch({ effects: dropGone.of(null) }) }, 420)
    }
    // Eased to its height: the editor measures the slides again once it is there.
    const done = () => view.requestMeasure()
    box.addEventListener('transitionend', done)
    box.addEventListener('animationend', done)
    if (this.gone || box.classList.contains('nt-cut-new')) follow(view)   // opening or closing
    return box
  }
  // The white under a slide changed: the same box, its gap eased to the new one (note.css).
  updateDOM(dom, view) {
    if (dom.classList.contains('nt-deck-end') !== this.end || dom.classList.contains('nt-deck-head') !== this.head) return false
    if (this.gone) {
      // Closes from the height it has now (note.css nt-cut-close); then it goes.
      dom.classList.remove('nt-cut-new')
      dom.classList.add('nt-cut-gone')
      setTimeout(() => { if (view.dom.isConnected) view.dispatch({ effects: dropGone.of(null) }) }, 420)
      follow(view)
      return true
    }
    if (dom.style.getPropertyValue('--nt-gap') != this.gap) follow(view)
    dom.style.setProperty('--nt-gap', this.gap)
    return true
  }
  // Its height before it is drawn (note.css .nt-deck-cut): without it a cut off
  // the screen counts as one line, and scrolling up onto it the editor finds
  // hundreds of pixels it did not expect and moves the page to make up for them.
  get estimatedHeight() { return this.gap * deckK + 12 + (this.end ? 0 : 40 * deckK) }
}
// ponytail: one scale for every slide editor on the page; two decks side by
// side at different sizes only get a rougher guess for cuts not yet drawn.
let deckK = 1
export const setDeckScale = (k) => { deckK = k }

class Num extends GutterMarker {
  constructor(n) { super(); this.n = n }
  eq(other) { return other.n === this.n }
  toDOM() { return document.createTextNode(String(this.n)) }
}

/** A page of a PDF note, as a slide in the editor: the page the slide's size
 *  (fitted to the pane, --nt-k), and the band under it as under a text slide. */
class PdfSlide extends WidgetType {
  constructor(src, k, n, h) { super(); this.src = src; this.k = k; this.n = n; this.h = h }
  eq(o) { return o.src === this.src && o.k === this.k && o.n === this.n && o.h === this.h }
  toDOM() {
    const box = document.createElement('div')
    box.className = 'nt-pdf-slide'
    box.dataset.slide = String(this.n)
    box.append(pdfPage(this.src, this.k), cutBox(0, true))
    return box
  }
  get estimatedHeight() { return this.h * deckK + 12 }
  // A press on a page puts the caret at the end of the text, the last line
  // before the pages: what is typed then goes on the text's slides.
  ignoreEvent() { return false }
}
export const isPdfSlide = (w) => w instanceof PdfSlide

/** The dividing line, carried on across the number column. */
class Band extends GutterMarker {
  constructor(gap, end = false) { super(); this.gap = gap; this.end = end }
  eq(other) { return other.gap === this.gap && other.end === this.end }
  toDOM() { return cutBox(this.gap, this.end) }
}

export const setDeck = StateEffect.define()
// The closed cuts of merged slides, done closing: drawn no more.
const dropGone = StateEffect.define()
/** The white under each slide as this editor needs it (`deckFit`), by the
 *  number of the slide after it — as `gapBefore` numbers them. */
const setGaps = StateEffect.define()

const NONE = { pages: [], deco: Decoration.none, nums: RangeSet.empty, rules: Decoration.none, atomic: Decoration.none }

const RULE = Decoration.replace({ block: true })
const WHOLE = Decoration.mark({})
const HERE = Decoration.line({ class: 'nt-deck-rule-here' })

/** `---` is not text on a slide: it is hidden, with the blank lines after it,
 *  and the line between two slides is what you see (`drawDeck`). Except the line the caret is
 *  on, which is where a `---` is being typed. One press of Backspace takes it
 *  all (`atomic`, which runs to the next line so the newline goes too). */
function hideRules(state) {
  const { doc } = state
  const here = state.readOnly ? -1 : doc.lineAt(state.selection.main.head).number   // locked: nothing is being typed
  const marks = [], atomic = []
  for (const n of ruleLines(blankComments(doc.toString()))) {
    // Being typed: it is there to see, laid over the band under it (note.css)
    // so that it takes no room — it took none before the caret came and will
    // take none when it has gone.
    if (n === here) { marks.push(HERE.range(doc.line(n).from)); continue }
    let end = n
    while (end < doc.lines && !doc.line(end + 1).text.trim() && end + 1 !== here) end += 1
    const from = doc.line(n).from
    marks.push(RULE.range(from, doc.line(end).to))
    atomic.push(WHOLE.range(from, end < doc.lines ? doc.line(end + 1).from : doc.line(end).to))
  }
  return { rules: Decoration.set(marks, true), atomic: Decoration.set(atomic) }
}

/** A PDF note's tag lines (and the blanks under them): not on any slide — the
 *  toolbox shows and edits them. Hidden, and the caret steps over them. */
const TAGS = Decoration.replace({ block: true })
function hideTags(state, on) {
  const { doc } = state
  if (!on || !tagLine(doc.line(1).text)) return Decoration.none
  // The last line is always left: with nothing but tags it is where words are typed.
  if (doc.lines < 2) return Decoration.none
  let end = 1
  while (end < doc.lines - 1 && (tagLine(doc.line(end + 1).text) || !doc.line(end + 1).text.trim())) end += 1
  return Decoration.set([TAGS.range(0, doc.line(end + 1).from - 1)])
}

const SPACE = {
  gap: Decoration.line({ class: 'nt-deck-gap' }),
  line: Decoration.line({ class: 'nt-deck-line' }),
  none: Decoration.line({ class: 'nt-deck-none' }),
  idle: Decoration.line({ class: 'nt-deck-idle' }),
  here: Decoration.line({ class: 'nt-deck-here' }),
  top: Decoration.line({ class: 'nt-deck-top' }),
  fig: Decoration.line({ class: 'nt-deck-figline' }),
}
/** The editor's lines given the heights the renderer gives them, because the
 *  white under a slide is worked out from the renderer: a line that takes more
 *  or less here makes that slide a different height from the rest. */
function spaceLines(state, pages) {
  const { doc } = state
  const lines = blankComments(doc.toString()).split('\n')
  const starts = new Set(pages.slice(1).map((p) => p.from))
  const marks = []
  for (const [n, kind] of blankHeights(lines, state.readOnly ? -1 : doc.lineAt(state.selection.main.head).number, starts, pages.length > 0)) {
    marks.push(SPACE[kind].range(doc.line(n).from))
  }
  for (const n of starts) if (n <= doc.lines) marks.push(SPACE.top.range(doc.line(n).from))
  // A picture's line is the number's line (the chip): the same with the caret
  // on it as without — the caret on it took the class away, gave it a text
  // line's room, and moved the picture under it a few pixels down.
  lines.forEach((t, i) => { if (figureLine(t)) marks.push(SPACE.fig.range(doc.line(i + 1).from)) })
  return Decoration.set(marks, true)
}

function drawDeck(state, { pages, title, cover, pdf, h, bare }, gaps, was = null, gone = null) {
  bare = bare || !!pdf
  const gap = (i) => gaps?.[i] ?? gapBefore(pages, i)
  // A PDF note has no title slide: its text's slides come first, then the PDF's pages.
  const marks = bare ? [] : [Decoration.widget({ widget: new Cover(title, cover), block: true, side: -2 }).range(0)]
  const nums = []
  pages.slice(1).forEach((p, i) => {
    if (p.from > state.doc.lines) return
    const at = state.doc.line(p.from).from
    // A slide that was not there before this cut (`was`, the starts it had): new.
    const born = was && !was.has(p.from) ? Date.now() : 0
    marks.push(Decoration.widget({ widget: new Cut(gap(i + 1), false, born, 0, bare && i === 0), block: true, side: -1 }).range(at))
    nums.push(new Num(i + (bare ? 1 : 2)).range(at))
  })
  // side 3 on: after the last text slide's band, in order.
  const T = Math.max(0, pages.length - 1)
  for (let k = 1; k <= (pdf?.n || 0); k++) {
    marks.push(Decoration.widget({ widget: new PdfSlide(pdf.src, k, T + k, h), block: true, side: 2 + k }).range(state.doc.length))
  }
  // The last slide ends as the others do: its empty rest and the band — and
  // nothing after it, no next slide's top margin: the note ends on the band.
  // side 2: after a picture on the last line (its block, side 1), not between it and its line.
  if (pages.length > 1) marks.push(Decoration.widget({ widget: new Cut(gap(pages.length), true), block: true, side: 2 }).range(state.doc.length))
  // Where a slide used to start and now does not (merged into the one above):
  // its cut, closing.
  for (const [from, g] of gone || []) {
    if (from < 1 || from > state.doc.lines) continue
    marks.push(Decoration.widget({ widget: new Cut(g.gap, false, 0, g.t), block: true, side: -1 }).range(state.doc.line(from).from))
  }
  return { pages, gone, deco: Decoration.set(marks, true), nums: RangeSet.of(nums, true) }
}

/** Line `n` of the note before `tr`, numbered as after it (its start, or with
 *  `end` its end, followed through the change). Past the end it moves by as
 *  many lines as the note grew. */
function lineAfter(tr, n, end) {
  const a = tr.startState.doc, b = tr.state.doc
  // Line 0: the title slide's, which has no lines of its own (a note whose
  // first slide is only its cover). Without this every change threw.
  if (n < 1) return n
  if (n > a.lines) return n + b.lines - a.lines
  const l = a.line(n)
  return b.lineAt(tr.changes.mapPos(end ? l.to : l.from, 1)).number
}

export const deckField = StateField.define({
  create: (state) => ({ ...NONE, ...hideRules(state), space: spaceLines(state, []) }),
  update(v, tr) {
    let next = v
    for (const e of tr.effects) {
      // Cut somewhere else: the measured whites were for the old slides.
      // Cut where it was (a word typed): they still hold until measured again.
      if (e.is(setDeck)) {
        const was = next.deckIn?.pages || []
        const same = next.deckIn?.h === e.value.h && was.length === e.value.pages.length
          && was.every((p, i) => p.from === e.value.pages[i].from)
        const gaps = same ? next.gaps : null
        // The slides it had (none the first time: a deck opened does not animate),
        // when this cut is of the text as it is now.
        const current = e.value.pages.lines == null || e.value.pages.lines === tr.state.doc.lines
        const had = was.length && current ? new Set(was.map((p) => p.from)) : null
        // …and the ones it no longer has: merged into the slide above.
        const now = new Set(e.value.pages.map((p) => p.from))
        // A slide that starts here again is not closing; a close long done is dropped.
        const gone = new Map([...(next.gone || [])].filter(([from, g]) => !now.has(from) && Date.now() - g.t < 400))
        // Each closes from the white it had, not from a bare band.
        if (had) {
          was.forEach((p, j) => {
            if (j && !now.has(p.from)) gone.set(p.from, { t: Date.now(), gap: next.gaps?.[j] ?? gapBefore(was, j) })
          })
        }
        next = { ...next, deckIn: e.value, gaps, ...drawDeck(tr.state, e.value, gaps, had, gone.size ? gone : null) }
      }
      if (e.is(setGaps) && next.deckIn) next = { ...next, gaps: e.value, ...drawDeck(tr.state, next.deckIn, e.value, null, next.gone) }
      if (e.is(dropGone) && next.deckIn && next.gone) {
        const left = new Map([...next.gone].filter(([, g]) => Date.now() - g.t < 400))
        next = { ...next, ...drawDeck(tr.state, next.deckIn, next.gaps, null, left.size ? left : null) }
      }
    }
    // Lines typed or taken out: the slides move with their lines until the
    // renderer cuts them again, so what is measured, and where the cuts are
    // drawn, is not a line off in the meantime — and, cut where they were,
    // the measured whites are kept.
    if (next === v && tr.docChanged) {
      next = v.deckIn
        ? { ...v, deckIn: { ...v.deckIn, pages: v.deckIn.pages.map((p) => ({ ...p, from: lineAfter(tr, p.from), to: lineAfter(tr, p.to, true) })) } }
        : { ...v, deco: v.deco.map(tr.changes), nums: v.nums.map(tr.changes) }
      const gone = v.gone ? new Map([...v.gone].map(([from, t]) => [lineAfter(tr, from), t])) : null
      if (v.deckIn) next = { ...next, ...drawDeck(tr.state, next.deckIn, next.gaps, null, gone) }
    }
    return next !== v || tr.docChanged || tr.selection
      ? { ...next, ...hideRules(tr.state), space: spaceLines(tr.state, next.pages), tags: hideTags(tr.state, !!next.deckIn?.pdf) } : next
  },
  provide: (f) => [
    EditorView.decorations.from(f, (v) => v.deco),
    EditorView.decorations.from(f, (v) => v.rules),
    EditorView.decorations.from(f, (v) => v.space),
    EditorView.decorations.from(f, (v) => v.tags || Decoration.none),
    EditorView.atomicRanges.of((view) => view.state.field(f).atomic),
    EditorView.atomicRanges.of((view) => view.state.field(f).tags || Decoration.none),
  ],
})

/** Each slide as tall as a slide, measured here. The white under a slide was
 *  worked out from the renderer's page, which this editor's lines match only
 *  nearly — and less nearly in Safari, where a slide of text came out shorter
 *  than one with a picture. So, for every slide that is drawn, its lines are
 *  measured as they stand and the white under it made up to the slide's height.
 *  A slide not drawn yet keeps the renderer's figure until it is. Where the
 *  slides are CUT is still the renderer's: that is where the show cuts them. */
const textTop = (b) => (Array.isArray(b.type) ? (b.type.find((x) => x.type === BlockType.Text) || b).top : b.top)
const textBottom = (b) => (Array.isArray(b.type)
  ? Math.max(...b.type.filter((x) => !(x.widget instanceof Cut || x.widget instanceof PdfSlide)).map((x) => x.bottom)) : b.bottom)
export const deckFit = ViewPlugin.fromClass(class {
  constructor(view) { this.ask(view) }
  update(u) {
    // The caret moving on lets the slide it was in be measured again
    // (measureGaps leaves that one alone).
    if (u.geometryChanged || u.heightChanged || u.viewportChanged || u.selectionSet
      || u.transactions.some((t) => t.effects.some((e) => e.is(setDeck)))) this.ask(u.view)
  }
  ask(view) {
    view.requestMeasure({
      key: this,
      read: (v) => measureGaps(v),
      // After this update, not in it: CodeMirror refuses a dispatch mid-update.
      write: (gaps, v) => { if (gaps) setTimeout(() => { if (v.dom.isConnected) v.dispatch({ effects: setGaps.of(gaps) }) }, 0) },
    })
  }
})
/** A picture being sized on a slide — dragged, or by the bar's buttons: the
 *  white under the slide gives up (or takes back) what the slide's lines gain,
 *  so the slide stays a slide tall — it grows only once the picture no longer
 *  fits it. `measureGaps` leaves the caret's slide alone and the renderer cuts
 *  again only after the width is written, so without this the slide grew with
 *  the picture and shrank back a moment later. Returns a function to call
 *  whenever the picture has changed; `.done()` keeps the white it came to
 *  (setGaps). The slide's lines are measured between the cuts round them, so
 *  the picture may be drawn anew (a width written) in between. */
export function holdSlide(view, el) {
  const pages = view.state.field(deckField, false)?.deckIn?.pages
  const cuts = () => [...view.contentDOM.querySelectorAll('.nt-deck-cut')]
  const i = cuts().findIndex((c) => el.compareDocumentPosition(c) & Node.DOCUMENT_POSITION_FOLLOWING)
  const none = () => {}
  none.done = () => {}
  if (!pages || i < 1) return none
  const line = view.state.doc.lineAt(view.posAtDOM(el)).number
  const j = pages.findIndex((p) => p.from <= line && line <= p.to)
  if (j < 1) return none                      // the title slide fills itself
  let [top, cut] = cuts().slice(i - 1, i + 1)
  const k = parseFloat(view.dom.parentElement?.style.getPropertyValue('--nt-k')) || 1
  const used = () => cut.getBoundingClientRect().top - top.getBoundingClientRect().bottom
  const g0 = parseFloat(cut.style.getPropertyValue('--nt-gap')) || 0
  const h0 = used()
  let g = g0
  cut.classList.add('nt-cut-held')            // no easing: it follows the hand
  const hold = () => {
    if (!cut.isConnected || !top.isConnected) [top, cut] = cuts().slice(i - 1, i + 1)
    if (!cut) return
    cut.classList.add('nt-cut-held')
    g = Math.max(PAD_Y, g0 - (used() - h0) / k)
    cut.style.setProperty('--nt-gap', g)
  }
  hold.done = () => {
    // The white set while held is applied first (reading the style does that),
    // then the easing back: taken off in the same breath, it eased after all.
    if (cut) { getComputedStyle(cut).getPropertyValue('--nt-gap'); cut.classList.remove('nt-cut-held') }
    if (g !== g0) view.dispatch({ effects: setGaps.of({ ...(view.state.field(deckField).gaps || {}), [j + 1]: g }) })
  }
  return hold
}
function measureGaps(view) {
  const f = view.state.field(deckField, false)
  const { pages, h } = f?.deckIn || {}
  if (!h || !pages || pages.length < 2) return null
  // A picture still on its way is 0px tall: measured now, its slide comes out
  // short, then long again when it lands — on every scroll past it. Wait.
  if ([...view.contentDOM.querySelectorAll('img')].some((i) => !i.complete)) return null
  const k = parseFloat(view.dom.parentElement?.style.getPropertyValue('--nt-k')) || 1
  const { doc } = view.state
  const { from, to } = view.viewport
  const gaps = { ...(f.gaps || {}) }
  let changed = false
  // The slides the selection is in are left as they were: its lines show their
  // markup (and its blank lines, its `---`), which can wrap a line once more or
  // once less — and the white under the slide redone a moment later shook the
  // screen at every click. Focus or not: with the focus on a button the caret's
  // slide is drawn half open, and measured so it froze one line short.
  const sel = view.state.selection.ranges.map((r) => [doc.lineAt(r.from).number, doc.lineAt(r.to).number])
  for (let j = 1; j < pages.length; j++) {
    const a = pages[j].from, b = Math.min(pages[j].to, doc.lines)
    if (a > doc.lines || b < a) continue
    if (sel.some(([x, y]) => x <= b && y >= a)) continue
    const la = doc.line(a), lb = doc.line(b)
    if (la.from < from || lb.to > to) continue
    const used = (textBottom(view.lineBlockAt(lb.from)) - textTop(view.lineBlockAt(la.from))) / k
    const g = PAD_Y + Math.max(0, h - 2 * PAD_Y - used)
    // A pixel or two is a font's rounding, not a slide out of true: moving
    // everything under it for that is what made scrolling stutter.
    if (Math.abs((gaps[j + 1] ?? gapBefore(pages, j + 1)) - g) > 2) { gaps[j + 1] = g; changed = true }
  }
  return changed ? gaps : null
}

/** The line-number column, counting slides: a number where one starts. */
export const deckGutter = (config) => gutter({
  ...config,
  class: 'cm-lineNumbers',
  markers: (view) => view.state.field(deckField).nums,
  widgetMarker: (view, widget) => (widget instanceof Cover ? new Num(1) : widget instanceof PdfSlide ? new Num(widget.n)
    : widget instanceof Cut && !widget.head ? new Band(widget.gap, widget.end) : null),
  initialSpacer: () => new Num(99),
})

// ── the show ──────────────────────────────────────────────────────────────
/** Asked for in the press itself: a browser grants full screen to a gesture,
 *  and by the time the show has been drawn the gesture is over. */
export const enterFull = () => { document.documentElement.requestFullscreen?.().catch(() => {}) }

/** The title slide's words under the title, as the show and the paper draw them. */
function CoverText({ cover }) {
  const by = [cover?.presenter, cover?.when].filter(Boolean).join(' · ')
  return (<>
    {cover?.subtitle ? <p className="nt-cover-sub">{cover.subtitle}</p> : null}
    {by ? <p className="nt-cover-by">{by}</p> : null}
  </>)
}

/** A PDF page drawn into a slide box (the show, the paper). */
function PdfPageView({ src, k, eager = false, onReady }) {
  const ref = useRef(null)
  useEffect(() => {
    const el = pdfPage(src, k, eager)
    ref.current.replaceChildren(el)
    el.ready.then(() => onReady?.())
    return () => el.remove()
  }, [src, k])   // eslint-disable-line react-hooks/exhaustive-deps
  return <div ref={ref} className="nt-pdf-host" />
}

/** The slides as a list: the title slide (none in a PDF note), the text's, then the PDF's
 *  pages — `{text, page}` for a text slide (its index in `pages`), `{pdf: k}` for a PDF page. */
export const deckSlides = (pages, pdf, bare = false) => {
  const text = pages.map((_, i) => ({ page: i })).slice(pdf || bare ? 1 : 0)
  const out = pdf || (bare && text.length) ? text : (text.length ? text : [{ page: 0 }])
  for (let k = 1; k <= (pdf?.n || 0); k++) out.push({ pdf: k })
  return out
}

export function SlideShow({ title, cover, body, pages, h, start, onClose, pdf = null, bare = false }) {
  const slides = useMemo(() => pageTexts(keepBlanks(dropComments(body)), pages), [body, pages])
  const list = deckSlides(pages, pdf, bare)
  const total = Math.max(list.length, 1)
  const fit = () => Math.min(window.innerWidth / W, window.innerHeight / h)
  const [at, setAt] = useState(start)
  const [k, setK] = useState(fit)
  const one = list[at] || { page: 0 }
  const before = useMemo(() => figureList(body).filter((f) => f.line < (pages[one.page]?.from ?? 0)).length, [body, pages, one.page])
  const last = useRef(0)
  last.current = total - 1
  const move = (by) => setAt((n) => Math.max(0, Math.min(last.current, n + by)))
  const shut = useRef(onClose)
  shut.current = onClose
  useEffect(() => {
    // Capture, and stopped there: the editor under the show still has focus.
    const key = (e) => {
      const by = { ArrowLeft: -1, ArrowRight: 1, ' ': 1 }[e.key]
      if (e.key === 'Escape') shut.current()
      else if (by) move(by)
      else return
      e.preventDefault()
      e.stopPropagation()
    }
    const size = () => setK(fit())
    // Esc in full screen is the browser's own and may never reach `key`.
    let full = !!document.fullscreenElement
    const changed = () => {
      if (document.fullscreenElement) full = true
      else if (full) shut.current()
    }
    document.addEventListener('keydown', key, true)
    window.addEventListener('resize', size)
    document.addEventListener('fullscreenchange', changed)
    return () => {
      document.removeEventListener('keydown', key, true)
      window.removeEventListener('resize', size)
      document.removeEventListener('fullscreenchange', changed)
      if (document.fullscreenElement) document.exitFullscreen().catch(() => {})
    }
  }, [])
  const page = { transform: `translate(-50%, -50%) scale(${k})` }
  return createPortal(
    <div className="nt-show" style={{ '--nt-deck-h': `${h}px` }} onClick={(e) => { if (!e.target.closest('a')) move(-1) }}
      onContextMenu={(e) => { e.preventDefault(); move(1) }}>
      <div key={at} className={`nt-deck nt-deck-page${one.pdf ? ' nt-deck-pdf' : one.page ? '' : ' nt-deck-cover'}`} style={page}>
        {one.pdf ? <PdfPageView src={pdf.src} k={one.pdf} /> : one.page ? <Rendered figures={before}>{slides[one.page] || ''}</Rendered>
          : <><h1>{title}</h1><CoverText cover={cover} /></>}
        <span className="nt-deck-no">{at + 1} / {total}</span>
      </div>
      <button type="button" className="nt-show-x" aria-label={tr('nt_show_exit')} title={tr('nt_show_exit')}
        onClick={(e) => { e.stopPropagation(); onClose() }}
        onContextMenu={(e) => e.stopPropagation()}><KitIcon name="x" size={IC_BIG} /></button>
    </div>,
    document.body,
  )
}

// ── on paper ──────────────────────────────────────────────────────────────
/** The deck for the print page: cut exactly as the show cuts it, one slide to
 *  a sheet of paper the slide's own size (`size` below, in the page's px, so
 *  the PDF is the show and not an A4 with a picture of it). */
export function SlidePrint({ title, cover, body, ratio, only, pdf = null, bare = false }) {
  const h = slideH(ratio)
  const [pages, setPages] = useState(null)
  const slides = useMemo(() => (pages ? pageTexts(keepBlanks(dropComments(body)), pages) : []), [body, pages])
  const figs = useMemo(() => figureList(body), [body])
  const name = pageName(ratio)
  // A PDF note: how many pages its PDF has, asked once.
  const [n, setN] = useState(null)
  useEffect(() => {
    if (pdf) pdfDoc(pdf).then((d) => setN(d.numPages), () => setN(0))
  }, [pdf])
  const list = pages && (!pdf || n != null) ? deckSlides(pages, pdf ? { src: pdf, n } : null, bare) : []
  return (
    <section className="nt-deck-print" style={{ '--nt-deck-h': `${h}px`, page: name }}>
      {/* Named for a print that mixes notes; Safari knows no named pages and
          takes the plain `@page` alone, so a print of decks alone sets that too. */}
      <style>{`@page ${name} { size: ${W}px ${h}px; margin: 0; }${only ? ` @page { size: ${W}px ${h}px; margin: 0; }` : ''}`}</style>
      <DeckMeasure body={body} h={h} onPages={setPages} />
      {list.map((one, at) => (
        <div key={at} className={`nt-deck nt-deck-sheet${one.pdf ? ' nt-deck-pdf' : one.page ? '' : ' nt-deck-cover'}`}>
          {one.pdf ? <PdfPageView src={pdf} k={one.pdf} eager />
            : one.page ? <Rendered figures={figs.filter((f) => f.line < (pages[one.page]?.from ?? 0)).length}>{slides[one.page]}</Rendered>
              : <><h1>{title}</h1><CoverText cover={cover} /></>}
          <span className="nt-deck-no">{at + 1} / {list.length}</span>
        </div>
      ))}
    </section>
  )
}
