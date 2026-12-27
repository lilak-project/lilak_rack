import { Decoration, ViewPlugin, WidgetType } from '@codemirror/view'
import katex from 'katex'
import { icoHtml } from './icohtml.js'

/** A LaTeX note drawn the way MD is (issue #8): every line the caret is not on
 *  reads as what it says — `\section{X}` is a heading X, `\textbf{x}` bold,
 *  `\cite{k}` a chip, `$x^2$` the formula — and the caret's own line (or the
 *  lines a selection crosses) shows the source, to be typed in. The file is
 *  never touched: all of this is paint.
 *
 *  `texMarks(text)` reads one line and says what to draw (pure, tested); the
 *  plugin turns that into decorations. Read line by line, which LaTeX mostly
 *  is; a command whose braces run onto the next line is left as written. */

const HEAD = { part: 1, chapter: 1, section: 1, subsection: 2, subsubsection: 3, paragraph: 4 }
const STYLE = { textbf: 'b', bf: 'b', emph: 'i', textit: 'i', it: 'i', underline: 'u', texttt: 'tt', textsc: 'sc' }
const CHIP = /^(?:cite|citep|citet|citealp|citeauthor|textcite|parencite|autocite|ref|eqref|autoref|cref|Cref|pageref|label)$/

/** Where the `}` closing the `{` at `open` is, or -1 (not on this line). */
function closing(text, open) {
  let depth = 0
  for (let i = open; i < text.length; i += 1) {
    if (text[i] === '\\') { i += 1; continue }
    if (text[i] === '{') depth += 1
    else if (text[i] === '}' && --depth === 0) return i
  }
  return -1
}

/** Where a `%` comment starts (not `\%`), or the line's length. */
function commentAt(text) {
  for (let i = 0; i < text.length; i += 1) {
    if (text[i] === '\\') { i += 1; continue }
    if (text[i] === '%') return i
  }
  return text.length
}

/** What one line says, as ranges of it:
 *    { kind: 'head', level }            — the whole line, a heading
 *    { kind: 'hide', from, to }          — markup not drawn
 *    { kind: 'style', from, to, style }  — words drawn bold / italic / …
 *    { kind: 'chip', from, to, cmd, keys }
 *    { kind: 'math', from, to, tex }
 *    { kind: 'env', from, to, name, end }
 *    { kind: 'item', from, to }
 *    { kind: 'comment', from, to }
 *  Sorted by `from`, never overlapping (a range inside another is left out). */
export function texMarks(text) {
  const out = []
  const cut = commentAt(text)
  if (cut < text.length) out.push({ kind: 'comment', from: cut, to: text.length })
  const body = text.slice(0, cut)
  const taken = []
  const free = (a, b) => !taken.some(([x, y]) => a < y && b > x)
  const take = (a, b) => taken.push([a, b])

  // \section*[short]{Title}: the line is a heading, the command goes.
  const h = /^\s*\\(part|chapter|section|subsection|subsubsection|paragraph)\*?\s*(?:\[[^\]]*\])?\s*\{/.exec(body)
  if (h) {
    const open = h[0].length - 1, close = closing(body, open)
    if (close > 0) {
      out.push({ kind: 'head', level: HEAD[h[1]] })
      out.push({ kind: 'hide', from: 0, to: open + 1 }, { kind: 'hide', from: close, to: close + 1 })
      take(0, open + 1); take(close, close + 1)
    }
  }
  // \begin{env} / \end{env}: a small label in place of the command.
  for (const m of body.matchAll(/\\(begin|end)\s*\{([^}]*)\}/g)) {
    const a = m.index, b = a + m[0].length
    if (!free(a, b)) continue
    out.push({ kind: 'env', from: a, to: b, name: m[2], end: m[1] === 'end' }); take(a, b)
  }
  // \item, a bullet.
  for (const m of body.matchAll(/\\item\b\s?/g)) {
    const a = m.index, b = a + m[0].length
    if (!free(a, b)) continue
    out.push({ kind: 'item', from: a, to: b }); take(a, b)
  }
  // \cite{a,b}, \ref{x}, \label{x}: one chip each.
  for (const m of body.matchAll(/\\([A-Za-z]+)\*?\s*(?:\[[^\]]*\]\s*)*\{/g)) {
    if (!CHIP.test(m[1])) continue
    const open = m.index + m[0].length - 1, close = closing(body, open)
    if (close < 0 || !free(m.index, close + 1)) continue
    const keys = body.slice(open + 1, close).split(',').map((k) => k.trim()).filter(Boolean)
    out.push({ kind: 'chip', from: m.index, to: close + 1, cmd: m[1], keys }); take(m.index, close + 1)
  }
  // \textbf{x} and the like: the words, styled; the command and braces go.
  for (const m of body.matchAll(/\\([A-Za-z]+)\s*\{/g)) {
    const style = STYLE[m[1]]
    if (!style) continue
    const open = m.index + m[0].length - 1, close = closing(body, open)
    if (close < 0 || !free(m.index, open + 1) || !free(close, close + 1)) continue
    out.push({ kind: 'hide', from: m.index, to: open + 1 }, { kind: 'style', from: open + 1, to: close, style },
      { kind: 'hide', from: close, to: close + 1 })
    take(m.index, open + 1); take(close, close + 1)
  }
  // $x$ (not $$): the formula.
  for (const m of body.matchAll(/(?<![\\$])\$(?!\$)((?:\\.|[^$\\])+)\$/g)) {
    const a = m.index, b = a + m[0].length
    if (!free(a, b)) continue
    out.push({ kind: 'math', from: a, to: b, tex: m[1] }); take(a, b)
  }
  // \(x\) and \[x\] on one line: LaTeX's own spelling of the same.
  for (const m of body.matchAll(/\\\((.+?)\\\)|\\\[(.+?)\\\]/g)) {
    const a = m.index, b = a + m[0].length
    if (!free(a, b)) continue
    out.push({ kind: 'math', from: a, to: b, tex: m[1] ?? m[2] }); take(a, b)
  }
  const order = { head: 0, hide: 1, env: 1, item: 1, chip: 1, math: 1, style: 2, comment: 3 }
  return out.sort((x, y) => (x.from ?? -1) - (y.from ?? -1) || order[x.kind] - order[y.kind])
}

