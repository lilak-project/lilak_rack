import './strings.js'
import { tr } from 'lilak-ui/i18n.jsx'
import './program.css'

/**
 * 하위 목록 — the talks inside a larger event (a conference's, a PAC's), on that
 * event's own editor: by day, then by session, in time order; a press opens one.
 *
 * Nothing is stored for it. Each talk says which event it is part of (`parent`),
 * and that is the only copy of the link — so the list can never disagree with it.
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

export const PROGRAM = {
  text: (v) => (v || []).map((t) => t.name).join(', '),
  sort: (v) => (v || []).length || null,
  cell: (v) => ((v || []).length ? String(v.length) : '·'),
  Show: ({ value, ctx }) => {
    const talks = value || []
    if (!talks.length) return <span className="rl-hint">{tr('aa_program_none')}</span>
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
                  <button key={t.id} type="button" className="aa-program-talk" onClick={() => ctx.openItem?.(t.id)}>
                    <span className="aa-program-time">{t.startTime || ''}</span>
                    <span>{t.name}</span>
                    <span className="rl-hint">{who(t)}</span>
                  </button>
                ))}
              </div>
            ))}
          </div>
        ))}
      </div>
    )
  },
}
