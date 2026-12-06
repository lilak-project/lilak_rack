/**
 * Tasks — the steps a conference runs each participant through (Indico registration,
 * visa, invitation letter, abstract, meals …), defined on screen, not in code.
 *
 *   tasks   { id, name, statuses: [{ key, label, done, makes }], fields: [{ k, label, type, options }],
 *             due, order, program, roles, attend, after, afterStatus, note }
 *   marks   { id: '<participant id>:<task id>', participant, task, status, values }
 *
 * One mark per participant and task, its id made of the two: two people changing the
 * same person's different tasks never touch one record, and two servers making the same
 * pair make the same record (rack sync merges by record). No mark: the task's first status.
 */
export const markId = (pid, tid) => `${pid}:${tid}`
export const statusesOf = (task) => (Array.isArray(task?.statuses) && task.statuses.length
  ? task.statuses.filter((s) => s?.key) : [{ key: 'todo', label: '', done: false }, { key: 'done', label: '', done: true }])
export const sortedTasks = (doc) => [...(doc?.tasks || [])].sort((a, b) =>
  (Number(a.order) || 0) - (Number(b.order) || 0) || String(a.name || '').localeCompare(String(b.name || '')))

/** Whether a task concerns this participant. Each condition the task sets must hold:
 *  `roles` (one of them), `attend` (their attendance is one of these), `after` + `afterStatus`
 *  (another task has reached one of those statuses for them — visa 'need' → invitation letter,
 *  abstract 'oral' → talk scheduling). `doc` is needed only for `after`. */
const keys = (v) => (Array.isArray(v) ? v : String(v || '').split(/[\s,]+/)).filter(Boolean)
export function appliesTo(task, p, doc) {
  if (task?.roles?.length && !(p?.roles || []).some((r) => task.roles.includes(r))) return false
  if (task?.attend?.length && !task.attend.includes(p?.attend || 'invite')) return false
  if (task?.after && doc) {
    const before = (doc.tasks || []).find((t) => t.id === task.after)
    // `orRequested`: also whoever asked for it themselves — their status moved off the first
    // (an invitation letter for a trip's approval, with no visa needed)
    const asked = task.orRequested && markOf(doc, p.id, task).status !== statusesOf(task)[0].key
    if (before && !keys(task.afterStatus).includes(markOf(doc, p.id, before).status) && !asked) return false
  }
  return true
}

/** A task one can still ask for: it concerns this person once requested (`orRequested`), and
 *  only the `after` condition keeps it from them now — shown on the participant to be asked for. */
export const canRequest = (task, p, doc) => !!task?.orRequested && !appliesTo(task, p, doc)
  && appliesTo({ ...task, after: '' }, p, doc)

export function markOf(doc, pid, task) {
  const m = (doc?.marks || []).find((x) => x.id === markId(pid, task.id))
  const keys = statusesOf(task).map((s) => s.key)
  return { status: m && keys.includes(m.status) ? m.status : keys[0], values: m?.values || {}, mark: m || null }
}
export const isDone = (task, key) => !!statusesOf(task).find((s) => s.key === key)?.done

/** The tasks this participant has not finished. */
export const openTasks = (doc, p) => sortedTasks(doc).filter((t) => appliesTo(t, p, doc) && !isDone(t, markOf(doc, p.id, t).status))

/** doc.marks with one pair changed ({ status } and/or { values }); a new mark when there was none. */
export function withMark(doc, pid, task, change, now = new Date().toISOString(), by = '') {
  const id = markId(pid, task.id)
  const cur = markOf(doc, pid, task)
  const next = { id, participant: pid, task: task.id, status: cur.status, values: cur.values,
    ...(cur.mark || {}), ...change, values: { ...cur.values, ...(change.values || {}) }, updatedAt: now, ...(by ? { by } : {}) }
  const rest = (doc?.marks || []).filter((m) => m.id !== id)
  return [next, ...rest]
}

/** Participants grouped by this task's statuses (only those it concerns), in the statuses' order. */
export function byStatus(doc, task, keep = () => true) {
  const groups = statusesOf(task).map((s) => ({ ...s, people: [] }))
  for (const p of doc?.participants || []) {
    if (!appliesTo(task, p, doc) || !keep(p)) continue
    const st = markOf(doc, p.id, task).status
    groups.find((g) => g.key === st)?.people.push(p)
  }
  return groups
}

/** New participant records for the authors not yet among them (by the author's id). */
export function fromAuthors(doc, authors, proj, label, newId) {
  const have = new Set((doc?.participants || []).map((p) => (Array.isArray(p.person) ? p.person[0] : p.person)?.id).filter(Boolean))
  const now = new Date().toISOString()
  return (authors || []).filter((a) => a?.id && !have.has(a.id)).map((a) => ({
    id: newId(), person: { svc: 'authors', proj, id: a.id, label: label(a) }, roles: [], attend: 'invite',
    createdAt: now, updatedAt: now,
  }))
}

/** The marks left when a task goes (its marks go with it). */
export const marksWithout = (doc, tid) => (doc?.marks || []).filter((m) => m.task !== tid)

/** When this person arrives and leaves: the itinerary task's arrive and depart (phase 2's
 *  assignment reads it — the participant record no longer holds them). */
export function travelOf(doc, pid) {
  const t = (doc?.tasks || []).find((x) => x.id === 'itinerary')
  const v = t ? markOf(doc, pid, t).values : {}
  return { arrive: v.arrive || '', depart: v.depart || '' }
}
