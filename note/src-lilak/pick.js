import './strings.js'
import { Prec, RangeSet, RangeSetBuilder, StateEffect, StateField } from '@codemirror/state'
import { Decoration, EditorView, GutterMarker, WidgetType, gutterLineClass } from '@codemirror/view'
import { tr } from 'lilak-ui/i18n.jsx'
import { paragraphs, sentences, unitAt } from './units.js'
import { grow, reviewOf } from './tools/rounds.jsx'
import { IC } from 'racklist/iconsize.js'
import { icoHtml } from './icohtml.js'

/** Picking text for a review, in the editor itself (issue #6).
 *
 *  With a unit chosen in the title row (word · sentence · paragraph · doc):
 *    - a press picks that unit, ⇧-press stretches what is picked to it;
 *    - what is picked is painted as a highlighter would, and its lines'
 *      numbers with it — not the browser's selection, ragged between lines;
 *    - in sentences or paragraphs the line column counts those instead;
 *    - Enter opens a box under it: a comment, or a suggestion (Empty: that
 *      the words should go);
 *    - a press on a number (the line column) opens what was said there.
 *
 *  What the box and the list DO is the page's (App.jsx), through `hooks`:
 *    { round, can, reviews: [{ id, at, kind, text, by, state, quote, original }],
 *      add({ kind, text, from, to, doc }) → Promise<bool>, decide(id, accept) } */

export const setPick = StateEffect.define()
// The reviews changed (added, decided): an open list is drawn again.
export const refreshReview = StateEffect.define()
const setComposer = StateEffect.define()
const setThread = StateEffect.define()

export const pickField = StateField.define({
  create: () => null,
  update(v, tr) { for (const e of tr.effects) if (e.is(setPick)) return e.value; return v },
})

// ── what is picked: painted, and its line numbers ───────────────────────────
const pickedMark = Decoration.mark({ class: 'nt-picked' })
const painted = EditorView.decorations.compute(['selection', pickField], (state) => {
  const s = state.selection.main
  return !state.field(pickField) || s.empty ? Decoration.none : Decoration.set([pickedMark.range(s.from, s.to)])
})
class PickedLine extends GutterMarker { constructor() { super(); this.elementClass = 'nt-picked-ln' } }
const pickedLine = new PickedLine()
const pickedLines = gutterLineClass.compute(['selection', pickField], (state) => {
  const s = state.selection.main
  if (!state.field(pickField) || s.empty) return RangeSet.empty
  const b = new RangeSetBuilder()
  for (let n = state.doc.lineAt(s.from).number, last = state.doc.lineAt(s.to).number; n <= last; n += 1) {
    const ln = state.doc.line(n)
    b.add(ln.from, ln.from, pickedLine)
  }
  return b.finish()
})
const picking = EditorView.editorAttributes.compute([pickField], (state) => {
  const p = state.field(pickField)
  return p ? { class: `nt-picking nt-pick-${p}` } : {}
})

// ── sentences and paragraphs counted in the line column ────────────────────
// A number stands at the start of each unit, drawn over the line column (CSS
// .nt-sn); the column's own numbers are hidden meanwhile. Two sentences on
// one line: the space between them is drawn as a row's end, so each sentence
// has a row, and a number, of its own. The text is not touched.
class Num extends WidgetType {
  constructor(n, from, to, on) { super(); this.n = n; this.from = from; this.to = to; this.on = on }
  eq(o) { return o.n === this.n && o.from === this.from && o.to === this.to && o.on === this.on }
  toDOM() {
    const s = document.createElement('span')
    s.className = `nt-sn${this.on ? ' on' : ''}`
    s.textContent = String(this.n)
    s.dataset.from = this.from
    s.dataset.to = this.to
    return s
  }
  ignoreEvent() { return false }
}
class Break extends WidgetType {
  eq() { return true }
  toDOM() { const s = document.createElement('span'); s.className = 'nt-sn-break'; return s }
  ignoreEvent() { return false }
}
const numbered = EditorView.decorations.compute(['doc', 'selection', pickField], (state) => {
  const level = state.field(pickField)
  if (level !== 'sentence' && level !== 'paragraph') return Decoration.none
  const text = state.doc.toString()
  const units = level === 'sentence' ? sentences(text) : paragraphs(text)
  const sel = state.selection.main
  const marks = []
  let last = -1
  units.forEach(([a, b], i) => {
    if (level === 'sentence' && last >= 0 && last < a && !text.slice(last, a).includes('\n')) {
      marks.push(Decoration.replace({ widget: new Break() }).range(last, a))
    }
    // Its number painted too, when it is (part of) what is picked.
    const on = !sel.empty && a < sel.to && b > sel.from
    marks.push(Decoration.widget({ widget: new Num(i + 1, a, b, on), side: -1 }).range(a))
    last = b
  })
  return Decoration.set(marks, true)
})

