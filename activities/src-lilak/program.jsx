import './strings.js'
import { useEffect, useState } from 'react'
import { tr } from 'lilak-ui/i18n.jsx'
import { useZone, meClass } from 'racklist'
import './program.css'

/**
 * 하위 목록 — the talks inside a larger event (a conference's, a PAC's), on that
 * event's own editor: by day, then by session, in time order; a press opens one.
 *
 * Nothing is stored for it. Each talk says which event it is part of (`parent`),
 * and that is the only copy of the link — so the list can never disagree with it.
 *
 * The talk going on now is lit (looked at again each minute), by the clock of
 * the zone the times are shown in; in a break, a line over the one that comes next.
 */

/** The records that are part of `rec`, in the order they happen. */
export function programOf(rec, items) {
  if (!rec?.id) return []
  const at = (r) => `${r.start || ''} ${r.startTime || ''}`
  return (items || []).filter((r) => r.parent?.id === rec.id).sort((a, b) => at(a).localeCompare(at(b)) || String(a.name).localeCompare(String(b.name)))
}

/** The list as it is drawn: [{ day, sessions: [{ session, talks }] }] — a
 *  session a run of talks under one name, so one that sits twice is two. */
export function programRows(talks) {
  const days = []
  for (const t of talks) {
    const day = String(t.start || '').slice(0, 10)
    let d = days[days.length - 1]
    if (!d || d.day !== day) { d = { day, sessions: [] }; days.push(d) }
    let s = d.sessions[d.sessions.length - 1]
    if (!s || s.session !== (t.session || '')) { s = { session: t.session || '', talks: [] }; d.sessions.push(s) }
    s.talks.push(t)
  }
  return days
}

// Beside the name: the talk's title — or, with none, who speaks.
const who = (t) => t.title || [t.speaker, t.affiliation && `(${t.affiliation})`].filter(Boolean).join(' ')

/** The day and time it is now, as a clock in `zone` reads (the browser's with none): { day, time 'HH:MM' }. */
export function clockNow(zone, at = new Date()) {
  let s
  try { s = at.toLocaleString('sv-SE', zone ? { timeZone: zone } : undefined) } catch { s = at.toLocaleString('sv-SE') }
  return { day: s.slice(0, 10), time: s.slice(11, 16) }
}

/** Is this talk going on at `now`? From its start to its end — an hour, with no end. */
export function onNow(t, now) {
  const st = String(t.startTime || '')
  if (!st || String(t.start || '').slice(0, 10) !== now.day) return false
  const end = t.endTime || `${String(Math.min(23, Number(st.slice(0, 2)) + 1)).padStart(2, '0')}:${st.slice(3, 5)}`
  return st <= now.time && now.time < end
}

/** Between talks (a break): the one that comes next today — a line is drawn over it,
 *  where now falls in the list. None while a talk is on, or when the day's are over. */
export function nextUp(talks, now) {
  if (talks.some((t) => onNow(t, now))) return null
  const later = talks.filter((t) => String(t.start || '').slice(0, 10) === now.day && String(t.startTime || '') > now.time)
  return later.sort((a, b) => String(a.startTime).localeCompare(String(b.startTime)))[0]?.id || null
}

function Program({ talks, ctx }) {
  const [zone] = useZone(ctx.def)
  const [now, setNow] = useState(() => clockNow(zone))
  useEffect(() => {
    setNow(clockNow(zone))
    const t = setInterval(() => setNow(clockNow(zone)), 60000)
    return () => clearInterval(t)
  }, [zone])
  const next = nextUp(talks, now)
  return (
    <div className="aa-program">
      <div className="rl-hint">{tr('aa_program_count', talks.length)}</div>
      {programRows(talks).map((d) => (
        <div key={d.day} className="aa-program-day">
          <b>{d.day}</b>
          {d.sessions.map((s, i) => (
            <div key={i} className="aa-program-session">
              {s.session && <span className="aa-program-name">{s.session}</span>}
              {s.talks.map((t) => (
                <button key={t.id} type="button" className={`aa-program-talk${onNow(t, now) ? ' now' : ''}${t.id === next ? ' next' : ''}`} onClick={() => ctx.openItem?.(t.id)}>
                  <span className="aa-program-time">{t.startTime || ''}</span>
                  <span>{t.name}</span>
                  <span className={`rl-hint${t.title ? '' : meClass(t.speaker)}`}>{who(t)}</span>
                </button>
              ))}
            </div>
          ))}
        </div>
      ))}
    </div>
  )
}

export const PROGRAM = {
  text: (v) => (v || []).map((t) => t.name).join(', '),
  sort: (v) => (v || []).length || null,
  cell: (v) => ((v || []).length ? String(v.length) : '·'),
  Show: ({ value, ctx }) => ((value || []).length
    ? <Program talks={value} ctx={ctx} />
    : <span className="rl-hint">{tr('aa_program_none')}</span>),
}
