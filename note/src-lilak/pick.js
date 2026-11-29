import { StateEffect, StateField } from '@codemirror/state'
import { Decoration, EditorView, WidgetType } from '@codemirror/view'
import { pickMore, sentences, unitAt } from './units.js'

/** Picking by unit during a review round (issue #6, stage 2). With a unit
 *  chosen in the title row (word · sentence · paragraph), a press in the text
 *  picks that whole unit, and a press on one that joins on adds it to what is
 *  picked. In sentences, each sentence stands on a row of its own with its
 *  number before it — the text itself is not touched, only drawn so. */

export const setPick = StateEffect.define()
const pickField = StateField.define({
  create: () => null,
  update(v, tr) { for (const e of tr.effects) if (e.is(setPick)) return e.value; return v },
})

class Num extends WidgetType {
  constructor(n) { super(); this.n = n }
  eq(o) { return o.n === this.n }
  toDOM() { const s = document.createElement('span'); s.className = 'nt-sn'; s.textContent = String(this.n); return s }
  ignoreEvent() { return false }
}
class Break extends WidgetType {
  eq() { return true }
  toDOM() { const s = document.createElement('span'); s.className = 'nt-sn-break'; return s }
  ignoreEvent() { return false }
}

const numbered = EditorView.decorations.compute(['doc', pickField], (state) => {
  if (state.field(pickField) !== 'sentence') return Decoration.none
  const text = state.doc.toString()
  const marks = []
  let last = -1
  sentences(text).forEach(([a, b], i) => {
    // two sentences on one line: the space between them is drawn as a row's end
    if (last >= 0 && last < a && !text.slice(last, a).includes('\n')) marks.push(Decoration.replace({ widget: new Break() }).range(last, a))
    marks.push(Decoration.widget({ widget: new Num(i + 1), side: -1 }).range(a))
    last = b
  })
  return Decoration.set(marks, true)
})

const press = EditorView.domEventHandlers({
  mousedown(e, view) {
    const level = view.state.field(pickField)
    if (!level || level === 'doc' || e.button !== 0) return false
    const pos = view.posAtCoords({ x: e.clientX, y: e.clientY })
    if (pos == null) return false
    const text = view.state.doc.toString()
    const unit = unitAt(text, pos, level)
    if (!unit) return false
    const s = view.state.selection.main
    const [a, b] = pickMore(text, s.empty ? null : [s.from, s.to], unit)
    e.preventDefault()
    view.dispatch({ selection: { anchor: a, head: b } })
    view.focus()
    return true
  },
})

export const pickUnits = [pickField, numbered, press]
