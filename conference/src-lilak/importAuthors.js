// 'authors에서 불러오기': everyone in this set's authors project who is not yet a participant
// comes in at once (tasks.js fromAuthors), as one save.
import { tr } from 'lilak-ui/i18n.jsx'
import { linkProject, remoteDocOf, newId } from 'racklist/portal.js'
import { fromAuthors } from './tasks.js'
import { PEOPLE } from './def.jsx'

export async function importAuthors(api) {
  const proj = linkProject('authors')
  const got = proj ? await remoteDocOf('authors', proj) : null
  if (!got || got.denied) { api.setNote?.(tr('cf_import_none')); return }
  const made = fromAuthors(api.doc, got.authors, proj, PEOPLE.label, newId)
  if (!made.length) { api.setNote?.(tr('cf_import_nothing')); return }
  await api.commit({ participants: [...made, ...(api.doc.participants || [])] }, tr('cf_import_done', made.length))
}