class Chip extends WidgetType {
  constructor(cmd, keys) { super(); this.cmd = cmd; this.keys = keys }
  eq(o) { return o.cmd === this.cmd && o.keys.join() === this.keys.join() }
  toDOM() {
    const s = document.createElement('span')
    const kind = /cite/.test(this.cmd) ? 'cite' : this.cmd === 'label' ? 'label' : 'ref'
    s.className = `nt-tx-chip nt-tx-${kind}`
    s.textContent = kind === 'cite' ? `[${this.keys.join(', ')}]` : kind === 'label' ? `#${this.keys.join(',')}` : `→ ${this.keys.join(', ')}`
    s.title = `\\${this.cmd}{${this.keys.join(',')}}`
    return s
  }
  ignoreEvent() { return false }
}
class Label extends WidgetType {
  constructor(text, cls, icon) { super(); this.text = text; this.cls = cls; this.icon = icon }
  eq(o) { return o.text === this.text && o.cls === this.cls && o.icon === this.icon }
  toDOM() {
    const s = document.createElement('span')
    s.className = this.cls
    if (this.icon) s.innerHTML = icoHtml(this.icon)
    s.append(this.text)
    return s
  }
  ignoreEvent() { return false }
}
class Math_ extends WidgetType {
  constructor(tex) { super(); this.tex = tex }
  eq(o) { return o.tex === this.tex }
  toDOM() {
    const s = document.createElement('span')
    s.className = 'nt-cm-math'
    try { s.innerHTML = katex.renderToString(this.tex, { throwOnError: false }) } catch { s.textContent = this.tex }
    return s
  }
  ignoreEvent() { return false }
}

const HIDE = Decoration.replace({})
const STYLED = { b: 'nt-tx-b', i: 'nt-tx-i', u: 'nt-tx-u', tt: 'nt-tx-tt', sc: 'nt-tx-sc' }

function build(view) {
  const { state } = view
  const open = new Set()
  if (!state.readOnly && view.hasFocus) {
    for (const r of state.selection.ranges) {
      for (let n = state.doc.lineAt(r.from).number; n <= state.doc.lineAt(r.to).number; n += 1) open.add(n)
    }
  }
  const marks = []
  for (const { from, to } of view.visibleRanges) {
    for (let line = state.doc.lineAt(from); ; line = state.doc.line(line.number + 1)) {
      const shown = open.has(line.number)
      for (const k of texMarks(line.text)) {
        const a = line.from + (k.from ?? 0), b = line.from + (k.to ?? 0)
        if (k.kind === 'head') marks.push(Decoration.line({ class: `nt-tx-h${k.level}` }).range(line.from))
        else if (k.kind === 'comment') marks.push(Decoration.mark({ class: 'nt-tx-comment' }).range(a, b))
        else if (k.kind === 'style') marks.push(Decoration.mark({ class: STYLED[k.style] }).range(a, b))
        else if (shown) continue
        else if (k.kind === 'hide') { if (b > a) marks.push(HIDE.range(a, b)) }
        else if (k.kind === 'chip') marks.push(Decoration.replace({ widget: new Chip(k.cmd, k.keys) }).range(a, b))
        else if (k.kind === 'math') marks.push(Decoration.replace({ widget: new Math_(k.tex) }).range(a, b))
        else if (k.kind === 'env') marks.push(Decoration.replace({ widget: new Label(k.name, 'nt-tx-env', k.end ? 'caret-up' : 'caret-down') }).range(a, b))
        else if (k.kind === 'item') marks.push(Decoration.replace({ widget: new Label('• ', 'nt-tx-item') }).range(a, b))
      }
      if (line.to >= to || line.number >= state.doc.lines) break
    }
  }
  return Decoration.set(marks, true)
}

export const texLook = ViewPlugin.fromClass(class {
  constructor(view) { this.decorations = build(view) }
  update(u) { if (u.docChanged || u.selectionSet || u.viewportChanged || u.focusChanged) this.decorations = build(u.view) }
}, { decorations: (v) => v.decorations })

