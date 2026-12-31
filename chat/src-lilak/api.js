/** The room's messages are the portal's own chat (`/api/chat/*`); what the room is, this service's (`api/room`). */
import { PORTAL_BASE, PORTAL_PROJECT, authHeaders } from 'racklist/portal.js'
import { currentLang } from 'lilak-ui/i18n.jsx'

export const ROOM = `chat/${PORTAL_PROJECT}`

async function ask(url, { method = 'GET', json, body } = {}) {
  const r = await fetch(url, {
    method, body: json ? JSON.stringify(json) : body,
    headers: { ...authHeaders(), 'X-Lang': currentLang(), ...(json ? { 'Content-Type': 'application/json' } : {}) },
  })
  if (!r.ok) {
    const said = (await r.json().catch(() => null))?.detail
    throw new Error(typeof said === 'string' ? said : `${r.status}`)
  }
  return r
}
const chat = (path, o) => ask(`/api/chat/${path}`, o)
const q = (o) => new URLSearchParams({ room: ROOM, ...o })

export const readRoom = () => ask(`${PORTAL_BASE}/api/room`).then((r) => r.json())
export const saveRoom = (json) => ask(`${PORTAL_BASE}/api/room`, { method: 'PUT', json }).then((r) => r.json())
/** The portal keeps a project's room from the moment someone opens it; asking again changes nothing. */
export const openRoom = () => chat('rooms', { method: 'POST', json: { service: 'chat', project: PORTAL_PROJECT } })
export const readMessages = (o = {}) => chat(`messages?${q(o)}`).then((r) => r.json())
export const sendMessage = (body, attachments) => chat('messages', { method: 'POST', json: { room: ROOM, body, attachments } })
export const dropMessage = (id) => chat(`messages/${id}`, { method: 'DELETE' })
export const sawMessage = (id) => chat('read', { method: 'POST', json: { room: ROOM, id } })
export const fileBlob = (id) => chat(`files/${id}?${q()}`).then((r) => r.blob())
export function uploadFile(file) {
  const body = new FormData()
  body.append('file', file)
  return chat('upload', { method: 'POST', body }).then((r) => r.json())
}
