import './strings.js'
import { useState } from 'react'
import { tr } from 'lilak-ui/i18n.jsx'
import { addRecordIn, linkProject, PORTAL_PROJECT } from 'racklist'

const REPORTS = 'paperwork'

/** What a trip plan or report (a record in Reports, `kind` trip_plan | trip_report) starts with:
 *  its kind and the link back, nothing else. Reports reads the activity through that link when
 *  the document first opens and fills the name, the days away, the place and the traveller
 *  itself (its def's activity field) — the rule for that lives there, once. */
export const tripDoc = (a, kind) => ({ kind, activity: { svc: 'activities', proj: PORTAL_PROJECT, id: a.id } })

/** The plan (or report) this activity already has: pressing again opens it, it does not make a second. */
export const sameTripDoc = (a, kind) => (r) => r.kind === kind && r.activity?.id === a.id

/** An activity with a trip abroad, saved: Reports' two documents are for it. */
export const hasTripDoc = (a) => !!a?.id && !a.parent && a.tripKind === '국외' && !a.online && a.role !== 'absence'

/** 계획안 쓰기 · 보고서 쓰기, in an activity's editor: the document is made in Reports, tied to
 *  this activity and filled from it, and opens beside it. One it already has is opened instead. */
export function TripDocs({ rec, ctx }) {
  const [busy, setBusy] = useState('')
  if (!hasTripDoc(rec) || !linkProject(REPORTS) || !ctx.openRecord) return null
  const write = async (kind) => {
    setBusy(kind)
    try {
      const at = await addRecordIn(REPORTS, 'reports', tripDoc(rec, kind), sameTripDoc(rec, kind))
      ctx.openRecord({ ...at, label: `${tr(kind === 'trip_report' ? 'aa_rp_report' : 'aa_rp_plan')} · ${rec.name || ''}` })
    } catch (e) {
      ctx.say?.(tr('aa_rp_failed', String(e.message || e)))
    } finally { setBusy('') }
  }
  return (
    <>
      <button type="button" className="rl-btn" disabled={!!busy} title={tr('aa_rp_write_hint')} onClick={() => write('trip_plan')}>{tr('aa_rp_write_plan')}</button>
      <button type="button" className="rl-btn" disabled={!!busy} title={tr('aa_rp_write_hint')} onClick={() => write('trip_report')}>{tr('aa_rp_write_report')}</button>
    </>
  )
}
