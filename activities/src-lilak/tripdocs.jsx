import './strings.js'
import { tr } from 'lilak-ui/i18n.jsx'
import { addRecordIn, forgetRemote, linkProject, PORTAL_PROJECT } from 'racklist'

const REPORTS = 'paperwork'

/** What an activity's trip starts with in paperwork (its plan and its report are made from that one
 *  record): its kind and the link back, nothing else. Paperwork reads the activity through that link
 *  when the record first opens and fills the name, the days away, the place and the traveller itself
 *  (its def's activity field) — the rule for that lives there, once. */
export const tripDoc = (a) => ({ kind: 'trip', activity: { svc: 'activities', proj: PORTAL_PROJECT, id: a.id } })

/** The record this activity already has: pressing again opens it, it does not make a second. */
export const sameTripDoc = (a) => (r) => !['purchase', 'shelf'].includes(r.kind) && r.activity?.id === a.id

/** An activity with a trip abroad, saved: the two documents are for it. */
export const hasTripDoc = (a) => !!a?.id && !a.parent && a.tripKind === '국외' && !a.online && a.role !== 'absence'

/** …and it has none yet (known once paperwork's records are read). */
export const needsTripDoc = (a, ctx) => {
  const had = ctx.remote?.[`${REPORTS}/${linkProject(REPORTS)}`]?.reports
  return hasTripDoc(a) && !!had && !had.some(sameTripDoc(a))
}

/** The + of an activity's links: the record is made in paperwork, tied to this activity and filled
 *  from it → where it is. One it already has comes back instead. */
export async function writeTripDoc(a) {
  try {
    const at = await addRecordIn(REPORTS, 'reports', tripDoc(a), sameTripDoc(a))
    forgetRemote(REPORTS, at.proj)
    return { ...at, label: `${tr('aa_rp_report')} · ${a.name || ''}` }
  } catch (e) { throw new Error(tr('aa_rp_failed', String(e.message || e))) }
}
