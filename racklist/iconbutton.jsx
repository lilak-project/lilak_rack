import { useEffect, useState } from 'react'
import KitIcon from 'lilak-ui/icons.jsx'
import { IC, IC_ROW } from './iconsize.js'
import { serviceIcon } from './portal.js'

/**
 * A button that is an icon in a square (rack.css .rl-to), its word in its title. `href`: a link.
 * `make`: pressing makes the thing there, it is not there yet — a small + says so.
 * `service`: it leads to that service, so it wears the icon the portal shows for it (`icon` until that is known).
 */
export function IconButton({ icon, service, make = false, title, className = '', children, ...rest }) {
  const [own, setOwn] = useState('')
  useEffect(() => {
    if (!service) return undefined
    let live = true
    serviceIcon(service).then((i) => { if (live) setOwn(i) })
    return () => { live = false }
  }, [service])
  const El = rest.href ? 'a' : 'button'
  return (
    <El {...(rest.href ? {} : { type: 'button' })} className={`rl-btn rl-to ${className.trim()}`.trim()} title={title} aria-label={title} {...rest}>
      <KitIcon name={own || icon} size={IC} />{make && <i aria-hidden="true">+</i>}{children}
    </El>
  )
}

/** The one × of rack: shuts, drops or takes off what it stands on, its word in `title`. The editor's
 *  close icon at its size wherever it is (rack.css .rl-x). `undo`: it was dropped, and this puts it back. */
export function RackX({ className = '', undo = false, ...rest }) {
  return (
    <button type="button" className={`rl-x ${className}`.trim()} aria-label={rest.title} {...rest}>
      <KitIcon name={undo ? 'arrow-counter-clockwise' : 'x'} size={IC} />
    </button>
  )
}

/** An icon that stands where a sign would, in a button or a line of words: ‹ › ↑ ↓ + − ▾ ✓ ★ (never the letter). */
export const Ico = ({ className = '', ...rest }) => <KitIcon size={IC_ROW} weight="bold" className={`rl-ico ${className}`.trim()} {...rest} />

/** A sentence out of a dictionary with the sign it starts or ends with drawn as its icon: `✓ My start task`, `Next →`. */
const SIGN = { '✓': 'check', '✗': 'x', '★': 'star', '☆': 'star', '←': 'arrow-left', '→': 'arrow-right', '↗': 'arrow-square-out' }
export function iconed(text) {
  const [, head, words, tail] = /^([✓✗★☆←→])?\s*(.*?)\s*([→↗])?$/s.exec(String(text ?? ''))
  const sign = (c) => <Ico name={SIGN[c]} weight={c === '★' ? 'fill' : 'bold'} />
  return <>{head && <>{sign(head)} </>}{words}{tail && <> {sign(tail)}</>}</>
}
