import { ask, fileSrc } from './api.js'
import { picSizes } from './marks.js'

/** A note as its editor reads it: with the size of each picture it shows, so its room is left before it arrives. */
export const readNote = (id) => ask(`/notes/${encodeURIComponent(id)}?px=1`).then(({ body }) => {
  for (const [name, wh] of Object.entries(body.px || {})) picSizes.set(fileSrc(name, id), wh)
  return body
})

/** The notes a step along the flow would show, read before it is pressed: the press then draws at once, and the
 *  editor reads the note again behind it. `version`: the list's — a copy older than that is not shown at all. */
const AHEAD = new Map()
export const readAhead = (id, version) => {
  if (AHEAD.get(id)?.version === version) return undefined
  return readNote(id).then((body) => { AHEAD.set(id, body) }).catch(() => {})
}
export const takeAhead = (id, version) => {
  const body = AHEAD.get(id)
  AHEAD.delete(id)
  return body && body.version === version ? body : null
}
