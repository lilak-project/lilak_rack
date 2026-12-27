import './strings.js'
import { useEffect, useRef, useState } from 'react'
import { RackField } from './fields.jsx'
import { authHeaders, PORTAL_PROJECT, PORTAL_SERVICE } from './portal.js'
import { tr } from 'lilak-ui/i18n.jsx'
import { IconButton } from './iconbutton.jsx'

/** Which MCP connection reaches this project — the line a person hands an agent
 *  ("use lilak-jobboard, project note/notes-job"). The portal answers
 *  (GET /api/mcp-route), best fit first: a token for this project, then one for
 *  the whole service, then one for the whole portal; writing before reading. */
export const routeName = (r) => r?.client || r?.token || ''
export const routeLine = (r, svc, proj) => `MCP: ${routeName(r)} › ${proj ? `${svc}/${proj}` : svc}`

const asked = new Map()   // one question per project a page is open
const ask = (svc, proj) => {
  const k = `${svc}/${proj}`
  if (!asked.has(k)) {
    asked.set(k, fetch(`/api/mcp-route?svc=${encodeURIComponent(svc)}${proj ? `&proj=${encodeURIComponent(proj)}` : ''}`,
      { headers: authHeaders() }).then((r) => (r.ok ? r.json() : null)).catch(() => null))
  }
  return asked.get(k)
}

export function McpRoute({ svc = PORTAL_SERVICE.name, proj = PORTAL_PROJECT, field = true }) {
  const [got, setGot] = useState(undefined)
  const [done, setDone] = useState(false)
  const box = useRef(null)
  useEffect(() => { let live = true; if (svc) ask(svc, proj).then((g) => { if (live) setGot(g) }); return () => { live = false } }, [svc, proj])
  if (!svc || got === undefined || got === null) return null     // not asked yet, or not ours to know
  const [best, ...rest] = got.routes || []
  const line = best ? routeLine(best, svc, proj) : ''
  const copy = async () => {
    try { await navigator.clipboard.writeText(line) } catch { box.current?.select(); document.execCommand('copy') }
    setDone(true); setTimeout(() => setDone(false), 1200)
  }
  const body = best ? (
    <div className="rl-mcp">
      <div className="rl-mcp-line">
        <input ref={box} className="rl-agentline" readOnly value={line} title={`${line}\n${got.url || ''}`} onFocus={(e) => e.target.select()} />
        <IconButton icon={done ? 'check' : 'copy'} className="rl-copy" title={tr(done ? 'rk_copied' : 'rk_copy')} onClick={copy} />
      </div>
      {rest.length > 0 && (
        <details className="rl-mcp-more">
          <summary>{tr('rk_mcp_more', rest.length)}</summary>
          {rest.map((r) => <div key={`${r.token}:${r.client}`}>{routeLine(r, svc, proj)} · {tr(r.write ? 'rk_mcp_write' : 'rk_mcp_read')}</div>)}
        </details>
      )}
    </div>
  ) : <span className="rl-hint">{tr('rk_mcp_none')}</span>
  return field ? <RackField label={<span title={tr('rk_mcp_hint')}>MCP</span>}>{body}</RackField> : body
}