// ── the box under what is picked, and the list of what was said ────────────
const btn = (label, cls, on) => {
  const b = document.createElement('button')
  b.type = 'button'
  b.className = `rl-btn${cls ? ` ${cls}` : ''}`
  b.textContent = label
  b.addEventListener('mousedown', (e) => e.stopPropagation())
  b.addEventListener('click', (e) => { e.preventDefault(); on() })
  return b
}

class Composer extends WidgetType {
  constructor(c, hooks) { super(); this.c = c; this.hooks = hooks }
  eq(o) { return o.c === this.c }
  toDOM(view) {
    const { from, to, doc } = this.c
    const box = document.createElement('div')
    box.className = 'nt-rc'
    box.contentEditable = 'false'
    const quote = view.state.sliceDoc(from, to)
    // Two boxes, both there: a comment, and (on picked words) a suggestion —
    // what to write instead, starting as the words themselves, or that they go.
    const field = (ph, value = '') => {
      const t = document.createElement('textarea')
      t.className = 'rl-in nt-rr-in'
      t.rows = 1
      t.placeholder = tr(ph)
      t.value = value
      t.addEventListener('input', () => grow(t))
      t.addEventListener('mousedown', (e) => e.stopPropagation())
      t.addEventListener('keydown', (e) => {
        e.stopPropagation()
        if (e.key === 'Escape') { e.preventDefault(); close() }
        if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) { e.preventDefault(); add() }
      })
      return t
    }
    const label = (text, ...more) => { const d = document.createElement('div'); d.className = 'nt-rr-lab'; d.append(tr(text), ...more); return d }
    const comment = field('nt_rr_comment_ph')
    const suggest = doc ? null : field('nt_rr_suggest_ph', quote)
    let del = false
    const delBtn = btn(tr('nt_rr_delete'), '', () => {
      del = !del
      delBtn.classList.toggle('on', del)
      suggest.disabled = del
      suggest.classList.toggle('nt-rr-del', del)
      suggest.placeholder = tr(del ? 'nt_rr_del_ph' : 'nt_rr_suggest_ph')
    })
    delBtn.title = tr('nt_rr_del_hint')
    const close = () => { view.dispatch({ effects: setComposer.of(null) }); view.focus() }
    const add = async () => {
      const r = doc ? (comment.value.trim() ? { kind: 'comment', text: comment.value.trim() } : null)
        : reviewOf({ comment: comment.value, suggest: suggest.value, del, quote })
      if (!r) { comment.focus(); return }
      if (await this.hooks.current?.add({ ...r, from, to, doc })) close()
    }
    const foot = document.createElement('div')
    foot.className = 'nt-rc-foot'
    foot.append(btn(tr('nt_rr_add'), 'rl-go', add), btn(tr('nt_rc_cancel'), '', close))
    box.append(label('nt_rr_comment'), comment)
    if (suggest) box.append(label('nt_rr_suggest', delBtn), suggest)
    box.append(foot)
    setTimeout(() => { comment.focus(); grow(comment); if (suggest) grow(suggest) }, 0)
    return box
  }
  ignoreEvent() { return true }
}

