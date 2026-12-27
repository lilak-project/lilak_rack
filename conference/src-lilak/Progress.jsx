/**
 * 처리 현황 — one task at a time: every participant it concerns, in a column per status,
 * the done ones apart from the rest. A status is changed where the person stands; the
 * name opens their record. Narrowed by role and by whether they still come. Who may move
 * whom is `canMove(task)` (admin and LOC any task, the programme committee its own); the
 * server checks it again (backend roles.py).
 */
import './strings.js'
import { useState } from 'react'
import { tr } from 'lilak-ui/i18n.jsx'
import Select from 'lilak-ui/components/Select.jsx'
import { portalUser } from 'racklist/portal.js'
import { meClass } from 'racklist/me.jsx'
import { sortedTasks, byStatus, withMark } from './tasks.js'
import { ROLES } from './def.jsx'

const nameOf = (p) => (Array.isArray(p.person) ? p.person[0] : p.person)?.label || p.id

export default function Progress({ api, canMove = () => true }) {
  const doc = api.doc
  const tasks = sortedTasks(doc)
  const [tid, setTid] = useState(tasks[0]?.id || '')
  const [role, setRole] = useState('')
  const [all, setAll] = useState(false)          // also those who cancelled or do not come
  const task = tasks.find((t) => t.id === tid) || tasks[0]
  if (!task) return <p className="rl-msg">{tr('cf_no_tasks')}</p>
  const keep = (p) => (!role || (p.roles || []).includes(role)) && (all || !['cancelled', 'absent'].includes(p.attend))
  const groups = byStatus(doc, task, keep)
  const move = (pid, status) => api.commit({ marks: withMark(doc, pid, task, { status }, new Date().toISOString(), portalUser()?.email || '') })
  const col = (g) => (
    <section key={g.key} className={`cf-col${g.done ? ' done' : ''}`}>
      <h4>{g.label || g.key} <span className="rl-hint">{g.people.length}</span></h4>
      {g.people.map((p) => (
        <div key={p.id} className="cf-person">
          <button type="button" className={`rl-lnk${meClass(p.person)}`} onClick={() => api.openItem(p.id)}>{nameOf(p)}</button>
          {canMove(task) && (
            <Select className="rl-in" value={g.key} aria-label={tr('cf_progress_move')} onChange={(e) => move(p.id, e.target.value)}>
              {groups.map((x) => <option key={x.key} value={x.key}>{x.label || x.key}</option>)}
            </Select>
          )}
        </div>
      ))}
    </section>
  )
  const open = groups.filter((g) => !g.done), done = groups.filter((g) => g.done)
  return (
    <div className="cf-progress">
      <div className="cf-progress-bar">
        <span className="rl-pair">
          {tasks.map((t) => <button key={t.id} type="button" className={`rl-btn${t.id === task.id ? ' on' : ''}`} onClick={() => setTid(t.id)}>{t.name}</button>)}
        </span>
        <Select className="rl-in" value={role} aria-label={tr('cf_roles')} onChange={(e) => setRole(e.target.value)}>
          <option value="">{tr('cf_progress_all_roles')}</option>
          {ROLES.map((r) => <option key={r} value={r}>{tr(`cf_role_${r}`)}</option>)}
        </Select>
        <label className="rl-hint"><input type="checkbox" checked={all} onChange={(e) => setAll(e.target.checked)} /> {tr('cf_progress_all')}</label>
      </div>
      {task.due && <p className="rl-hint">{tr('cf_t_due')}: {task.due}</p>}
      <div className="cf-cols">
        <div className="cf-side"><h3>{tr('cf_progress_open')}</h3><div className="cf-row">{open.map(col)}</div></div>
        <div className="cf-side"><h3>{tr('cf_progress_done')}</h3><div className="cf-row">{done.map(col)}</div></div>
      </div>
    </div>
  )
}
