import './strings.js'
import { useRef, useState } from 'react'
import { RackField } from './fields.jsx'
import { PORTAL_BASE, PORTAL_SERVICE } from './portal.js'
import { tr } from 'lilak-ui/i18n.jsx'

/** A record's "record address" (in full, "lilak record address"): server,
 *  /pp/<service>/<project>/, its list, its id, and the portal's version it was
 *  copied under (`?v=`). One line to hand an agent; MCP get_record / get_note
 *  take it whole as `path`. A page opened as localhost names its portal by the
 *  host's own name (kiki.local), so the line says which computer it is from. */
const LOOPBACK = /^(localhost|127\.0\.0\.1|\[::1\])$/
const origin = () => (LOOPBACK.test(location.hostname) && PORTAL_SERVICE.host
  ? `${location.protocol}//${PORTAL_SERVICE.host}${location.port ? `:${location.port}` : ''}` : location.origin)
export const recordPath = (kind, id) =>
  `${origin()}${PORTAL_BASE.replace(/\/$/, '')}/${kind ? `${kind}/` : ''}${id}${PORTAL_SERVICE.version ? `?v=${PORTAL_SERVICE.version}` : ''}`

/** The top line of every record's edit tab: that path, copied whole. */
export function PathLine({ kind, id }) {
  const [done, setDone] = useState(false)
  const box = useRef(null)
  if (!id) return null
  const line = recordPath(kind, id)
  const copy = async () => {
    // The clipboard API wants a secure page; a portal on http (kiki.local) falls back.
    try { await navigator.clipboard.writeText(line) } catch { box.current?.select(); document.execCommand('copy') }
    setDone(true); setTimeout(() => setDone(false), 1200)
  }
  return (
    <RackField label={<span title="Record address (lilak record address)">{tr("rk_record_address")}</span>}>
      <input ref={box} className="rl-agentline" readOnly value={line} title={line} onFocus={(e) => e.target.select()} />
      <button type="button" className="rl-btn rl-swap" onClick={copy}>{tr(done ? "rk_copied" : "rk_copy")}</button>
    </RackField>
  )
}
