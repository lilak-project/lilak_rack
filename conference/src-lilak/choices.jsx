import './strings.js'
import Select from 'lilak-ui/components/Select.jsx'
import { registerType } from 'racklist'

/** Several of a fixed set, each a button that stays pressed — a participant's roles
 *  (LOC, IAC, invited, chair …). Stored as a list of the chosen values, in the set's order. */
const pairs = (opts) => (opts || []).map((o) => (Array.isArray(o) ? o : [o, o]))
registerType('choices', {
  empty: () => [],
  text(v, ctx) {
    const on = new Set(Array.isArray(v) ? v : [])
    return pairs(ctx.field.options).filter(([k]) => on.has(k)).map(([, l]) => l).join(', ')
  },
  Edit: ({ value, onChange, field }) => {
    const on = new Set(Array.isArray(value) ? value : [])
    const flip = (k) => onChange(pairs(field.options).map(([x]) => x).filter((x) => (x === k ? !on.has(x) : on.has(x))))
    return (
      <span className="rl-pair cf-choices">
        {pairs(field.options).map(([k, l]) => (
          <button key={k} type="button" className={`rl-btn${on.has(k) ? ' on' : ''}`} aria-pressed={on.has(k)} onClick={() => flip(k)}>{l}</button>
        ))}
      </span>
    )
  },
  tidy: (v) => (Array.isArray(v) ? v.filter(Boolean) : []),
})

/** One of this project's tasks, by id (a task's `after`: it concerns a participant only once
 *  that task has reached the statuses named beside it). */
registerType('taskref', {
  empty: () => '',
  text(v, ctx) { return (ctx.doc?.tasks || []).find((t) => t.id === v)?.name || '' },
  Edit: ({ value, onChange, ctx }) => (
    <Select className="rl-in" value={value || ''} onChange={(e) => onChange(e.target.value)}>
      <option value="">—</option>
      {(ctx?.doc?.tasks || []).filter((t) => t.id !== ctx?.rec?.id).map((t) => <option key={t.id} value={t.id}>{t.name || t.id}</option>)}
    </Select>
  ),
})
