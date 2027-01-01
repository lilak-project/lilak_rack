/** The room's messages are the portal's own chat (`/api/chat/*`); what the room is, this service's (`api/room`). */
import { PORTAL_BASE, PORTAL_PROJECT, authHeaders } from 'racklist/portal.js'
import { currentLang } from 'lilak-ui/i18n.jsx'

export const ROOM = `chat/${PORTAL_PROJECT}`

async function ask(url, { method = 'GET', json } = {}) {
  const r = await fetch(url, {
    method, body: json && JSON.stringify(json),
    headers: { ...authHeaders(), 'X-Lang': currentLang(), ...(json ? { 'Content-Type': 'application/json' } : {}) },
  })
  if (!r.ok) {
    const said = (await r.json().catch(() => null))?.detail
    throw new Error(typeof said === 'string' ? said : `${r.status}`)
  }
  return r
}
export const readRoom = () => ask(`${PORTAL_BASE}/api/room`).then((r) => r.json())
export const saveRoom = (json) => ask(`${PORTAL_BASE}/api/room`, { method: 'PUT', json }).then((r) => r.json())
/** The portal keeps a project's room from the moment someone opens it; asking again changes nothing. */
export const openRoom = () => ask('/api/chat/rooms', { method: 'POST', json: { service: 'chat', project: PORTAL_PROJECT } })
/** Its groups and the people asked in are the portal's: it judges who enters. */
export const readAccess = () => ask(`/api/chat/room?room=${encodeURIComponent(ROOM)}`).then((r) => r.json())
export const saveAccess = (json) => ask('/api/chat/room', { method: 'PUT', json: { room: ROOM, ...json } }).then((r) => r.json())
/** Put what was said since the last time into the notes now. */
export const tidyRoom = () => ask('/api/chat/agent/tidy', { method: 'POST', json: { room: ROOM } })
export const everyone = () => ask('/api/chat/members?room=portal').then((r) => r.json())
