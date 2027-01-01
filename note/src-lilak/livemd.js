import { Decoration, EditorView, WidgetType } from '@codemirror/view'
import { ViewPlugin } from '@codemirror/view'
import { Annotation, EditorSelection, EditorState, Facet, StateEffect, StateField } from '@codemirror/state'
import { flowSvg } from './diagram.js'
import { readTable, cellTyped, setCell, addRow, delRow, addCol, delCol, nextCell, editableTable } from './tabled.js'
import { syntaxTree } from '@codemirror/language'
import katex from 'katex'
import { tr } from 'lilak-ui/i18n.jsx'
import { openTab as open, openJob } from './api.js'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { Rendered, Board } from './reading.jsx'
import { holdSlide } from './slides.jsx'
import { icoHtml } from './icohtml.js'
import { meClass } from 'racklist/me.jsx'
import { tickLine, headingNumbers, figureOf, figureList, picSizes, notePicSize, isAudio, isProject, isAuthor, authorOf, onProjChoices, onAuthorChoices, onJobChoices, jobOf, JOB_RE, mathFences, extraBlanks, overdue, commentSpans, highlightSpans, arrowSpans, MATH, FIGURE_RE, URGENT_RE } from './marks.js'

/** Markdown drawn on top of the text that IS the file.
 *
 *  Nothing here changes a character: the document stays exactly what the note
 *  says, and these are decorations over it — a heading is bigger, `**굵게**`
 *  loses its stars, `#태그` wears its chip. The line the caret is on shows its
 *  marks again, so what you edit is always the real text (the way Obsidian's
 *  live preview does it).
 *
 *  That is the whole point of the source editor: the picture is paint, and the
 *  file underneath is never rewritten.
 */

/** Marks that are hidden while the caret is elsewhere, and the node they wear. */
const PAINT = {
  StrongEmphasis: 'nt-cm-strong',
  Emphasis: 'nt-cm-em',
  Strikethrough: 'nt-cm-del',
  InlineCode: 'nt-code',
}
const MARKS = new Set(['HeaderMark', 'EmphasisMark', 'StrikethroughMark', 'CodeMark',
  'QuoteMark', 'LinkMark', 'URL'])

