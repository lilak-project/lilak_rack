/**
 * The participant's side of the tasks: one line per task that concerns this person — its
 * status, and the extra fields it asks for — changed in place. Saved as that pair's mark
 * (tasks.js), not into the participant record, so it never clashes with someone editing
 * the person. A record not yet made has no marks.
 */
import './strings.js'
import { tr } from 'lilak-ui/i18n.jsx'
import Select from 'lilak-ui/components/Select.jsx'
import { registerType, typeOf } from 'racklist'
import { portalUser } from 'racklist/portal.js'
import { sortedTasks, appliesTo, canRequest, statusesOf, markOf, isDone, withMark } from './tasks.js'

const FIELD_TYPE = { dates: 'list', date: 'date', text: 'text', number: 'number', check: 'check', select: 'select', file: 'uploads' }
// a select's choices are written in the task as one line: `KRW, USD, EUR` — or, when a
// choice has a comma of its own (a track's name), separated by semicolons
export const optionsOf = (f) => { const o = String(f.options || ''); return o.split(o.includes(';') ? ';' : ',').map((x) => x.trim()).filter(Boolean) }

export function TaskLine({ task, doc, pid, commit, compact = false, optional = false }) {
  const { status, values } = markOf(doc, pid, task)
  const put = (change) => commit({ marks: withMark(doc, pid, task, change, new Date().toISOString(), portalUser()?.email || '') })
  const done = isDone(task, status)
  return (
    <div className={`cf-task${done ? ' done' : ''}${optional ? ' optional' : ''}`} title={optional ? tr('cf_task_optional') : undefined}>
      <span className="cf-task-name" title={task.note || ''}>{task.name}{task.due ? <small>{` · ${task.due}`}</small> : null}</span>
      <Select className="rl-in cf-task-status" value={status} onChange={(e) => put({ status: e.target.value })}>
        {statusesOf(task).map((s) => <option key={s.key} value={s.key}>{s.label || s.key}</option>)}
      </Select>
      {!compact && !optional && (task.fields || []).filter((f) => f?.k).map((f) => {
        const field = { k: f.k, label: f.label || f.k, type: FIELD_TYPE[f.type] || 'text', placeholder: f.label || f.k, width: 130,
          ...(f.type === 'select' ? { options: optionsOf(f) } : {}) }
        const T = typeOf(field)
        return <T.Edit key={f.k} value={values[f.k] ?? T.empty()} field={field} ctx={{ field }} onChange={(v) => put({ values: { [f.k]: v } })} />
      })}
    </div>
  )
}

registerType('taskmarks', {
  empty: () => null,
  text: () => '',
  Edit: ({ ctx }) => {
    const p = ctx?.rec
    if (!p?.id || ctx.draft) return <span className="rl-hint">{tr('cf_progress_after')}</span>
    const all = sortedTasks(ctx.doc)
    const mine = all.filter((t) => appliesTo(t, p, ctx.doc))
    const ask = all.filter((t) => canRequest(t, p, ctx.doc))   // not theirs yet, but theirs once asked for
    if (!mine.length && !ask.length) return <span className="rl-hint">{tr('cf_no_tasks')}</span>
    return (
      <div className="cf-tasks">
        {mine.map((t) => <TaskLine key={t.id} task={t} doc={ctx.doc} pid={p.id} commit={ctx.commit} />)}
        {ask.map((t) => <TaskLine key={t.id} task={t} doc={ctx.doc} pid={p.id} commit={ctx.commit} optional />)}
      </div>
    )
  },
})
