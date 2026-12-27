import './strings.js'
import { useRef, useState } from 'react'
import { RackField } from './fields.jsx'
import { PORTAL_BASE, PORTAL_SERVICE } from './portal.js'
import { tr } from 'lilak-ui/i18n.jsx'
import { IconButton } from './iconbutton.jsx'

/** A record's "record address" (in full, "lilak record address"): server,
 *  /pp/<service>/<project>/, its list, its id, and the portal's version it was
 *  copied under (`?v=`). One line to hand an agent; MCP get_record / get_note
 *  take it whole as `path`. A page opened as localhost names its portal by the
 *  host's own name (kiki.local), so the line says which computer it is from. */
const LOOPBACK = /^(localhost|127\.0\.0\.1|\[::1\])$/
const origin = () => (LOOPBACK.test(location.hostname) && PORTAL_SERVICE.host
  ? `${location.protocol}//${PORTAL_SERVICE.host}${location.port ? `:${location.port}` : ''}` : location.origin)
/** A part of the address with what ends a link in a chat or a note — a space, a quote,
 *  <>, #, ?, % and their kind — written as %XX, so pasted anywhere the whole line is one
 *  link; and a / (a file's id: lilak_flow, nptool_runner) so the id stays one part of the
 *  path MCP splits. Hangul and the rest stay as they read; a browser and MCP decode it back. */
export const pathPart = (s) => String(s).replace(/[\s"'<>`{}|\\^#?%[\]/]/g, (c) => encodeURIComponent(c) === c ? `%${c.charCodeAt(0).toString(16).toUpperCase().padStart(2, '0')}` : encodeURIComponent(c))
export const recordPath = (kind, id) =>
  `${origin()}${PORTAL_BASE.replace(/\/$/, '')}/${kind ? `${pathPart(kind)}/` : ''}${pathPart(id)}${PORTAL_SERVICE.version ? `?v=${PORTAL_SERVICE.version}` : ''}`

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
      {/* one line, the box and its button, as the MCP line above it (mcproute) */}
      <div className="rl-mcp-line">
        <input ref={box} className="rl-agentline" readOnly value={line} title={line} onFocus={(e) => e.target.select()} />
        <IconButton icon={done ? 'check' : 'copy'} className="rl-copy" title={tr(done ? "rk_copied" : "rk_copy")} onClick={copy} />
      </div>
    </RackField>
  )
}