class Thread extends WidgetType {
  constructor(t, hooks) { super(); this.t = t; this.hooks = hooks }
  eq(o) { return o.t === this.t }
  toDOM(view) {
    const { from, to } = this.t
    const h = this.hooks.current || {}
    const here = (h.reviews || []).filter((r) => r.at != null && r.at >= from && r.at <= to)
    const box = document.createElement('div')
    box.className = 'nt-rt'
    box.contentEditable = 'false'
    box.addEventListener('mousedown', (e) => e.stopPropagation())
    const top = document.createElement('div')
    top.className = 'nt-rt-head'
    const title = document.createElement('b')
    title.textContent = tr('nt_rt_here', here.length)
    // rack's × (iconbutton.jsx RackX), in an editor widget's own DOM
    const x = btn('', '', () => { view.dispatch({ effects: setThread.of(null) }); view.focus() })
    x.className = 'rl-x'
    x.title = tr('rk_close')
    x.innerHTML = icoHtml('x', { size: IC, weight: 'regular' })
    top.append(title, x)
    box.append(top)
    for (const r of here) {
      const row = document.createElement('div')
      row.className = `nt-rt-item nt-rr-item nt-rr-${r.kind || 'comment'} ${r.state}${r.gone ? ' gone' : ''}`
      const what = document.createElement('div')
      what.className = 'nt-rt-what'
      if (r.kind === 'suggest' || r.kind === 'delete') {
        const s = document.createElement('s')
        s.textContent = r.original ?? r.quote
        what.append(s)
        if (r.kind === 'suggest') { const b = document.createElement('b'); b.textContent = ` → ${r.text}`; what.append(b) }
        if (r.why) { const t = document.createElement('div'); t.className = 'nt-rr-text'; t.textContent = r.why; what.append(t) }
      } else {
        const q = document.createElement(r.gone ? 's' : 'q')
        q.textContent = r.quote
        const t = document.createElement('div')
        t.className = 'nt-rr-text'
        t.textContent = r.text
        what.append(q, t)
      }
      const meta = document.createElement('div')
      meta.className = 'nt-rr-meta'
      const who = document.createElement('span')
      who.className = 'rl-hint'
      who.textContent = `${tr(`nt_rr_${r.kind || 'comment'}`)} · ${r.by || ''}${r.state !== 'open' ? ` · ${tr(`nt_rr_${r.state}`)}` : ''}`
      meta.append(who)
      if (h.can && r.state === 'open' && (r.kind === 'suggest' || r.kind === 'delete')) {
        meta.append(btn(tr('nt_rr_accept'), '', () => h.decide?.(r.id, true)), btn(tr('nt_rr_reject'), '', () => h.decide?.(r.id, false)))
      }
      if (h.can && (r.state === 'accepted' || r.state === 'rejected') && (r.kind === 'suggest' || r.kind === 'delete')) {
        const u = btn(tr('nt_rr_undo'), '', () => h.undo?.(r.id))
        u.title = tr('nt_rr_undo_hint')
        meta.append(u)
      }
      row.append(what, meta)
      // Its replies, then a box for one more.
      for (const x of r.replies || []) {
        const d = document.createElement('div')
        d.className = 'nt-rr-reply'
        const who = document.createElement('span')
        who.className = 'rl-hint'
        who.textContent = ` · ${x.by || ''} · ${String(x.at || '').slice(0, 16).replace('T', ' ')}`
        d.append(x.text, who)
        row.append(d)
      }
      const ans = document.createElement('div')
      ans.className = 'nt-rr-answer'
      const t = document.createElement('textarea')
      t.className = 'rl-in nt-rr-in'
      t.rows = 1
      t.placeholder = tr('nt_rr_reply_ph')
      const send = async () => { if (t.value.trim() && await h.reply?.(r.id, t.value.trim())) t.value = '' }
      t.addEventListener('input', () => grow(t))
      t.addEventListener('keydown', (e) => { e.stopPropagation(); if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) { e.preventDefault(); send() } })
      ans.append(t, btn(tr('nt_rr_reply'), '', send))
      row.append(ans)
      box.append(row)
    }
    if (!here.length) {
      const p = document.createElement('p')
      p.className = 'rl-hint'
      p.textContent = tr('nt_rt_none')
      box.append(p)
    }
    return box
  }
  ignoreEvent() { return true }
}