const TAG = /(^|[\s(])#(?![0-9]+(?![^\s#.,;:!?()[\]{}'"]))([^\s#.,;:!?()[\]{}'"]+)/g
const PROJ = /(^|[\s(])\+(?![0-9]+(?![^\s#+.,;:!?()[\]{}'"]))([^\s#+.,;:!?()[\]{}'"]+)/g
const AUTH = /(^|[\s(])@(?![0-9]+(?![^\s#+@.,;:!?()[\]{}'"]))([^\s#+@.,;:!?()[\]{}'"]+)/g
const DATE = /(»|📅|✓|✅)\s*(\d{4}-\d{1,2}-\d{1,2})/g
const WIKI = /(?<!!)\[\[([^\]\n]+)\]\]/g
const TASK = /^(\s*[-*]\s+)\[([ xX])\]/
/** A list item, and how far in it sits. */
const ITEM = /^(\s*)(?:[-*+]|\d{1,9}[.)])\s/

/** A list item's line: how far in it sits, and how wide its marker is.
 *
 *  `pad` is the step for an item under another one — which steps further in
 *  than its spaces alone say, and whose text drops ONE size, however deep it
 *  goes after that. `wide` is the marker and the space after it (`- `, `12. `),
 *  which the line HANGS by: a wrapped line starts where the words started, not
 *  under the bullet, because the bullet marks the item and the second line is
 *  not a new one. In `ch` because that is what a character is wide. */
export const item = (text) => {
  const m = ITEM.exec(text)
  if (!m) return null
  const depth = Math.min(Math.floor(m[1].replace(/\t/g, '  ').length / 2), 6)
  return { depth, pad: depth > 0 ? 14 + depth * 12 : 0, at: m[1].length, wide: m[0].length - m[1].length }
}
/** A row of a table: its pipes only line up in a fixed-width face. */
const ROW = /^\s*\|/

/** A formula, set. The source stays in the file and comes back the moment the
 *  caret is on its line — like every other mark here, the picture is paint.
 *
 *  KaTeX is already in this app for the read view and for `.tex` notes, so
 *  there is nothing to add: the same two lines, in the editor. */
class Formula extends WidgetType {
  // `at`: for a `$$` block drawn over its lines, the lines of its two `$$` —
  // such a block is edited where it stands (below), not by its lines coming back.
  constructor(tex, block, flow = false, at = null) { super(); this.tex = tex; this.block = block; this.flow = flow; this.at = at }
  eq(o) { return o.tex === this.tex && o.block === this.block && o.flow === this.flow && o.at?.[0] === this.at?.[0] && o.at?.[1] === this.at?.[1] }
  draw(into, tex) {
    // `throwOnError: false` draws what it could not read in red, in place —
    // which is the answer while something is half-typed.
    try { into.innerHTML = katex.renderToString(tex, { throwOnError: false, displayMode: this.block }) }
    catch { into.textContent = tex }
  }
  /** The lines the block's text sits between (here `$$`). */
  fence(text) { return /^ {0,3}\$\$\s*$/.test(text) }
  get cls() { return `${this.block ? 'nt-cm-math nt-cm-math-block' : 'nt-cm-math'}${this.flow ? ' nt-cm-math-flow' : ''}` }
  toDOM(view) {
    const s = document.createElement('span')
    s.className = this.cls
    const body = s.appendChild(document.createElement('span'))
    this.draw(body, this.tex)
    if (this.at) s.addEventListener('mousedown', (e) => {
      if (e.button || e.target.closest('.nt-math-in')) return
      e.preventDefault()
      this.open(view, s, body)
    })
    return s
  }

  /** The TeX in a box laid under the formula (over what follows, so nothing
   *  moves), the formula drawn again as it is typed. Leaving the box writes
   *  it; Esc leaves it as it was. */
  open(view, s, body) {
    if (s.querySelector('.nt-math-in')) return
    const box = document.createElement('textarea')
    box.className = 'nt-math-in'
    box.value = this.tex
    box.spellcheck = false
    box.rows = 1
    // As tall as its text: one line of TeX is one line, a long or a second line makes it grow.
    const fit = () => { box.style.height = 'auto'; box.style.height = `${box.scrollHeight + 4}px` }   // + its two 2px borders
    let done = false
    const close = () => { done = true; box.remove() }
    const write = () => {
      if (done) return
      const tex = box.value.replace(/\s+$/, '')
      close()
      const { doc } = view.state
      const [a, b] = this.at
      // Only where the block still is as it was opened: the note may have changed
      // under the box (another tab, a sync), and these lines be another block.
      const same = b <= doc.lines && a < b && this.fence(doc.line(a).text) && this.fence(doc.line(b).text)
        && (a + 1 < b ? doc.sliceString(doc.line(a + 1).from, doc.line(b - 1).to) : '') === this.tex
      if (tex === this.tex || !same) { this.draw(body, this.tex); return }
      view.dispatch({ changes: { from: doc.line(a).to, to: doc.line(b).from, insert: `\n${tex}\n` }, userEvent: 'input' })
    }
    box.addEventListener('input', () => { fit(); this.draw(body, box.value) })
    box.addEventListener('keydown', (e) => {
      if (e.isComposing || e.keyCode === 229) return
      if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); close(); this.draw(body, this.tex); view.focus() }
      else if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) { e.preventDefault(); e.stopPropagation(); write(); view.focus() }
    })
    box.addEventListener('blur', write)
    s.appendChild(box)
    fit()
    box.focus()
  }

  // A block's own box is its own to handle.
  ignoreEvent() { return !!this.at }
}

/** A ```flow block (diagram.js), drawn as its diagram and edited as a formula
 *  is: pressed, its text opens in a box laid under it. */
class Diagram extends Formula {
  // `room`: [over, under] — whether the show leaves its half em above and
  // below this block (blockDecorations works it out, note.css draws it).
  constructor(src, at, room = [false, false]) { super(src, true, true, at); this.room = room }
  eq(o) { return super.eq(o) && o.room?.[0] === this.room[0] && o.room?.[1] === this.room[1] }
  fence(text) { return /^ {0,3}(`{3,}|~{3,})/.test(text) }
  get cls() { return `nt-cm-math-flow nt-cm-flowbox${this.room[0] ? ' nt-cm-flow-over' : ''}${this.room[1] ? ' nt-cm-flow-under' : ''}` }
  draw(into, src) {
    into.innerHTML = flowSvg(src)
    if (!into.innerHTML) { into.textContent = tr('nt_flow_empty'); into.className = 'nt-flow-empty' }
    else into.className = ''
  }
}

/** Where this editor's note keeps its pictures (livePreview's `fileSrc`), for
 *  the blocks the state draws on its own (a ```slide's boxes). */
const noteFiles = Facet.define({ combine: (v) => v[0] || null })

/** The ```slide block whose text is out (its first line's start), or -1:
 *  pressed, a board gives up its lines to the caret as a table does — but only
 *  then, not because the caret is there (a note opens with it on line 1). It
 *  is drawn again once the caret has left its lines. */
const openBoard = StateEffect.define()
const fenceFoot = (doc, n) => {
  for (let k = n + 1; k <= doc.lines; k += 1) if (/^ {0,3}(`{3,}|~{3,})\s*$/.test(doc.line(k).text)) return k
  return doc.lines
}
const boardAt = StateField.define({
  create: () => -1,
  update(at, tr) {
    for (const e of tr.effects) if (e.is(openBoard)) return e.value
    if (at < 0) return at
    at = tr.changes.mapPos(at)
    const { doc } = tr.state, head = doc.lineAt(at)
    const to = doc.line(fenceFoot(doc, head.number)).to, h = tr.state.selection.main.head
    return h >= head.from && h <= to ? head.from : -1
  },
})

/** A ```slide block (reading.jsx Board), drawn as its slide. Pressed, its text
 *  comes out where it stands (boardAt), the caret on its first box line. */
class SlideBoard extends WidgetType {
  constructor(src, at, size, files) { super(); this.src = src; this.at = at; this.size = size; this.files = files }
  eq(o) { return o.src === this.src && o.size === this.size && o.files === this.files && o.at?.[0] === this.at?.[0] }
  toDOM(view) {
    const s = document.createElement('div')
    s.className = 'nt-cm-boardbox'
    s.innerHTML = renderToStaticMarkup(createElement(Board, { size: this.size, src: this.src, files: this.files || undefined }))
    if (this.at) s.addEventListener('mousedown', (e) => {
      if (e.button) return
      e.preventDefault()
      const { doc } = view.state
      if (this.at[0] > doc.lines) return
      const head = doc.line(this.at[0])
      view.dispatch({ effects: openBoard.of(head.from), selection: { anchor: doc.line(Math.min(this.at[0] + 1, doc.lines)).from }, scrollIntoView: false })
      view.focus()
    })
    return s
  }
  ignoreEvent() { return !!this.at }
}

/** Nothing, drawn: where a list item's words begin (see below). */
class Hold extends WidgetType {
  eq() { return true }
  toDOM() { const s = document.createElement('span'); s.className = 'nt-cm-gap'; return s }
  ignoreEvent() { return true }
}

/** `->`, drawn as the arrow it is read as. */
class Arrow extends WidgetType {
  eq() { return true }
  toDOM() { const s = document.createElement('span'); s.textContent = '→'; return s }
  ignoreEvent() { return false }
}

/** A picture in the note is two things on the screen, and neither is the
 *  text any more:
 *
 *  - the BAR, drawn in place of the markup (`![[a.png|420]]`): which figure
 *    this is, the file, and the only thing anyone changes about it — its
 *    size. It is atomic: the caret cannot get into it, a click on it lands the
 *    caret at its right, and Backspace there takes the whole picture off in
 *    one press, because that is what the bar IS — one thing.
 *  - the PICTURE, a block under that line. It stays under the line whether the
 *    bar or the raw markup is shown above it.
 *
 *  The markup comes back ONLY through the bar's 편집 button (the `raw` field).
 *  Not when the caret arrives — a caret comes to read as often as to write —
 *  and not when a button is pressed: a size written by the bar is the note
 *  changing, not the note being typed in. It goes again when the caret leaves
 *  the line.
 */

/** The markup being edited by hand: where it starts, or -1. Set by 편집,
 *  carried along through edits, ended when the caret goes to another line. */
const setRaw = StateEffect.define()
const raw = StateField.define({
  create: () => -1,
  update(pos, tr) {
    for (const e of tr.effects) if (e.is(setRaw)) return e.value
    if (pos < 0) return pos
    pos = Math.min(tr.changes.mapPos(pos), tr.state.doc.length)
    const line = tr.state.doc.lineAt(pos).number
    return tr.state.doc.lineAt(tr.state.selection.main.head).number === line ? pos : -1
  },
})

/** Where the markup is, read from where the widget's DOM stands: the bar
 *  stands in it, the picture stands at the end of its line — either way the
 *  markup is on that line, and the text itself says exactly where. `null`
 *  when it is not (the note changed under the widget): then nothing is done,
 *  which is the right amount. */
function markupAt(view, dom, want) {
  let at
  try { at = view.posAtDOM(dom) } catch { return null }
  if (at == null || at < 0) return null
  const doc = view.state.doc
  for (const p of [at, Math.max(0, at - 1)]) {
    const line = doc.lineAt(Math.min(p, doc.length))
    const i = line.text.indexOf(want)
    if (i >= 0) return { from: line.from + i, to: line.from + i + want.length, line }
  }
  return null
}

/** The markup rewritten with this width, or with none (`px` 0). */
/** How much smaller than the page a slide is drawn in this pane (SourceArea
 *  `--nt-k`), 1 everywhere else. A written width means the page's pixels. */
const zoomOf = (view) => parseFloat(view.dom.parentElement?.style.getPropertyValue('--nt-k')) || 1
/** Half the column, less the gap between two: what `1/2` writes, and what a
 *  picture pasted or dropped in starts at. */
export const halfWidth = (view) => {
  const c = view.contentDOM, cs = getComputedStyle(c)
  const col = (c.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight)) / zoomOf(view)
  return Math.max(40, Math.floor((col - 20) / 2))
}

/** The width (page px) a picture can have and still stand on its slide with
 *  everything above it there — back to the title (`#` line) or the slide's
 *  `---`, whichever comes first — and its number under it. Measured on the
 *  page the slides are cut from (slides.jsx DeckMeasure), so the cut agrees.
 *  0 off a slide, or before the picture has loaded. */
function slideFit(view, bar, markup) {
  const deckH = parseFloat(view.dom.parentElement?.style.getPropertyValue('--nt-deck-h'))
  const img = pictureUnder(bar)
  const at = markupAt(view, bar, markup)
  const flow = view.dom.closest('.nt-edit')?.querySelector('.nt-deck-flow')
  if (!deckH || !img?.naturalWidth || !at || !flow) return 0
  const doc = view.state.doc, pic = at.line.number
  let start = 1
  for (let n = pic - 1; n >= 1; n -= 1) {
    const t = doc.line(n).text
    if (/^\s{0,3}([-*_])(\s*\1){2,}\s*$/.test(t)) { start = n + 1; break }   // the slide's `---`
    if (/^#{1,6}\s/.test(t)) { start = n; break }                               // its title
  }
  const blocks = [...flow.querySelectorAll('[data-line]')]
  const first = blocks.find((e) => Number(e.dataset.line) >= start)
  const box = blocks.find((e) => Number(e.dataset.line) === pic)
  const shown = box?.querySelector('img')
  if (!first || !box || !shown) return 0
  const used = box.getBoundingClientRect().top - first.getBoundingClientRect().top
  const under = box.getBoundingClientRect().height - shown.getBoundingClientRect().height   // its number
  const room = deckH - 2 * 40 - used - under - 2          // the slide's padding: slides.jsx PAD_Y
  const col = (view.contentDOM.clientWidth || 9e3) / zoomOf(view)
  return Math.max(40, Math.floor(Math.min(col, room * img.naturalWidth / img.naturalHeight)))
}

function writeWidth(view, dom, markup, px) {
  const at = markupAt(view, dom, markup)
  if (!at) return
  view.dispatch({ changes: { from: at.from, to: at.to, insert: figureOf(markup).sized(px) } })
}

/** The caret to the right of the markup — where it lands when the bar or the
 *  picture is pressed. The bar is atomic, so this is as near as it gets. */
function caretAfter(view, dom, markup) {
  const at = markupAt(view, dom, markup)
  if (!at) return
  view.dispatch({ selection: { anchor: at.to }, scrollIntoView: true })
  view.focus()
}

/** The picture this bar is over: the block right under the bar's line. Found
 *  through the DOM because the two are separate widgets; `null` until it is
 *  drawn. */
/** The picture a bar stands for: the one under its line, or — pictures side by
 *  side (`PictureRow`) — the one in the same place in the row as the bar on the line. */
const pictureUnder = (bar) => {
  const line = bar.closest('.cm-line')
  const imgs = line?.nextElementSibling?.querySelectorAll?.('img.nt-embed')
  if (!imgs?.length) return null
  return imgs[Math.max(0, [...line.querySelectorAll('.nt-fig-bar')].indexOf(bar))] || imgs[0]
}

/** A file that is not a picture (`![[paper.pdf]]`): a link, in the markup's place. */
/** `::219c0f`, off its line: the job's ticket (reading.jsx draws the same). */
class JobTicket extends WidgetType {
  constructor(short, name) { super(); this.short = short; this.name = name }
  eq(o) { return o.short === this.short && o.name === this.name }
  toDOM() {
    const el = (cls, text) => { const s = document.createElement('span'); s.className = cls; if (text) s.textContent = text; return s }
    const t = el('nt-ticket'), inner = el('nt-ticket-in')
    t.title = `::${this.short}`
    t.dataset.short = this.short
    if (this.name) inner.append(el('nt-ticket-name', this.name))
    inner.append(el('nt-ticket-id', this.short))
    t.append(inner)
    return t
  }
  ignoreEvent() { return false }
}

class FileLink extends WidgetType {
  constructor(spec, src) { super(); this.spec = spec; this.src = src }
  eq(other) { return other.spec === this.spec }
  toDOM() {
    // A recording plays where it is written.
    if (isAudio(this.spec)) {
      const au = document.createElement('audio')
      au.className = 'nt-audio'
      au.controls = true
      au.preload = 'none'
      au.src = this.src(this.spec)
      return au
    }
    // A PDF to be shown as slides (`|slides`) is shown so.
    const a = document.createElement('a')
    a.className = 'nt-file'
    a.href = this.src(this.spec)
    a.textContent = this.spec
    a.addEventListener('mousedown', (e) => { e.preventDefault(); open(a.href) })
    return a
  }
  ignoreEvent() { return true }
}

/** A heading's number (`numbered` notes): drawn, never in the file. */
/** A code block's language, where its opening ``` was: a small label at the
 *  block's top right, the way the fence reads when nobody is in it. */
class FenceLabel extends WidgetType {
  constructor(lang) { super(); this.lang = lang }
  eq(other) { return other.lang === this.lang }
  toDOM() {
    const el = document.createElement('span')
    el.className = 'nt-cm-fence-lang'
    el.textContent = this.lang
    return el
  }
}

class HeadNo extends WidgetType {
  // `typed`: the caret is on the line — the number keeps its room, unseen, and
  // the `#`s are drawn in it instead (note.css nt-cm-hmark), so the words of
  // the heading stay where they were.
  constructor(no, typed = false) { super(); this.no = no; this.typed = typed }
  eq(other) { return other.no === this.no && other.typed === this.typed }
  toDOM() {
    const el = document.createElement('span')
    el.className = `nt-cm-headno${this.typed ? ' nt-cm-headno-typed' : ''}`
    el.textContent = this.no
    return el
  }
}

/** A locked note's picture: its number alone, where the bar would be — the
 *  show writes it there too, and a locked note is often one being presented. */
class FigNum extends WidgetType {
  constructor(n) { super(); this.n = n }
  eq(other) { return other.n === this.n }
  toDOM() {
    const bar = document.createElement('span')
    bar.className = 'nt-fig-bar nt-fig-only'
    const el = bar.appendChild(document.createElement('span'))
    el.className = 'nt-fig-c nt-fig-n'
    el.textContent = tr('nt_fig_n', this.n)
    return bar
  }
  ignoreEvent() { return true }
}

// The figure bar's two copy buttons: a file's name, a picture.
const svg = (d) => `<svg viewBox="0 0 16 16" width="1.1em" height="1.1em" fill="none" stroke="currentColor" stroke-width="1.3" stroke-linejoin="round" aria-hidden="true">${d}</svg>`
const ICON_NAME = svg('<path d="M4 1.5h5.5L13 5v9.5H4z"/><path d="M9.5 1.5V5H13M6 8.5h5M6 11h5"/>')
const ICON_PICTURE = svg('<rect x="1.5" y="2.5" width="13" height="11"/><circle cx="5.5" cy="6" r="1.2"/><path d="M2 12.5l4-4 3 3 2-2 3.5 3.5"/>')

/** The browser's copy of what `fill` puts in a box made for it, when the
 *  clipboard API is not there: it is given only to a secure page (https,
 *  localhost), and a portal opened by its address on http is
 *  not one. The press is still a press. */
function copyByHand(fill) {
  const box = document.body.appendChild(document.createElement('div'))
  box.contentEditable = 'true'
  box.style.cssText = 'position:fixed;left:-9999px;top:0;white-space:pre'
  fill(box)
  const r = document.createRange()
  r.selectNodeContents(box)
  const sel = window.getSelection()
  sel.removeAllRanges(); sel.addRange(r)
  let ok = false
  try { ok = document.execCommand('copy') } catch { ok = false }
  sel.removeAllRanges()
  box.remove()
  return ok
}
export async function copyText(text) {
  if (navigator.clipboard?.writeText) {
    try { await navigator.clipboard.writeText(text); return true } catch { /* the hand way below */ }
  }
  return copyByHand((box) => { box.textContent = text })
}
/** The picture as a PNG, to paste into a mail, a chat, a slide. Only a secure
 *  page may put an image on the clipboard; elsewhere the picture is copied as
 *  a selection is, its pixels written into it — a mail, a document or a chat
 *  that takes pasted HTML takes it; an app that wants only an image may not. */
async function copyPicture(img) {
  if (!img) return false
  const canvas = () => {
    const c = document.createElement('canvas')
    c.width = img.naturalWidth; c.height = img.naturalHeight
    c.getContext('2d').drawImage(img, 0, 0)
    return c
  }
  if (navigator.clipboard?.write && window.ClipboardItem) {
    const png = new Promise((ok, no) => canvas().toBlob((b) => (b ? ok(b) : no(new Error('png'))), 'image/png'))
    try { await navigator.clipboard.write([new ClipboardItem({ 'image/png': png })]); return true } catch { /* the hand way below */ }
  }
  // The pixels themselves (a data: address): the file's own address is behind
  // the portal's sign-in, which the app it is pasted into does not have.
  let src
  try { src = canvas().toDataURL('image/png') } catch { src = img.currentSrc || img.src }
  return copyByHand((box) => { box.appendChild(document.createElement('img')).src = src })
}

class Bar extends WidgetType {
  constructor(markup, n) { super(); this.markup = markup; this.n = n }
  eq(other) { return other.markup === this.markup && other.n === this.n }
  toDOM(view) {
    const { name, w } = figureOf(this.markup)
    const bar = document.createElement('span')
    bar.className = 'nt-fig-bar'
    const cell = (cls, text, title) => {
      const el = document.createElement('span')
      el.className = `nt-fig-c ${cls}`
      el.textContent = text
      if (title) el.title = title
      bar.appendChild(el)
      return el
    }
    const button = (cls, text, title, fn) => {
      const b = document.createElement('button')
      b.type = 'button'
      b.className = `nt-fig-c nt-fig-do ${cls}`
      b.textContent = text
      b.title = title
      b.addEventListener('mousedown', (e) => { e.preventDefault(); e.stopPropagation(); fn() })
      bar.appendChild(b)
      return b
    }
    // The figure's number is also the way to its text, to be edited by hand —
    // where the file's name is; until then the name is only a hover away.
    button('nt-fig-n', tr('nt_fig_n', this.n), `${name} — ${tr('nt_fig_edit_hint')}`, () => {
      const at = markupAt(view, bar, this.markup)
      if (!at || view.state.readOnly) return       // a locked note's picture stays a picture
      view.dispatch({ effects: setRaw.of(at.from), selection: { anchor: at.to }, scrollIntoView: true })
      view.focus()
    })
    cell('nt-fig-name', name.split('/').pop(), name)
    // Two copies, as icons: the file's name, and the picture itself. Each says
    // a check a moment when it took, an x when the browser would not.
    const copier = (cls, icon, hint, run) => {
      const b = button(cls, '', hint, () => {
        run().then((ok) => {
          b.innerHTML = icoHtml(ok ? 'check' : 'x')
          setTimeout(() => { b.innerHTML = icon }, 1200)
          view.focus()
        })
      })
      b.innerHTML = icon
      return b
    }
    copier('nt-fig-copy', ICON_NAME, tr('nt_fig_copy_name_hint'), () => copyText(name))
    copier('nt-fig-copy', ICON_PICTURE, tr('nt_fig_copy_pic_hint'), () => copyPicture(pictureUnder(bar)))
    /** How wide the picture is NOW: as written, or as drawn under the bar. */
    const wide = () => w || Math.round((pictureUnder(bar)?.getBoundingClientRect().width || 0) / zoomOf(view)) || 400
    // On a slide the slide stays as tall (holdSlide): the picture is drawn at
    // its new width as the width is written, so the white is set right after.
    const write = (px) => {
      const hold = holdSlide(view, bar)
      writeWidth(view, bar, this.markup, px)
      hold()
      hold.done()
    }
    // A quarter either way. Wider than the column shows nothing more (the
    // picture stops at the column's edge whatever is written), so + stops there.
    button('nt-fig-less', '−', tr('nt_img_out'), () => write(Math.max(40, wide() / 1.25)))
    button('nt-fig-more', '+', tr('nt_img_in'), () => write(Math.min((view.contentDOM.clientWidth || 9e3) / zoomOf(view), wide() * 1.25)))
    const px = document.createElement('input')
    px.type = 'number'
    px.className = 'nt-fig-c nt-fig-px'
    px.min = '40'
    px.max = '9999'                 // four digits: what the box is sized for
    px.step = '10'
    px.title = tr('nt_img_px')
    if (w) px.value = String(w)
    else {
      // No width written: the box still says how wide it IS, in the dim
      // colour of a thing read rather than set. The picture is drawn after
      // the bar, so it is asked a moment later, and once more when it has
      // had time to load. ponytail: two looks, not a listener.
      px.classList.add('nt-fig-auto')
      const look = () => { if (!px.value && document.activeElement !== px) { const n = wide(); if (n !== 400) px.value = String(n) } }
      requestAnimationFrame(look)
      setTimeout(look, 400)
      px.addEventListener('focus', () => { px.classList.remove('nt-fig-auto') })
    }
    px.addEventListener('mousedown', (e) => e.stopPropagation())
    px.addEventListener('keydown', (e) => { e.stopPropagation(); if (e.key === 'Enter') { e.preventDefault(); px.blur() } })
    px.addEventListener('input', () => { if (px.value.length > 4) px.value = px.value.slice(0, 4) })
    px.addEventListener('change', () => write(Math.max(0, Number(px.value) || 0)))
    bar.appendChild(px)
    // On a slide: as wide as fits under what is above it on the slide — the
    // title and all — so the picture stays on the title's page. Elsewhere:
    // no width written, the picture its own size.
    button('nt-fig-fit', tr('nt_img_auto'), tr('nt_img_auto_hint'), () => write(slideFit(view, bar, this.markup)))
    // Half the column, less the gap between two: two such pictures written on
    // one line stand side by side (PictureRow, and the renderer the same).
    button('nt-fig-half', '1/2', tr('nt_img_half_hint'), () => write(halfWidth(view)))
    // Pressed anywhere else on it: the caret to its right.
    bar.addEventListener('mousedown', (e) => { e.preventDefault(); caretAfter(view, bar, this.markup) })
    return bar
  }
  // Everything on the bar is the bar's: nothing here is a place in the text.
  ignoreEvent() { return true }
}

/** The picture, under its line. Drag the corner and the width is written
 *  into the markup above — once, when the button comes up. */
class Picture extends WidgetType {
  constructor(markup, n, src) { super(); this.markup = markup; this.n = n; this.src = src }
  eq(other) { return other.markup === this.markup && other.n === this.n }
  // How tall before it is drawn, once its size is known (picSizes): without
  // it a picture off the screen counts as one line, and scrolling onto it the
  // editor finds hundreds of pixels it did not expect and moves the page —
  // in Safari, against the flick that was carrying it down.
  get estimatedHeight() {
    const { w, url } = figureOf(this.markup)
    const k = picSizes.get(url(this.src))
    return k ? Math.round(Math.min(w || k[0], 900) * k[1] / k[0]) + 8 : -1
  }
  toDOM(view) {
    const { name, w, url } = figureOf(this.markup)
    const box = document.createElement('div')
    box.className = 'nt-embed-box'
    const img = document.createElement('img')
    img.className = 'nt-embed'
    img.src = url(this.src)
    img.alt = name
    // Its size before it arrives, when this page has seen it (marks.js picSizes):
    // the width and height attributes are the picture's ratio to the layout.
    const known = picSizes.get(img.getAttribute('src'))
    if (known) { img.width = known[0]; img.height = known[1] }
    // A width written in the note is meant: it is let out of the height cap
    // the pictures without one are kept under (note.css).
    if (w) { img.style.width = `${w}px`; img.style.maxHeight = 'none'; img.style.setProperty('--nt-w', w) }
    // A picture with no width is its own size on a slide, so that scales too.
    img.addEventListener('load', () => { img.style.setProperty('--nt-n', img.naturalWidth); notePicSize(img) })
    box.appendChild(img)
    const grip = document.createElement('span')
    grip.className = 'nt-embed-grip'
    grip.title = tr('nt_img_drag')
    grip.addEventListener('mousedown', (e) => {
      e.preventDefault()
      e.stopPropagation()
      const x0 = e.clientX
      const w0 = img.getBoundingClientRect().width
      const k = zoomOf(view)
      const to = (ev) => Math.max(40, Math.round((w0 + ev.clientX - x0) / k))
      const hold = holdSlide(view, box)       // on a slide: the slide stays as tall
      const move = (ev) => { img.style.width = `${to(ev)}px`; img.style.maxHeight = 'none'; img.style.setProperty('--nt-w', to(ev)); hold() }
      const up = (ev) => {
        document.removeEventListener('mousemove', move)
        document.removeEventListener('mouseup', up)
        document.body.classList.remove('nt-sizing')
        move(ev)
        hold.done()
        writeWidth(view, box, this.markup, to(ev))
      }
      document.body.classList.add('nt-sizing')
      document.addEventListener('mousemove', move)
      document.addEventListener('mouseup', up)
    })
    if (!view.state.readOnly) box.appendChild(grip)     // locked: not resized either
    // A press on the picture: the caret to the right of its bar.
    box.addEventListener('mousedown', (e) => { e.preventDefault(); caretAfter(view, box, this.markup) })
    return box
  }
  ignoreEvent() { return true }
}

/** The pictures, as blocks under their lines. A block decoration may not come
 *  from a plugin (it changes how tall a line is), so this is a field: read
 *  from the whole note whenever the note changes, which is cheap — a note is
 *  a page, not a book. */
/** The pictures written on one line, side by side under it while the column
 *  holds them, the next row down when it does not — what the renderer does
 *  with them too (note.css). One block, because block widgets stack. */
class PictureRow extends WidgetType {
  constructor(pics) { super(); this.pics = pics }
  eq(other) { return other.pics.length === this.pics.length && other.pics.every((p, i) => p.eq(this.pics[i])) }
  toDOM(view) {
    const row = document.createElement('div')
    row.className = 'nt-embed-row'
    for (const p of this.pics) row.appendChild(p.toDOM(view))
    // Each picture's bar (on the line above, in the same order) starts where
    // its picture does — not where the bar before it happened to end. Kept so
    // as the pictures load, are resized, or a bar opens wider on hover.
    const align = () => {
      const line = row.previousElementSibling
      if (!row.isConnected || !line?.classList.contains('cm-line')) return
      const bars = [...line.querySelectorAll('.nt-fig-bar')]
      const boxes = [...row.children]
      if (bars.length !== boxes.length) return
      bars.forEach((b) => { b.style.marginLeft = '' })
      bars.forEach((b, i) => {
        const want = boxes[i].getBoundingClientRect().left - b.getBoundingClientRect().left
        // only on the bar's own row: a picture wrapped to the next row has no bar beside it to line up
        if (want > 0.5 && Math.abs(boxes[i].getBoundingClientRect().top - boxes[0].getBoundingClientRect().top) < 2) b.style.marginLeft = `${want}px`
      })
    }
    const seen = new ResizeObserver(() => requestAnimationFrame(align))
    requestAnimationFrame(() => {
      align()
      seen.observe(row)
      for (const b of row.children) seen.observe(b)
      row.previousElementSibling?.querySelectorAll('.nt-fig-bar').forEach((b) => seen.observe(b))
    })
    row.nt_unseen = () => seen.disconnect()
    return row
  }
  destroy(dom) { dom.nt_unseen?.() }
  ignoreEvent() { return true }
}

/** A picture whose size did not come with the note (ahead.js) — an svg, one from another site — is asked for
 *  before it is scrolled to, so it stands at its own height instead of growing under the reader mid-scroll.
 *  One at a time: all at once they held every connection, and the next note waited behind them. */
const asked = new Set()
const waiting = []
let loading = false
const nextPic = () => {
  const url = waiting.shift()
  loading = !!url
  if (!url) return
  if (picSizes.has(url)) { nextPic(); return }
  const im = new Image()
  im.onload = () => { notePicSize(im); nextPic() }
  im.onerror = nextPic
  im.src = url
}
const preload = (url) => {
  if (picSizes.has(url) || asked.has(url)) return
  asked.add(url)
  waiting.push(url)
  if (!loading) nextPic()
}

const pictureBlocks = (fileSrc) => {
  const of = (state) => {
    const doc = state.doc
    const byLine = new Map()
    for (const f of figureList(doc.toString())) {
      preload(figureOf(f.markup).url(fileSrc))
      const end = doc.lineAt(f.at).to
      if (!byLine.has(end)) byLine.set(end, [])
      byLine.get(end).push(new Picture(f.markup, f.n, fileSrc))
    }
    const marks = [...byLine].map(([end, pics]) => Decoration.widget({
      widget: pics.length === 1 ? pics[0] : new PictureRow(pics), block: true, side: 1,
    }).range(end))
    return Decoration.set(marks, true)
  }
  return StateField.define({
    create: of,
    update: (deco, tr) => (tr.docChanged ? of(tr.state) : deco),
    provide: (f) => EditorView.decorations.from(f),
  })
}

/** A table, drawn as one — and edited as one. Pressing a cell opens it where
 *  it stands (a box laid over the cell, so nothing of the table moves), and a
 *  small bar over the table adds and takes away rows and columns. The lines
 *  underneath are rewritten whole by each change (tabled.js). The pipes
 *  themselves are still there to be typed on: the bar's last button shows them.
 */
/** Counted when the projects or the people arrive: a chip in a table is only
 *  one once they have, so the tables are drawn again. */
let known = 0
const redrawBlocks = StateEffect.define()
/** A caret put in a table's lines on purpose (the bar's 원문): let it in. */
const rawTable = Annotation.define()
class Table extends WidgetType {
  constructor(text, first, locked) { super(); this.text = text; this.first = first; this.locked = locked; this.known = known }
  eq(other) { return other.text === this.text && other.first === this.first && other.locked === this.locked && other.known === this.known }
  toDOM(view) {
    // The renderer's own table, so a cell says what it says everywhere else.
    const box = document.createElement('div')
    box.className = 'nt-cm-tablebox'
    box.innerHTML = renderToStaticMarkup(createElement(Rendered, null, this.text))
    const table = box.querySelector('table')
    if (!table) return box
    table.classList.add('nt-cm-table')
    // Locked, a table is only read: its links are the painter's to open (below).
    if (this.locked) return box
    table.addEventListener('mousedown', (e) => {
      const cell = e.target.closest?.('th, td')
      if (!cell || e.button) return
      e.preventDefault()
      this.open(view, box, cell.parentElement.rowIndex, cell.cellIndex)
    })
    const next = nextCell.at
    if (next && next.first === this.first) {
      nextCell.at = null
      // Once it is in the page: straight after this update as a rule (a frame
      // may be a long time coming in a pane that is not showing).
      const go = () => { if (box.isConnected) { this.open(view, box, next.r, next.c); return true } return false }
      queueMicrotask(() => { if (!go()) setTimeout(go) })
    }
    return box
  }

  /** The table's text put in place of what is there, and the cell to go on in. */
  put(view, text, next) {
    const from = view.state.doc.line(this.first).from
    if (view.state.doc.sliceString(from, from + this.text.length) !== this.text) return
    nextCell.at = next ? { first: this.first, ...next } : null
    if (text === this.text) {
      // Nothing to write, so nothing is drawn again: go on in the cell here.
      nextCell.at = null
      return false
    }
    view.dispatch({ changes: { from, to: from + this.text.length, insert: text }, userEvent: 'input' })
    return true
  }

  /** Cell (r, c) opened for typing: its text as written, in a box over it. */
  open(view, box, r, c) {
    box.querySelector('.nt-tbl-in')?.blur()
    const table = box.querySelector('table')
    const t = readTable(this.text)
    const rows = t.rows.length, cols = t.rule.length
    if (r < 0 || c < 0 || r >= rows || c >= cols) return
    const cell = table.rows[r]?.cells[c]
    if (!cell) return
    const input = document.createElement('input')
    input.className = 'nt-tbl-in'
    input.value = cellTyped(t.rows[r][c])
    input.spellcheck = false
    // As wide as the cell, and wider only as far as what is typed needs.
    const fit = () => { input.style.width = '0'; input.style.width = `${Math.max(cell.offsetWidth + 1, input.scrollWidth + 6, 48)}px` }
    Object.assign(input.style, {
      left: `${table.offsetLeft + cell.offsetLeft}px`, top: `${table.offsetTop + cell.offsetTop}px`,
      height: `${cell.offsetHeight + 1}px`,
    })
    input.addEventListener('input', fit)
    cell.classList.add('nt-tbl-on')

    let done = false
    const close = () => { done = true; input.remove(); bar.remove(); cell.classList.remove('nt-tbl-on') }
    // `change`: the table's text after this cell is written, turned into the one to keep.
    const was = input.value
    const leave = (change, next) => {
      if (done) return
      // Opened and left as it was: nothing is written — the table's text is
      // the note's, and writing it back would tidy what nobody touched.
      if (!change && input.value === was) {
        close()
        if (next) this.open(view, box, next.r, next.c)
        return
      }
      const text = (change || ((x) => x))(input.value === was ? this.text : setCell(this.text, r, c, input.value))
      close()
      if (this.put(view, text, next) === false && next) this.open(view, box, next.r, next.c)
    }
    const step = (dr, dc) => {
      let nr = r + dr, nc = c + dc
      if (nc >= cols) { nc = 0; nr += 1 } else if (nc < 0) { nc = cols - 1; nr -= 1 }
      if (nr < 0) return leave(null, { r, c })
      if (nr >= rows) {
        // Enter in a last row with nothing in it is the way out, as it is out
        // of a list: the row goes and the caret stands on the line after.
        const row = readTable(setCell(this.text, r, c, input.value)).rows[r]
        if (dc === 0 && r > 0 && row.every((x) => !x)) {
          leave((x) => delRow(x, r))
          const from = view.state.doc.line(this.first).from
          const t2 = syntaxTree(view.state).resolveInner(from, 1)
          let end = from
          for (let n = t2; n; n = n.parent) if (n.name === 'Table') end = view.state.doc.lineAt(n.to).to
          view.dispatch({ selection: { anchor: Math.min(view.state.doc.length, end + 1) }, scrollIntoView: true })
          view.focus()
          return
        }
        // Past the last row otherwise: one more.
        return leave((x) => addRow(x, rows - 1), { r: rows, c: nc })
      }
      leave(null, { r: nr, c: nc })
    }

    const bar = document.createElement('div')
    bar.className = 'nt-tbl-bar'
    const button = (label, hint, run, off) => {
      const b = document.createElement('button')
      b.type = 'button'; b.className = 'rl-btn'; b.textContent = label; b.title = hint; b.disabled = !!off
      // mousedown, and kept from the box: the press must not blur it first.
      b.addEventListener('mousedown', (e) => { e.preventDefault(); if (!off) run() })
      bar.appendChild(b)
    }
    button(tr('nt_tbl_row_up'), tr('nt_tbl_row_up_hint'), () => leave((x) => addRow(x, r, true), { r, c }), r === 0)
    button(tr('nt_tbl_row_down'), tr('nt_tbl_row_down_hint'), () => leave((x) => addRow(x, r), { r: r + 1, c }))
    button(tr('nt_tbl_col_left'), tr('nt_tbl_col_left_hint'), () => leave((x) => addCol(x, c, true), { r, c }))
    button(tr('nt_tbl_col_right'), tr('nt_tbl_col_right_hint'), () => leave((x) => addCol(x, c), { r, c: c + 1 }))
    button(tr('nt_tbl_row_del'), tr('nt_tbl_row_del_hint'), () => leave((x) => delRow(x, r), { r: Math.min(r, rows - 2), c }), r === 0)
    button(tr('nt_tbl_col_del'), tr('nt_tbl_col_del_hint'), () => leave((x) => delCol(x, c), { r, c: Math.min(c, cols - 2) }), cols < 2)
    button(tr('nt_tbl_raw'), tr('nt_tbl_raw_hint'), () => {
      leave()
      const line = view.state.doc.line(this.first + (r ? r + 1 : 0))
      view.dispatch({ selection: { anchor: line.from }, annotations: rawTable.of(true), scrollIntoView: true })
      view.focus()
    })

    input.addEventListener('keydown', (e) => {
      if (e.isComposing || e.keyCode === 229) return
      const keys = { Enter: [1, 0], ArrowDown: [1, 0], ArrowUp: [-1, 0], Tab: e.shiftKey ? [0, -1] : [0, 1] }
      if (e.key === 'Escape') {
        e.preventDefault(); e.stopPropagation()
        close()
        view.focus()
      } else if (keys[e.key] && !(e.metaKey || e.ctrlKey || e.altKey)) {
        e.preventDefault(); e.stopPropagation()
        step(...keys[e.key])
      }
    })
    input.addEventListener('blur', () => leave())
    box.append(bar, input)
    fit()
    input.focus()
    input.select()
  }

  // Its own to handle (the cell box, the bar) — but a locked table's links are the painter's.
  ignoreEvent() { return !this.locked }
}

/** The caret does not walk into a drawn table or `$$` block: its lines would
 *  come back as they are written, as tall and as wide as they like, and the
 *  page would jump. A move that lands in one goes on to the line past it.
 *  (Typing one by hand, and the table bar's 원문, are in it already or say so.) */
const tableSkip = EditorState.transactionFilter.of((tr) => {
  if (!tr.selection || tr.docChanged || tr.annotation(rawTable) || tr.startState.readOnly) return tr
  const { main } = tr.selection, was = tr.startState.selection.main
  if (!main.empty) return tr
  const { doc } = tr.startState
  let t = null
  syntaxTree(tr.startState).iterate({ from: main.head, to: main.head, enter(n) {
    if (n.name !== 'Table') return
    const from = doc.lineAt(n.from).from, to = doc.lineAt(n.to).to
    // One edited as text (in a quote, a list) is walked into like text.
    if (editableTable(doc.sliceString(from, to))) t = { from, to }
  } })
  if (!t) syntaxTree(tr.startState).iterate({ from: main.head, to: main.head, enter(n) {
    if (n.name === 'FencedCode' && /^ {0,3}(`{3,}|~{3,})\s*flow\s*$/.test(doc.lineAt(n.from).text) && doc.lineAt(n.to).number > doc.lineAt(n.from).number) {
      t = { from: doc.lineAt(n.from).from, to: doc.lineAt(n.to).to }
    }
  } })
  if (!t) {
    const n = doc.lineAt(main.head).number
    const f = mathFences(doc.toString()).find(([a, b]) => n >= a && n <= b)
    if (f) t = { from: doc.line(f[0]).from, to: doc.line(f[1]).to }
  }
  if (!t || (was.to >= t.from && was.from <= t.to)) return tr
  const len = tr.startState.doc.length
  const to = main.head >= was.head ? (t.to < len ? t.to + 1 : null) : (t.from > 0 ? t.from - 1 : null)
  return [tr, { selection: EditorSelection.cursor(to ?? was.head), sequential: true }]
})

class Box extends WidgetType {
  constructor(done) { super(); this.done = done }
  eq(other) { return other.done === this.done }
  toDOM() {
    const b = document.createElement('span')
    b.className = `nt-cm-box${this.done ? ' on' : ''}`
    b.dataset.box = '1'
    return b
  }
  ignoreEvent() { return false }
}

/** A new item of the same level as the one at `pos`, to go after it and all
 *  it holds (its sub-items, its own further lines): { pos, text } or null.
 *  `- [ ] ` makes another box; `3.` makes `4.`. */
export function itemAfter(state, pos) {
  const { doc } = state
  const line = doc.lineAt(pos)
  const m = /^(\s*)([-*+]|(\d{1,9})([.)]))([ \t]+)(\[[ xX]\][ \t]+)?/.exec(line.text)
  if (!m) return null
  const ind = m[1].replace(/\t/g, '  ').length
  const depth = (t) => /^\s*/.exec(t)[0].replace(/\t/g, '  ').length
  let end = line.number
  for (let n = line.number + 1; n <= doc.lines; n += 1) {
    const t = doc.line(n).text
    if (!t.trim()) {
      let k = n + 1
      while (k <= doc.lines && !doc.line(k).text.trim()) k += 1
      if (k <= doc.lines && depth(doc.line(k).text) > ind) { n = k - 1; continue }
      break
    }
    if (depth(t) > ind || !ITEM.test(t)) { end = n; continue }
    break
  }
  const mark = m[3] ? `${Number(m[3]) + 1}${m[4]}` : m[2]
  return { pos: doc.line(end).to, text: `\n${m[1]}${mark} ${m[6] ? '[ ] ' : ''}` }
}

/** The marks of the items of one list at one level: lit, or not. */
function peers(view, mk, on) {
  if (!mk) return
  const lit = view.contentDOM.querySelectorAll('.nt-cm-mark.nt-cm-peer')
  lit.forEach((x) => x.classList.remove('nt-cm-peer'))
  if (!on) return
  let node = syntaxTree(view.state).resolveInner(view.posAtDOM(mk), 1)
  while (node && node.name !== 'ListItem') node = node.parent
  const list = node?.parent
  if (!list) return
  for (let c = list.firstChild; c; c = c.nextSibling) {
    if (c.name !== 'ListItem') continue
    try {
      const el = view.domAtPos(view.state.doc.lineAt(c.from).from + 1).node
      const line = (el.nodeType === 1 ? el : el.parentElement)?.closest('.cm-line')
      line?.querySelector('.nt-cm-mark')?.classList.add('nt-cm-peer')
    } catch { /* off the screen: nothing drawn to light */ }
  }
}

/** The address a position stands in: `[말](주소)` or a bare one. */
function linkAt(state, pos) {
  let node = syntaxTree(state).resolveInner(pos, 1)
  while (node && node.name !== 'Link' && node.name !== 'URL') node = node.parent
  if (!node) return null
  const text = state.doc.sliceString(node.from, node.to)
  if (node.name === 'URL') return /^https?:\/\//.test(text) ? text : null
  const close = text.lastIndexOf('](')
  const url = close > 0 ? text.slice(close + 2, -1).split(/\s/)[0] : ''
  return /^https?:\/\//.test(url) ? url : null
}

/** While the mouse button is down, the lines stay open (or shut) as they were when it went down.
 *  A press that moves the caret shuts the line it left and opens the one it lands on, and either can
 *  change height — a long link or `$…$` written out takes another row. The text then moved under the
 *  pointer while the button was still down, and CodeMirror re-reads the position on every mousemove
 *  of the press (a hand is never still): the selection ran on to the line below, one or more lines
 *  down from the one clicked (2026-12-17). Held, nothing moves until the button comes up; then the
 *  lines open and shut, and the caret is already where it was put. */
const holdOpen = StateEffect.define()
const heldOpen = StateField.define({
  create: () => null,
  update(v, tr) {
    for (const e of tr.effects) if (e.is(holdOpen)) return e.value
    return tr.docChanged ? null : v        // typing during a press: line numbers moved, let go
  },
})
export const pressHold = [heldOpen, EditorView.domEventHandlers({
  mousedown(e, view) {
    if (e.button !== 0 || view.state.field(heldOpen, false)) return false
    view.dispatch({ effects: holdOpen.of(openLines(view.state, true)) })
    const up = () => {
      view.dom.ownerDocument.removeEventListener('mouseup', up, true)
      // after CodeMirror's own mouseup has set the selection
      setTimeout(() => { if (view.state.field(heldOpen, false)) view.dispatch({ effects: holdOpen.of(null) }) })
    }
    view.dom.ownerDocument.addEventListener('mouseup', up, true)
    return false
  },
})]

/** The lines any caret or selection sits in: there the text shows itself. */
export const openLines = (state, live = false) => {
  const held = live ? null : state.field(heldOpen, false)
  if (held) return held
  const open = new Set()
  for (const r of state.selection.ranges) {
    const first = state.doc.lineAt(r.from).number
    const end = state.doc.lineAt(r.to)
    // A selection that stops at the very start of a line is not IN it: a
    // triple-click takes the line and its line break, and the table or the
    // formula under it burst open as if it had been clicked.
    const last = r.to > r.from && r.to === end.from ? end.number - 1 : end.number
    for (let n = first; n <= last; n += 1) open.add(n)
  }
  return open
}

/** The headings' numbers, an empty `# ` the caret is on counted as the heading it is becoming.
 *  Its number's room is there from the `# `, so the first letter changes nothing around it. It
 *  used to arrive WITH that letter: the `#` went over to its absolute place while a 한글
 *  syllable was still being composed, and the browser keeps a composing line's DOM as it is — no
 *  room was drawn, and the words sat on the `#` until the caret left (2026-12-17). */
export function typedNumbers(state) {
  const lines = state.doc.toString().split('\n')
  for (const n of openLines(state)) {
    if (/^ {0,3}#{1,3}[ \t]+$/.test(lines[n - 1] ?? '')) lines[n - 1] += '_'
  }
  return headingNumbers(lines.join('\n'))
}

function build(view, fileSrc, numbered) {
  const nos = numbered ? typedNumbers(view.state) : null
  const marks = []
  const bars = []                // the bars alone: these are what the caret skips (atomicRanges)
  const figAt = new Map(figureList(view.state.doc.toString()).map((f) => [f.at, f.n]))
  const rawAt = view.state.field(raw, false) ?? -1
  const tables = []
  // Where the code is. `#include` is not a tag and `+x` is not a project, so
  // everything this app draws ON TOP of markdown (below) asks here first.
  const code = []
  const inCode = (pos) => code.some((r) => pos >= r.from && pos < r.to)
  // A slide nobody is typing in is drawn clean: the caret left behind in it
  // must not spell its line out (slide steps take the focus away on purpose).
  const slide = !!view.dom.parentElement?.classList.contains('nt-slide')
  // …nor is a locked one (readOnly): nothing is typed there, so no line opens.
  const away = (!view.hasFocus && slide) || view.state.readOnly
  const open = away ? new Set() : openLines(view.state)
  const shown = (pos) => open.has(view.state.doc.lineAt(pos).number)
  // Marks that would widen the line (`**`, `~~`, a link's address) come back only
  // when the caret is IN that piece, not anywhere on its line: a line the caret
  // merely arrives on stays as long as it was, so it does not wrap anew (2027-01-01).
  const sel = view.state.selection.ranges
  const near = (from, to) => shown(from) && sel.some((r) => r.from <= to && r.to >= from)
  // Within one line only: a plugin's decoration may not replace a line break
  // (CodeMirror throws, on every keystroke, until the text changes), so a
  // span that reaches over one — a link whose title wraps — is left as text.
  const oneLine = (from, to) => view.state.doc.lineAt(from).to >= to
  const hide = (from, to) => { if (to > from && oneLine(from, to)) marks.push(Decoration.replace({}).range(from, to)) }

  // Asked of the whole note: one can start above the part on the screen. Line by
  // line, because a plugin may not hide a line break.
  const { doc } = view.state
  const body = doc.toString()
  const comments = commentSpans(body)
  const inComment = (pos) => comments.some(([a, b]) => pos >= a && pos < b)
  for (const [a, b] of comments) {
    const first = doc.lineAt(a).number, last = doc.lineAt(b).number
    let here = false
    for (let n = first; n <= last; n += 1) here ||= open.has(n)
    for (let n = first; n <= last; n += 1) {
      const line = doc.line(n)
      const from = Math.max(a, line.from), to = Math.min(b, line.to)
      if (here && to > from) marks.push(Decoration.mark({ class: 'nt-cm-comment' }).range(from, to))
      else if (!here) hide(from, to)
    }
  }
  for (const [a, b] of highlightSpans(body)) {
    marks.push(Decoration.mark({ class: 'nt-hl' }).range(a, b))
    if (!shown(a)) { hide(a, a + 2); hide(b - 2, b) }
  }
  for (const a of arrowSpans(body)) {
    if (!shown(a)) marks.push(Decoration.replace({ widget: new Arrow() }).range(a, a + 2))
  }

  for (const { from, to } of view.visibleRanges) {
    // ── what markdown says ────────────────────────────────────────────────
    syntaxTree(view.state).iterate({
      from,
      to,
      enter(node) {
        const name = node.name
        if (name === 'Table') {
          const head = view.state.doc.lineAt(node.from)
          const foot = view.state.doc.lineAt(node.to)
          // Inside it, the text is the text; outside, it is a table.
          const inside = !view.state.readOnly && view.state.selection.ranges.some(
            (r) => r.to >= head.from && r.from <= foot.to)
          if (!inside) {
            tables.push({ from: head.from, to: foot.to, first: head.number })
          }
          return
        }
        if (/^ATXHeading(\d)$/.test(name)) {
          const line = view.state.doc.lineAt(node.from)
          // A `#` with nothing after it is an empty heading by the spec, and
          // that is what a `#태그` looks like for the one keystroke before
          // its name arrives — so the line waits for the space that makes it
          // a heading rather than jumping to heading size and back.
          if (!/^#{1,6}[ \t]/.test(line.text)) return
          marks.push(Decoration.line({ class: `nt-cm-h${name.slice(-1)}` }).range(line.from))
          if (nos?.has(line.number)) {
            const lead = /^#{1,6}[ \t]+/.exec(line.text)[0].length
            const typed = shown(line.from)
            if (typed) {
              marks.push(Decoration.line({ class: 'nt-cm-hnumd' }).range(line.from))
              // the #s only: the space after them stays where it is with the caret
              // away too (MD hides the #s and keeps the space; a slide hides both)
              const hashes = /^#{1,6}/.exec(line.text)[0].length
              marks.push(Decoration.mark({ class: 'nt-cm-hmark' }).range(line.from, line.from + (slide ? lead : hashes)))
            }
            marks.push(Decoration.widget({ widget: new HeadNo(nos.get(line.number), typed), side: -1 })
              .range(line.from + lead))
          }
          return
        }
        if (name === 'Blockquote') {
          for (let n = view.state.doc.lineAt(node.from).number;
            n <= view.state.doc.lineAt(node.to).number; n += 1) {
            marks.push(Decoration.line({ class: 'nt-cm-quote' }).range(view.state.doc.line(n).from))
          }
          return
        }
        // A fence is a BLOCK, and it has to say so with the caret away: every
        // line of it wears the box the other two views draw, and `return
        // false` keeps the walk out of it — the ``` were being hidden the way
        // bold hides its stars, which left a code block looking like plain
        // text with no way to tell it was one.
        if (name === 'FencedCode') {
          code.push({ from: node.from, to: node.to })
          const first = view.state.doc.lineAt(node.from).number
          const last = view.state.doc.lineAt(node.to).number
          // With the caret elsewhere the ``` go: the opening line is a thin top
          // edge carrying the language as a label, the closing one a thin
          // foot. The caret in any line of it brings both back as typed.
          // On a slide too: the show draws the same edge and foot (note.css).
          // With the caret in, the fence rows stay the rows they were, the ```
          // written small in them (nt-cm-fence-typed): the block keeps its size.
          let bare = true
          for (let n = first; n <= last && bare; n += 1) if (open.has(n)) bare = false
          const fence = (n) => /^[ \t]*(`{3,}|~{3,})/.test(view.state.doc.line(n).text)
          for (let n = first; n <= last; n += 1) {
            const line = view.state.doc.line(n)
            const edge = n === first || (n === last && n > first && fence(n))
            const cls = !edge ? 'nt-cm-code' : n === first ? 'nt-cm-code nt-cm-fence' : 'nt-cm-code nt-cm-fence nt-cm-fence-foot'
            marks.push(Decoration.line({ class: edge && !bare ? cls + ' nt-cm-fence-typed' : cls }).range(line.from))
            if (bare && edge && line.to > line.from) {
              const lang = n === first ? line.text.replace(/^[ \t]*(`{3,}|~{3,})/, '').trim().split(/\s+/)[0] : ''
              marks.push((lang ? Decoration.replace({ widget: new FenceLabel(lang) }) : Decoration.replace({})).range(line.from, line.to))
            }
          }
          return false
        }
        if (name === 'HorizontalRule') {
          // Drawn as a line — but not while the caret is on it, or the dashes
          // someone is typing (the start of a table's ruling, say) vanish
          // under their hands.
          if (!shown(node.from) && !inComment(node.from)) {
            marks.push(Decoration.line({ class: 'nt-cm-rule' }).range(view.state.doc.lineAt(node.from).from))
          }
          return
        }
        if (name === 'Image') return false           // a picture is the bar's (below), or stays as written
        if (name === 'InlineCode') code.push({ from: node.from, to: node.to })
        if (PAINT[name]) {
          marks.push(Decoration.mark({ class: PAINT[name] }).range(node.from, node.to))
          return
        }
        if (name === 'Link') {
          // The address rides along as the tooltip, so a link drawn as words
          // still says where it goes.
          const url = linkAt(view.state, node.from + 1)
          marks.push(Decoration.mark({
            class: 'nt-cm-link',
            attributes: url ? { title: url } : undefined,
          }).range(node.from, node.to))
          if (!near(node.from, node.to)) {
            // `[말](주소)`: the brackets and the address go, the words stay.
            // Done here rather than by hiding every URL inside, because a link
            // whose WORDS are a url has two of them and only one is the
            // address — `[https://x/](https://x/)` showed as nothing at all.
            const text = view.state.doc.sliceString(node.from, node.to)
            const close = text.lastIndexOf('](')
            if (text.startsWith('[') && close > 0) {
              hide(node.from, node.from + 1)
              hide(node.from + close, node.to)
            }
          }
          return false
        }
        if (name === 'URL') {
          // A bare address is a link as much as `[말](주소)` is — and the one
          // people actually write. Its brackets are nobody's, so nothing hides.
          const text = view.state.doc.sliceString(node.from, node.to)
          marks.push(Decoration.mark({
            class: 'nt-cm-link', attributes: { title: text },
          }).range(node.from, node.to))
          return false
        }
        if (name === 'CodeMark' && node.node.parent?.name === 'InlineCode') {
          // A chip's backticks keep their room, unseen: the chip is as long with
          // the caret on the line as without it, so nothing after it moves.
          if (!shown(node.from)) marks.push(Decoration.mark({ class: 'nt-cm-tick' }).range(node.from, node.to))
        } else if ((name === 'EmphasisMark' || name === 'StrikethroughMark') && node.node.parent) {
          const p = node.node.parent
          if (!near(p.from, p.to)) hide(node.from, node.to)
        } else if (MARKS.has(name) && !shown(node.from)) {
          // On a slide the space after `##` or `>` would stand in front of the words.
          const lead = slide && (name === 'HeaderMark' || name === 'QuoteMark') && view.state.doc.sliceString(node.to, node.to + 1) === ' '
          hide(node.from, node.to + (lead ? 1 : 0))
        }
      },
    })

    // ── and what this app says on top of it ───────────────────────────────
    const text = view.state.doc.sliceString(from, to)
    const at = (i) => from + i

    for (const m of text.matchAll(FIGURE_RE)) {
      const start = at(m.index)
      if (inCode(start) || inComment(start) || start === rawAt) continue     // being edited by hand: the text is the text
      const n = figAt.get(start)
      // Locked (the note's lock, a review round, expand's lock): no bar — its
      // buttons only change the text — and the markup is not shown either.
      const widget = n ? (view.state.readOnly ? new FigNum(n) : new Bar(m[0], n)) : m[1] ? new FileLink(m[1], fileSrc) : null
      if ((widget || n) && oneLine(start, start + m[0].length)) bars.push(Decoration.replace(widget ? { widget } : {}).range(start, start + m[0].length))
    }
    for (const m of text.matchAll(MATH)) {
      const start = at(m.index)
      // Not in code, and not while the caret is on that line — there the
      // dollars and the TeX are what you came to edit.
      if (inCode(start) || shown(start)) continue
      marks.push(Decoration.replace({ widget: new Formula(m[2] ?? m[3] ?? m[4], m[1] === '$$' || m[4] != null) })
        .range(start, start + m[0].length))
    }
    for (const m of text.matchAll(WIKI)) {
      if (inCode(at(m.index))) continue
      const start = at(m.index), end = start + m[0].length
      marks.push(Decoration.mark({ class: 'nt-cm-wiki' }).range(start, end))
      // Off the line being written it is the note's label (note.css): its
      // name, or the words after `|`, without the brackets.
      if (!shown(start)) { hide(start, start + 2 + m[1].lastIndexOf('|') + 1); hide(end - 2, end) }
    }
    for (const m of text.matchAll(TAG)) {
      const start = at(m.index + m[1].length)
      if (inCode(start)) continue
      marks.push(Decoration.mark({ class: 'nt-tag-in' }).range(start, start + 1 + m[2].length))
      if (!shown(start)) hide(start, start + 1)
    }
    for (const m of text.matchAll(PROJ)) {
      if (!isProject(m[2])) continue
      const start = at(m.index + m[1].length)
      if (inCode(start)) continue
      marks.push(Decoration.mark({ class: 'nt-proj-in' }).range(start, start + 1 + m[2].length))
      if (!shown(start)) hide(start, start + 1)
    }
    // A person stays the one word that is in the file — a reader sees the
    // name with its spaces (reading.jsx), but widening text under the caret
    // while it is being typed is not something an editor should do.
    for (const m of text.matchAll(AUTH)) {
      if (!isAuthor(m[2])) continue
      const start = at(m.index + m[1].length)
      if (inCode(start)) continue
      marks.push(Decoration.mark({ class: `nt-auth-in${authorOf(m[2]).shared ? ' shared' : ''}${meClass(authorOf(m[2]))}` }).range(start, start + 1 + m[2].length))
      if (!shown(start)) hide(start, start + 1)
    }
    // On its line it is the text, marked; off it, the ticket.
    for (const m of text.matchAll(JOB_RE)) {
      const job = jobOf(m[2])
      const start = at(m.index + m[1].length)
      if (!job || inCode(start)) continue
      marks.push(shown(start) ? Decoration.mark({ class: 'nt-job-in' }).range(start, start + 8)
        : Decoration.replace({ widget: new JobTicket(m[2], job.name) }).range(start, start + 8))
    }
    for (const m of text.matchAll(DATE)) {
      const start = at(m.index)
      if (inCode(start)) continue
      const due = '»📅'.includes(m[1])
      // A day that has passed on a line still open: the one date worth a colour.
      const late = due && overdue(m[2]) && !/^\s*[-*+]\s+\[[xX]\]/.test(view.state.doc.lineAt(start).text)
      const cls = `${due ? 'nt-due-in' : 'nt-done-in'}${late ? ' nt-due-late' : ''}`
      marks.push(Decoration.mark({ class: cls }).range(start, at(m.index + m[0].length)))
      if (!shown(start)) hide(start, start + m[1].length + (m[0][m[1].length] === ' ' ? 1 : 0))
    }
    // Stays as typed, and means something on a todo still open only.
    for (const m of text.matchAll(URGENT_RE)) {
      const start = at(m.index + m[1].length)
      if (inCode(start) || TASK.exec(view.state.doc.lineAt(start).text)?.[2] !== ' ') continue
      marks.push(Decoration.mark({ class: 'nt-urgent' }).range(start, start + 2))
    }
  }

  // ── and what a whole line is: a box, a step in, a row of a table ───────
  for (const { from, to } of view.visibleRanges) {
    let line = view.state.doc.lineAt(from)
    while (line.from <= to) {
      // A line of code is code: `- name: a` in a yaml block is not a list item,
      // and `- [ ] x` there is not a box to press.
      const t = inCode(line.from) ? null : TASK.exec(line.text)
      if (t) {
        const box = line.from + t[1].length
        marks.push(Decoration.replace({ widget: new Box(t[2] !== ' ') }).range(box, box + 3))
      }
      if (tables.some((t) => line.from >= t.from && line.to <= t.to)) {
        // a table drawn as one: its lines are not there to be styled
      } else if (inCode(line.from)) {
        // nothing of a list or a table is drawn inside code
      } else if (ROW.test(line.text)) {
        marks.push(Decoration.line({ class: 'nt-cm-row' }).range(line.from))
      } else {
        const li = item(line.text)
        if (li) {
          // ALL of the item's text starts at the padding — first line and
          // wrapped lines alike — and the marker is lifted out of the flow and
          // put in that padding, which is how a real `<ul>` draws one. Hanging
          // the line by a guessed width instead (`text-indent: -2ch`) cannot
          // be right: `- ` in a proportional face is not two zeroes wide.
          marks.push(Decoration.line({
            class: `${li.depth > 1 ? 'nt-cm-sub nt-cm-deep' : li.depth > 0 ? 'nt-cm-sub' : 'nt-cm-li'}${/\d/.test(line.text[li.at]) ? ' nt-cm-num' : ''}`,
            attributes: { style: `--nt-d:${li.depth};padding-left:calc(${li.pad}px + ${li.wide}ch)` },
          }).range(line.from))
          // On a slide the marker is the one the show draws; a todo's is its box.
          const dot = slide && !shown(line.from) && /[-*+]/.test(line.text[li.at])
          // In MD a bullet is drawn by its level, four kinds round and round
          // (• ◦ ▪ ▫, #26); a box or a number stays as it is.
          const glyph = !slide && !t && /[-*+]/.test(line.text[li.at]) ? ` nt-cm-g${li.depth % 4}` : ''
          marks.push(Decoration.mark({
            class: `nt-cm-mark${dot ? ` nt-cm-b${t ? 'x' : Math.min(li.depth, 2)}` : glyph}${/\d/.test(line.text[li.at]) ? ' nt-cm-nummark' : ''}`,
            attributes: { style: `left:${li.pad}px` },
          }).range(line.from + li.at, line.from + li.at + li.wide))
          // Something of the line for the caret to stand on where the words
          // begin. With the whole marker lifted out of the flow the caret had
          // nothing there and drew itself back at the bullet; a styled SPACE
          // was no better, because its own glyph still carried the caret a
          // space-width INTO the first letter. An empty widget has no glyph
          // and no width: the caret lands exactly in front of the word.
          marks.push(Decoration.widget({ widget: new Hold(), side: -1 })
            .range(line.from + li.at + li.wide))
          // The spaces that say how deep the item is are drawn too, and they
          // only push the FIRST line — which is the wrapped line sticking out
          // to the left. The step is the line's padding now, so the spaces
          // have no work left to do; nothing is lost by not drawing them.
          if (li.at) marks.push(Decoration.replace({}).range(line.from, line.from + li.at))
        }
      }
      if (line.to >= view.state.doc.length) break
      line = view.state.doc.lineAt(line.to + 1)
    }
  }

  return { marks: Decoration.set([...marks, ...bars], true), bars: Decoration.set(bars, true) }
}

/** Where the tables and the `$$` blocks are, as decorations. A block decoration
 *  may not come from a plugin (it changes how much room a line takes, which the
 *  editor has to know before it measures), so these live in a field of their own. */
function blockDecorations(state) {
  const marks = []
  const open = state.readOnly ? new Set() : openLines(state)       // a locked note: every block drawn
  for (const [a, b] of mathFences(state.doc.toString())) {
    let inside = false
    for (let n = a; n <= b; n += 1) inside ||= open.has(n)
    if (inside) continue
    const { doc } = state
    marks.push(Decoration.replace({
      widget: new Formula(a + 1 < b ? doc.sliceString(doc.line(a + 1).from, doc.line(b - 1).to) : '', true, true, state.readOnly ? null : [a, b]),
      block: true,
    }).range(doc.line(a).from, doc.line(b).to))
  }
  syntaxTree(state).iterate({
    enter(node) {
      if (node.name === 'FencedCode') {
        const head = state.doc.lineAt(node.from), foot = state.doc.lineAt(node.to)
        const info = /^ {0,3}(`{3,}|~{3,})\s*(\S*)\s*(.*)$/.exec(head.text)
        if (!info || (info[2] !== 'flow' && info[2] !== 'slide') || foot.number === head.number || !/^ {0,3}(`{3,}|~{3,})\s*$/.test(foot.text)) return false
        const src = head.number + 1 < foot.number ? state.doc.sliceString(state.doc.line(head.number + 1).from, state.doc.line(foot.number - 1).to) : ''
        // A slide is always the slide: pressed, its text opens under it (SlideBoard), the caret never in it.
        if (info[2] !== 'slide') for (let n = head.number; n <= foot.number; n += 1) if (open.has(n)) return false
        if (info[2] === 'slide') {
          const out = state.field(boardAt, false) === head.from
          if (out && !state.readOnly) return false
          marks.push(Decoration.replace({
            widget: new SlideBoard(src, state.readOnly ? null : [head.number, foot.number], info[3].trim(), state.facet(noteFiles)),
            block: true,
          }).range(head.from, foot.to))
          return false
        }
        // On a slide the show puts half an em between a block and words, or a
        // line of space (`&nbsp;`), written straight against it; an empty line
        // that only ends a list is a spacer that counts that half em already.
        const lines = state.doc.toString().split('\n'), extra = extraBlanks(lines)
        const text = (n) => (lines[n - 1] || '').trim()
        const room = [
          (!!text(head.number - 1) && !/^#{1,6}\s/.test(text(head.number - 1))) || extra.has(head.number - 1),
          !!text(foot.number + 1) || extra.has(foot.number + 1),
        ]
        marks.push(Decoration.replace({
          widget: new Diagram(src, state.readOnly ? null : [head.number, foot.number], room),
          block: true,
        }).range(head.from, foot.to))
        return false
      }
      if (node.name !== 'Table') return
      const head = state.doc.lineAt(node.from)
      const foot = state.doc.lineAt(node.to)
      // A locked note's tables stay tables wherever the caret is.
      const inside = !state.readOnly && state.selection.ranges.some((r) => r.to >= head.from && r.from <= foot.to)
      if (inside) return
      marks.push(Decoration.replace({
        // In a quote or a list the rows begin with `>` or the item's indent:
        // drawn, but edited as text (pressing it puts the caret in it).
        widget: new Table(state.doc.sliceString(head.from, foot.to), head.number,
          state.readOnly || !editableTable(state.doc.sliceString(head.from, foot.to))),
        block: true,
      }).range(head.from, foot.to))
    },
  })
  return Decoration.set(marks, true)
}

const tableBlocks = StateField.define({
  create: (state) => blockDecorations(state),
  update(deco, tr) {
    // …or the parser getting further: it reads only the top of a long note at
    // once and the rest a moment later, in a transaction that changes nothing
    // else — a note opened half way down stood undrawn until the first click.
    return tr.docChanged || tr.selection || tr.effects.some((e) => e.is(redrawBlocks) || e.is(holdOpen) || e.is(openBoard))
      || syntaxTree(tr.startState) !== syntaxTree(tr.state) ? blockDecorations(tr.state) : deco
  },
  provide: (f) => EditorView.decorations.from(f),
})

const paint = (fileSrc, onOpenNote, numbered) => ViewPlugin.fromClass(class {
  constructor(view) {
    this.take(build(view, fileSrc, numbered))
    // The projects come after the first paint: draw again when they do.
    const redraw = () => {
      known += 1
      setTimeout(() => { if (this.off) { this.again = true; view.dispatch({ effects: redrawBlocks.of(null) }) } })
    }
    const offProj = onProjChoices(redraw)
    const offAuth = onAuthorChoices(redraw)
    const offJob = onJobChoices(redraw)
    this.off = () => { offProj(); offAuth(); offJob() }
  }
  take({ marks, bars }) { this.decorations = marks; this.bars = bars }
  update(u) {
    if (u.docChanged || u.selectionSet || u.viewportChanged || u.focusChanged || this.again
      || u.startState.field(heldOpen, false) !== u.state.field(heldOpen, false)
      || syntaxTree(u.startState) !== syntaxTree(u.state)) {
      this.again = false
      this.take(build(u.view, fileSrc, numbered))
    }
  }
  destroy() { this.off(); this.off = null }
}, {
  decorations: (v) => v.decorations,
  eventHandlers: {
    // A bullet or a number pointed at: the items of its own level in the same
    // list light up with it (#26).
    mouseover(e, view) { peers(view, e.target.closest?.('.nt-cm-mark'), true) },
    mouseout(e, view) { peers(view, e.target.closest?.('.nt-cm-mark'), false) },
    mousedown(e, view) {
      // A bullet or a number pressed: a new item of that level, after the
      // item and everything under it (#26).
      const mk = e.button === 0 && !view.state.readOnly && e.target.closest?.('.nt-cm-mark')
      if (mk) {
        const at = itemAfter(view.state, view.posAtDOM(mk))
        if (at) {
          e.preventDefault()
          view.dispatch({ changes: { from: at.pos, insert: at.text }, selection: { anchor: at.pos + at.text.length },
            scrollIntoView: true, userEvent: 'input' })
          view.focus()
          return true
        }
      }
      // A drawn table (Table) holds rendered links; in a locked note nobody is
      // going to open the table to reach them, so a press there opens them.
      if (view.state.readOnly && e.target.closest?.('.nt-cm-table')) {
        const a = e.target.closest('a[href]'), w = e.target.closest('.nt-cm-wiki[data-note]')
        if (a) { e.preventDefault(); open(a.href); return true }
        if (w && onOpenNote) { e.preventDefault(); onOpenNote(w.dataset.note); return true }
        return false
      }
      // A link that is drawn as a link opens when pressed — but on the line
      // the caret is in, the text is showing itself and a press is a press.
      const where = view.posAtCoords({ x: e.clientX, y: e.clientY })
      if (where != null && e.target.closest?.('.nt-cm-link')) {
        const line = view.state.doc.lineAt(where)
        // On the line being edited the text shows itself, so a press is a
        // press — unless it is held with ⌘ or ctrl, which always opens.
        const editing = !view.state.readOnly && view.state.selection.ranges.some(
          (r) => r.to >= line.from && r.from <= line.to)
        const url = (!editing || e.metaKey || e.ctrlKey) ? linkAt(view.state, where) : null
        if (url) {
          e.preventDefault()
          open(url)
          return true
        }
      }
      // `::219c0f` drawn as its ticket — only off the caret's line — opens the job.
      const ticket = e.target.closest?.('.nt-ticket')
      if (ticket) {
        const job = jobOf(ticket.dataset.short)
        if (job) { e.preventDefault(); openJob(job); return true }
      }
      // `[[노트]]` — the other note, opened in a tab of its own.
      if (where != null && onOpenNote && e.target.closest?.('.nt-cm-wiki')) {
        const line = view.state.doc.lineAt(where)
        const editing = !view.state.readOnly && view.state.selection.ranges.some(
          (r) => r.to >= line.from && r.from <= line.to)
        if (editing && !e.metaKey && !e.ctrlKey) return false
        for (const m of line.text.matchAll(WIKI)) {
          const at = line.from + m.index
          if (where >= at && where <= at + m[0].length) {
            e.preventDefault()
            onOpenNote(m[1].split('|')[0].trim())
            return true
          }
        }
      }
      const box = e.target.closest?.('[data-box]')
      if (!box) return false
      e.preventDefault()
      const pos = view.posAtDOM(box)
      const line = view.state.doc.lineAt(pos)
      const t = TASK.exec(line.text)
      if (!t) return false
      // The whole line, as the to-do list writes it (main.py set_todo): ticked
      // here is dated here (`✓ 2026-11-18`), unticked takes the date with it.
      view.dispatch({ changes: { from: line.from, to: line.to, insert: tickLine(line.text, t[2] === ' ') } })
      return true
    },
  },
})

export const livePreview = (fileSrc, onOpenNote, numbered = false) => {
  const painter = paint(fileSrc, onOpenNote, numbered)
  return [
    noteFiles.of(fileSrc), boardAt, raw, ...pressHold, tableBlocks, tableSkip, pictureBlocks(fileSrc), painter,
    // The bars are one thing each: the caret steps over them, and Backspace
    // beside one takes the whole of it.
    EditorView.atomicRanges.of((v) => v.plugin(painter)?.bars || Decoration.none),
  ]
}

/** Wrapped lines, because prose is read across the pane, not scrolled sideways. */
export const liveLook = [EditorView.lineWrapping]
