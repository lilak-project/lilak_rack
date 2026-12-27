import { useState } from 'react'
import KitIcon from 'lilak-ui/icons.jsx'
import { IC_ROW } from './iconsize.js'
import { load, save } from './portal.js'
import { press } from './press.js'

/** What a toolbox's tab is made of, whatever service it is in (rack.css, "a toolbox's parts"):
 *
 *    <BoxActs note="318 words"> … IconButtons, <BoxGap /> between groups … </BoxActs>     what is done, first
 *    <BoxNote bad>…</BoxNote>                                                         one line that wants reading
 *    <BoxSec id="note-props" label="…" n={3} acts={…}>                                a band that folds, its things under it:
 *      <div className="rl-rec"><RackField …/></div>                                     names and values, or
 *      <ul className="rl-tlist"><li>…</li></ul>                                         a list, or a <p className="rl-tempty">
 *    </BoxSec>
 *
 *  A long explanation is a button's title, not a line of its own. */
export const BoxActs = ({ note, children }) => (
  <div className="rl-tacts">{children}{note != null && <span className="rl-tnote">{note}</span>}</div>
)
export const BoxGap = () => <i className="rl-tgap" aria-hidden="true" />
export const BoxNote = ({ bad, children }) => <div className={`rl-tsay${bad ? ' bad' : ''}`}>{children}</div>

/** `id`: what the fold is remembered under, for every record alike. `shut`: folded until opened once. */
export function BoxSec({ id, label, n, acts, shut = false, children }) {
  const key = `rl-sec:${id}`
  const [open, setOpen] = useState(() => load(key, shut ? 'shut' : 'open') !== 'shut')
  const flip = () => { save(key, open ? 'shut' : 'open'); setOpen(!open) }
  return (
    <section className="rl-tsec">
      <div className="rl-tband">
        <button type="button" aria-expanded={open} {...press(flip)}>
          <KitIcon name={open ? 'caret-down' : 'caret-right'} size={IC_ROW} weight="bold" />{label}{n != null && <small>{n}</small>}
        </button>
        {open ? acts : null}
      </div>
      {open ? children : null}
    </section>
  )
}