/** A box under a stretch: the composer or the list, one of each at a time. */
const boxField = (effect, Widget, hooks, refresh) => StateField.define({
  create: () => null,
  update(v, t) {
    let out = v && t.docChanged ? { ...v, from: t.changes.mapPos(v.from), to: t.changes.mapPos(v.to) } : v
    for (const e of t.effects) {
      if (e.is(effect)) out = e.value
      if (refresh && out && e.is(refreshReview)) out = { ...out }
      if (e.is(setPick) && !e.value) out = null
    }
    return out
  },
  provide: (f) => EditorView.decorations.compute([f], (state) => {
    const v = state.field(f)
    if (!v) return Decoration.none
    const at = state.doc.lineAt(Math.min(v.to, state.doc.length)).to
    return Decoration.set([Decoration.widget({ widget: new Widget(v, hooks), block: true, side: 1 }).range(at)])
  }),
})

/** The extension. `hooks` is a ref to the page's { round, can, reviews, add, decide }. */
export function pickUnits(hooks) {
  const composer = boxField(setComposer, Composer, hooks, false)
  const thread = boxField(setThread, Thread, hooks, true)
  const keys = Prec.highest(EditorView.domEventHandlers({
    keydown(e, view) {
      if (!view.state.field(pickField)) return false
      if (e.key === 'Escape' && (view.state.field(composer) || view.state.field(thread))) {
        e.preventDefault()
        view.dispatch({ effects: [setComposer.of(null), setThread.of(null)] })
        return true
      }
      if (e.key !== 'Enter' || e.shiftKey || e.metaKey || e.ctrlKey || e.altKey) return false
      const s = view.state.selection.main
      if (s.empty) return false
      e.preventDefault()
      const doc = view.state.field(pickField) === 'doc'
      view.dispatch({ effects: [setThread.of(null), setComposer.of({ from: s.from, to: s.to, doc })] })
      return true
    },
    mousedown(e, view) {
      const level = view.state.field(pickField)
      if (!level || e.button !== 0) return false
      // A number in the line column: what was said in that unit.
      const num = e.target.closest?.('.nt-sn')
      if (num) {
        e.preventDefault()
        toggleThreadIn(view, Number(num.dataset.from), Number(num.dataset.to))
        return true
      }
      const text = view.state.doc.toString()
      let unit
      if (level === 'doc') unit = [0, text.length]
      else {
        const pos = view.posAtCoords({ x: e.clientX, y: e.clientY })
        if (pos == null) return false
        unit = unitAt(text, pos, level)
        if (!unit) return false
      }
      const s = view.state.selection.main
      // ⇧: from what was picked first to here, everything between.
      const [a, b] = e.shiftKey && !s.empty ? [Math.min(s.from, unit[0]), Math.max(s.to, unit[1])] : unit
      e.preventDefault()
      view.dispatch({ selection: { anchor: a, head: b } })
      view.focus()
      return true
    },
  }))
  const toggleThreadIn = (view, from, to) => {
    const now = view.state.field(thread)
    view.dispatch({ effects: [setComposer.of(null), setThread.of(now && now.from === from && now.to === to ? null : { from, to })] })
  }
  return { extension: [pickField, painted, pickedLines, picking, numbered, composer, thread, keys], toggleThread: toggleThreadIn }
}
