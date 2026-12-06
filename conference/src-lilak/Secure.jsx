/**
 * The sensitive bundle of one participant: passport, birth date, nationality in detail,
 * and their files (passport copy, receipt). An admin's, opened beside the record; read
 * and saved only through /api/secure/<id> (backend secure.py), which logs each request.
 * Never part of the project's document. No card or account number has a place here.
 */
import './strings.js'
import { useEffect, useState } from 'react'
import { tr } from 'lilak-ui/i18n.jsx'
import { RackField, RackActions, typeOf } from 'racklist'
import { PORTAL_BASE, authHeaders } from 'racklist/portal.js'

const url = (pid) => `${PORTAL_BASE}/api/secure/${encodeURIComponent(pid)}`
const FIELDS = [
  { k: 'passportName', label: 'cf_s_passport_name', type: 'text' },
  { k: 'passportNo', label: 'cf_s_passport_no', type: 'text' },
  { k: 'passportExpiry', label: 'cf_s_passport_expiry', type: 'date' },
  { k: 'birthDate', label: 'cf_s_birth', type: 'date' },
  { k: 'nationality', label: 'cf_s_nationality', type: 'text' },
  { k: 'nationalityDetail', label: 'cf_s_nationality_detail', type: 'text' },
  // passport copy, receipt …: their own store (uploads_secure), not the record's files
  { k: 'files', label: 'cf_s_files', type: 'uploads', prefix: '/api/secure/uploads' },
  { k: 'note', label: 'cf_s_note', type: 'longtext' },
]

export default function Secure({ tab, api }) {
  const pid = tab.who
  const [rec, setRec] = useState(null)
  const [saved, setSaved] = useState(null)
  const [err, setErr] = useState('')
  useEffect(() => {
    fetch(url(pid), { headers: authHeaders() }).then(async (r) => {
      if (!r.ok) throw new Error((await r.json().catch(() => ({}))).detail || r.status)
      return r.json()
    }).then((j) => { setRec(j); setSaved(j) }).catch((e) => setErr(String(e.message || e)))
  }, [pid])
  const dirty = rec && JSON.stringify(rec) !== JSON.stringify(saved)
  const save = async () => {
    const r = await fetch(url(pid), { method: 'PUT', headers: { ...authHeaders(), 'Content-Type': 'application/json' }, body: JSON.stringify(rec) })
    if (!r.ok) { setErr((await r.json().catch(() => ({}))).detail || String(r.status)); return }
    const j = await r.json(); setRec(j); setSaved(j); api.setNote?.(tr('cf_s_saved'))
  }
  if (err) return <p className="rl-msg">{err}</p>
  if (!rec) return <p className="rl-msg">{tr('rk_loading')}</p>
  return (
    <div className="rl-edit">
      <RackActions onSave={save} saveDisabled={!dirty} onCancel={() => api.closeEdit?.(tab.id)} hint={tr('cf_s_hint')} />
      <div className="rl-rec">
        {FIELDS.map((fl) => {
          const T = typeOf(fl)
          const field = { ...fl, label: tr(fl.label) }
          return (
            <RackField key={fl.k} label={field.label}>
              <T.Edit value={rec[fl.k] ?? T.empty()} field={field} ctx={{ field }} onChange={(v) => setRec((s) => ({ ...s, [fl.k]: v }))} />
            </RackField>
          )
        })}
      </div>
    </div>
  )
}
