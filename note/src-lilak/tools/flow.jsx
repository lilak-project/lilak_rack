import '../strings.js'
import { useState } from 'react'
import { press, IconButton, BoxActs, BoxSec } from 'racklist'
import { tr } from 'lilak-ui/i18n.jsx'

/** 흐름 — the notes this one follows on from and leads to (flow.js): the list,
 *  a next note made in the same flow, and putting this one in a flow or out.
 *
 *  The list is a rack list in little: a gutter number (where in the flow this
 *  note stands), the day, the title. The order is the DAYS' — nothing names a
 *  next note — so moving one up or down trades days with its neighbour, and
 *  two notes written on the same day cannot be told apart that way.
 */
function Body({ flow }) {
  const [q, setQ] = useState('')
  if (!flow) return <p className="rl-tempty">{tr('nt_flow_nolist')}</p>
  const { members, here, own, others } = flow
  const s = q.trim().toLowerCase()
  // What was typed, against the title and the day both — "회의 11-03" finds it.
  const hits = !s ? [] : others.filter((x) => `${x.title} ${x.date}`.toLowerCase().includes(s)).slice(0, 20)
  // Up and down trade days: the day is the order, so moving a note
  // IS writing it a different day, and the list says which.
  const mover = (m, other, by) => (
    <IconButton icon={by < 0 ? 'caret-up' : 'caret-down'} disabled={!other || other.date === m.date}
      title={tr(other && other.date === m.date ? 'nt_flow_sameday' : by < 0 ? 'nt_flow_up' : 'nt_flow_down')}
      {...press(() => flow.move(m.id, by))} />
  )
  return (<>
    <BoxActs>
      <IconButton icon="note-blank" make title={tr('nt_flow_follow')} {...press(flow.follow)} />
      {own ? <IconButton icon="link-break" title={tr('nt_flow_out')} {...press(flow.out)} /> : null}
    </BoxActs>
    <BoxSec id="note-flow" label={tr('nt_flow_notes')} n={members.length}>
      {members.length ? (
        <ul className="rl-tlist">
          {members.map((m, i) => (
            <li key={m.id} className={m.id === here ? 'on' : ''}>
              <span className="rl-tnum">{i + 1}</span>
              <button type="button" className="rl-tgo" title={m.title} disabled={m.id === here} {...press(() => flow.step(m.id, m.title))}>{m.title}</button>
              <span className="nt-flow-mv">{mover(m, members[i - 1], -1)}{mover(m, members[i + 1], 1)}</span>
              <span className="rl-tnum">{m.date}</span>
            </li>
          ))}
        </ul>
      ) : <p className="rl-tempty">{tr('nt_flow_none')}</p>}
    </BoxSec>
    {/* Which note to follow on from. A dropdown hid what was found behind a
        second press; the notes themselves stand here instead, and one press
        on the right one is the whole thing. */}
    {!own ? (
      <BoxSec id="note-flow-put" label={tr('nt_flow_put')}>
        <div className="nt-tfind"><input className="rl-in" value={q} placeholder={tr('nt_flow_pick')} onChange={(e) => setQ(e.target.value)} /></div>
        {!s ? null : hits.length ? (
          <ul className="rl-tlist">
            {hits.map((x) => (
              <li key={x.id}>
                <button type="button" className="rl-tgo" title={x.title} {...press(() => { flow.put(x); setQ('') })}>{x.title}</button>
                {x.chain || x.tags?.some((t) => String(t).startsWith('>')) ? <span className="rl-hint">{tr('nt_flow_in')}</span> : null}
                <span className="rl-tnum">{x.date}</span>
              </li>
            ))}
          </ul>
        ) : <p className="rl-tempty">{tr('nt_flow_nohit')}</p>}
      </BoxSec>
    ) : null}
  </>)
}

export default {
  id: 'flow',
  label: 'nt_tool_flow',
  modes: ['md', 'tex'],
  Body,
}
