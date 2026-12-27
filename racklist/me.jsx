import { useEffect, useState } from 'react'
import { authHeaders, load, portalUser } from './portal.js'
import { nameKey } from './tags.js'

/**
 * Which person of authors the signed-in account IS, so that their own name stands out wherever a
 * person is named (rack.css .rl-me). Kept on the account (portal prefs.me: { proj, id, names, emails }),
 * chosen in authors; this browser's copy (`lilak.me`) is what a page draws with until the account answers.
 */
const KEY = 'lilak.me'
const PREFS = '/api/account/prefs'
let now = load(KEY, null)
let ask = null
const seen = new Set()
function put(m) {
  if (JSON.stringify(m) === JSON.stringify(now)) return
  now = m
  try { if (m) localStorage.setItem(KEY, JSON.stringify(m)); else localStorage.removeItem(KEY) } catch { /* private window */ }
  seen.forEach((f) => f(m))
}
if (typeof window !== 'undefined') window.addEventListener('storage', (e) => { if (e.key === KEY) { now = load(KEY, null); seen.forEach((f) => f(now)) } })
const askMe = () => (ask ||= fetch(PREFS, { headers: authHeaders() })
  .then((r) => (r.ok ? r.json() : null)).then((x) => { if (x?.prefs) put(x.prefs.me || null) }).catch(() => {}))

/** The person this account is, or null. A page that calls it is drawn again when that changes. */
export function useMe() {
  const [me, set] = useState(now)
  useEffect(() => { seen.add(set); set(now); askMe(); return () => { seen.delete(set) } }, [])
  return me
}

/** Choose who this account is (null: nobody). Throws when the portal did not keep it. */
export async function setMe(me) {
  const r = await fetch(PREFS, { method: 'PUT', headers: { ...authHeaders(), 'Content-Type': 'application/json' }, body: JSON.stringify({ me }) })
  const kept = r.ok ? (await r.json()).prefs?.me || null : undefined
  if (kept === undefined || (kept?.id || '') !== (me?.id || '')) throw new Error(`PUT ${PREFS} → ${r.status}`)
  put(kept)
}

/** Is this me? A link to a person ({ id }) by its id alone, two people may share a name; a link with
 *  nobody behind it, or plain text, by the whole name or address, never a part of it. A list: any of them. */
export function isMe(who) {
  if (!now || !who) return false
  if (Array.isArray(who)) return who.some(isMe)
  if (typeof who === 'object') return who.id ? who.id === now.id : isMe(who.label)
  const s = String(who).trim()
  if (s.includes('@')) return [...(now.emails || []), ...(portalUser()?.names || [])].some((e) => e.toLowerCase() === s.toLowerCase())
  const k = nameKey(s)
  return !!k && (now.names || []).some((n) => nameKey(n) === k)
}
/** The class a person's name wears: ' rl-me' or ''. */
export const meClass = (who) => (isMe(who) ? ' rl-me' : '')
/** A person's name as a list's cell: a chip when it is me, else the bare words, which the list's search
 *  lights (table.jsx). `who`: what to tell them by, where that is not the words shown. */
export const named = (text, who = text) => (isMe(who) ? <span className="rl-me">{text}</span> : text)
/** The same in a line of JSX. */
export const Who = ({ who, children }) => named(children, who)
