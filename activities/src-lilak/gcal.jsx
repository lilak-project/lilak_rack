import Select from 'lilak-ui/components/Select.jsx'
import './strings.js'
import { useCallback, useEffect, useState } from 'react'
import { PORTAL_BASE, authHeaders, RackField, RackSwitch, SettingCard } from 'racklist'
import './gcal.css'
import { tr } from 'lilak-ui/i18n.jsx'
import { Ico } from 'racklist/iconbutton.jsx'

/**
 * 구글 캘린더 — step 1, read only (backend/gcal.py). Connect, say which
 * calendar is which, choose calendars to show read-only on the calendar tab,
 * and see how the activities and the two calendars line up before anything
 * is ever synced. Nothing here writes to Google, or to the activities.
 */
const api = async (p, o = {}) => {
  const r = await fetch(`${PORTAL_BASE}/api/gcal${p}`, {
    ...o, headers: { 'Content-Type': 'application/json', ...authHeaders(), ...(o.headers || {}) },
  })
  const body = await r.json().catch(() => ({}))
  if (!r.ok) throw new Error(body.detail || `${r.status}`)
  return body
}
const SIDE = { etc: tr('aa_gc_side_etc'), main: tr('aa_gc_side_main') }
const PART = { main: tr('aa_gc_part_main'), submit: tr('aa_gc_part_submit') }
const days = (a, b) => (a === b ? a : `${a} ~ ${b}`)

export function GcalPanel() {
  const [st, setSt] = useState(null)
  const [cals, setCals] = useState(null)
  const [form, setForm] = useState({ client_id: '', client_secret: '', redirect_uri: '' })
  const [pick, setPick] = useState({ etc: '', main: '' })
  const [over, setOver] = useState([])
  const [rep, setRep] = useState(null)
  const [busy, setBusy] = useState('')
  const [msg, setMsg] = useState({})          // { at: which card, text }
  const say = (e, at = '') => setMsg({ at, text: String(e?.message || e) })
  const said = (at) => (msg.at === at ? msg.text : '')

  const load = useCallback(async () => {
    try {
      const s = await api('/status')
      setSt(s)
      setForm((f) => ({ ...f, client_id: s.client_id || f.client_id,
        redirect_uri: s.redirect_uri || `${window.location.origin}${PORTAL_BASE}/api/gcal/callback` }))
      setPick({ etc: s.calendars?.etc || '', main: s.calendars?.main || '' })
      setOver(s.overlays || [])
      if (s.connected) setCals(await api('/calendars'))
    } catch (e) { say(e) }
  }, [])
  useEffect(() => { load() }, [load])
  // The window Google sends back says when it is done.
  useEffect(() => {
    const on = (e) => { if (e.data === 'gcal:done') load() }
    window.addEventListener('message', on)
    return () => window.removeEventListener('message', on)
  }, [load])

  const run = async (what, f) => {
    setBusy(what); setMsg({})
    try { await f() } catch (e) { say(e, what) } finally { setBusy('') }
  }
  const put = (body) => api('/config', { method: 'PUT', body: JSON.stringify(body) })
  const saveClient = () => run('client', async () => {
    const s = await put(form)
    setSt(s); setForm({ client_id: s.client_id || '', client_secret: '', redirect_uri: s.redirect_uri || form.redirect_uri }); say(tr("aa_saved"), 'client')
  })
  const connect = () => run('auth', async () => { window.open((await api('/auth')).url, 'gcal', 'width=520,height=680') })
  const saveCals = () => run('cals', async () => { setSt(await put({ calendars: pick })); say(tr("aa_gc_saved"), 'cals') })
  const preview = () => run('preview', async () => setRep(await api('/preview')))
  const toggleOver = (c, on) => run('over', async () => {
    const next = on ? [...over, { id: c.id, name: c.name, color: c.color }] : over.filter((x) => x.id !== c.id)
    const s = await put({ overlays: next })
    setSt(s); setOver(s.overlays || next); say(tr("aa_gc_saved"), 'over')
  })

  if (!st) return <p className="rl-msg">{msg.text || tr("aa_loading")}</p>
  const typed = !!form.client_secret || form.client_id !== (st.client_id || '') || form.redirect_uri !== (st.redirect_uri || '')
  const picked = ['etc', 'main'].some((k) => pick[k] !== (st.calendars?.[k] || ''))
  const nameOf = (k) => cals.find((c) => c.id === st.calendars?.[k])?.name
  return (
    <>
      <SettingCard icon="key" title={tr("aa_gc_step1")} dirty={typed && !busy} onSave={saveClient} said={said('client') || said('')}>
        <RackField label={tr("aa_gc_client_id")}>
          <input className="rl-in rl-wide" value={form.client_id} onChange={(e) => setForm({ ...form, client_id: e.target.value })} />
        </RackField>
        <RackField label={tr("aa_gc_client_secret")}>
          <input className="rl-in rl-wide" type="password" autoComplete="new-password" placeholder={st.configured ? tr("aa_gc_secret_saved") : ''}
            value={form.client_secret} onChange={(e) => setForm({ ...form, client_secret: e.target.value })} />
        </RackField>
        <RackField label={tr("aa_gc_redirect")}>
          <input className="rl-in rl-mono rl-wide" value={form.redirect_uri} onChange={(e) => setForm({ ...form, redirect_uri: e.target.value })} />
          <span className="rl-hint">{tr("aa_gc_redirect_hint")}</span>
        </RackField>
      </SettingCard>

      <SettingCard icon="link" title={tr("aa_gc_step2")} said={said('auth')}
        tools={<button type="button" className="rl-btn" disabled={!st.configured || !!busy} onClick={connect}>
          {st.connected ? tr("aa_gc_reconnect") : tr("aa_gc_connect_ro")}</button>}>
        <RackField label={tr("aa_gc_state")}>{st.connected ? tr(st.can_write ? "aa_gc_connected_rw" : "aa_gc_connected_ro") : tr("aa_gc_not_connected")}</RackField>
      </SettingCard>

      {st.connected && cals && (
        <>
          {/* Where the sync writes: chosen, then saved by hand, for the timer would act on a slip at once. */}
          <SettingCard icon="calendar" title={tr("aa_gc_step3")} dirty={picked && !busy} onSave={saveCals} said={said('cals') || said('over')}>
            {Object.entries(SIDE).map(([k, l]) => (
              <RackField key={k} label={l}>
                <Select className="rl-in" aria-label={l} value={pick[k]} onChange={(e) => setPick({ ...pick, [k]: e.target.value })}>
                  <option value="">—</option>
                  {cals.map((c) => <option key={c.id} value={c.id}>{c.name}{c.primary ? tr("aa_gc_default") : ''}</option>)}
                </Select>
                <span className="rl-hint">{k === 'etc' ? tr("aa_gc_for_other") : tr("aa_gc_for_rest")}</span>
              </RackField>
            ))}
            <RackField label={tr("aa_gc_overlay_t")}>
              <div className="rl-rows">
                {cals.filter((c) => c.id !== pick.etc && c.id !== pick.main).map((c) => (
                  <div key={c.id} className="rl-rrow">
                    <RackSwitch label={c.name} disabled={!!busy} value={over.some((x) => x.id === c.id)} onChange={(on) => toggleOver(c, on)} />
                    <i className="gc-dot" style={{ background: c.color }} />{c.name}
                  </div>
                ))}
                <span className="rl-hint">{tr("aa_gc_overlay")}</span>
              </div>
            </RackField>
          </SettingCard>

          <SettingCard icon="check" title={tr("aa_gc_step4")} said={said('preview')} free={rep && <Report rep={rep} />}
            tools={<button type="button" className="rl-btn" disabled={!st.calendars?.etc || !st.calendars?.main || !!busy} onClick={preview}>
              {busy === 'preview' ? tr("aa_loading") : tr("aa_gc_compare")}</button>} />

          {!st.can_write ? (
            <SettingCard icon="refresh" title={tr("aa_gc_step5", nameOf('etc') || tr("aa_gc_side_etc_word"))}
              free={<span className="rl-hint">{tr("aa_gc_need_write")}</span>}
              tools={<button type="button" className="rl-btn" disabled={!!busy} onClick={connect}>{tr("aa_gc_reconnect_write")}</button>} />
          ) : (
            <>
              <SyncSide side="etc" title={tr("aa_gc_step5", nameOf('etc') || tr("aa_gc_side_etc_word"))} />
              <SyncSide side="main" title={tr("aa_gc_step6", nameOf('main') || tr("aa_gc_side_main_word"))} hint={tr("aa_gc_step6_hint")} />
              <Auto st={st} said={said('auto')} busy={!!busy} save={(v) => run('auto', async () => setSt(await put(v)))} />
            </>
          )}
        </>
      )}
    </>
  )
}

function Report({ rep }) {
  const c = rep.counts
  return (
    <div className="gc-rep">
      <p>{tr("aa_gc_counts", c.activities, c.parts, c.events, c.repeating)}</p>
      <Section title={tr("aa_gc_same", rep.linked.length)} rows={rep.linked} pair />
      <Section title={tr("aa_gc_unsure", rep.unsure.length)} rows={rep.unsure} pair />
      <Section title={tr("aa_gc_here_only", rep.here_only.length)} rows={rep.here_only}
        cols={[tr("aa_kind"), tr("aa_name"), tr("aa_gc_date"), tr("aa_gc_calendar")]}
        cell={(r) => [`${r.kind} · ${PART[r.part]}`, r.name, days(r.from, r.to), SIDE[r.side]]} />
      <Section title={tr("aa_gc_google_only", rep.google_only.length)} rows={rep.google_only}
        cols={[tr("aa_gc_calendar"), tr("aa_gc_title_col"), tr("aa_gc_date"), tr("aa_place")]}
        cell={(r) => [SIDE[r.side], r.title, `${days(r.from, r.to)}${r.time ? ` ${r.time}` : ''}`, r.location]} />
      <Section title={tr("aa_gc_repeating", rep.repeating.length)} rows={rep.repeating}
        cols={[tr("aa_gc_calendar"), tr("aa_gc_title_col"), tr("aa_gc_first"), tr("aa_gc_rule")]} cell={(r) => [SIDE[r.side], r.title, r.start, r.rule]} />
    </div>
  )
}

function Section({ title, rows, pair, cols, cell }) {
  const [open, setOpen] = useState(rows.length > 0 && rows.length <= 40)
  return (
    <section>
      <h4><button type="button" className="rl-lnk" onClick={() => setOpen(!open)}><Ico name={open ? 'caret-down' : 'caret-right'} />{' '}{title}</button></h4>
      {open && rows.length > 0 && (
        <table>
          <thead><tr>{(pair ? [tr("aa_gc_here"), tr("aa_gc_date"), tr("aa_gc_google"), tr("aa_gc_date"), tr("aa_gc_diff"), tr("aa_gc_score")] : cols).map((h, i) => <th key={i}>{h}</th>)}</tr></thead>
          <tbody>
            {rows.map((r, i) => (
              <tr key={i}>
                {(pair ? [
                  `${r.name} (${r.kind} · ${PART[r.part]})`, days(r.from, r.to),
                  `${r.event.title} [${SIDE[r.event.side]}]`, `${days(r.event.from, r.event.to)}${r.event.time ? ` ${r.event.time}` : ''}`,
                  r.diffs.join(', '), r.score,
                ] : cell(r)).map((v, j) => <td key={j}>{v}</td>)}
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </section>
  )
}

const EVERY = [[0, tr("aa_gc_off")], [1, tr("aa_gc_1m")], [5, tr("aa_gc_5m")], [15, tr("aa_gc_15m")], [30, tr("aa_gc_30m")], [60, tr("aa_gc_1h")]]
const at = (t) => (t ? new Date(typeof t === 'number' ? t * 1000 : t).toLocaleString('ko-KR', { dateStyle: 'short', timeStyle: 'short' }) : '—')

/** The timer (backend ticker): how often, and how its last round went. It
 *  applies a plan by itself unless the plan deletes or moves many at once;
 *  then it holds and says so, for a person to look at in 5. */
function Auto({ st, save, said, busy }) {
  return (
    <SettingCard icon="repeat" title={tr("aa_gc_step7")} said={said}>
      <RackField label={tr("aa_gc_push_on_edit")}>
        <RackSwitch label={tr("aa_gc_push_on_edit")} disabled={busy} value={!!st.onEdit} onChange={(v) => save({ onEdit: v })} />
        <span className="rl-hint">{tr("aa_gc_push_on_edit_hint")}</span>
      </RackField>
      <RackField label={tr("aa_gc_full_sync")}>
        <Select className="rl-in" disabled={busy} aria-label={tr("aa_gc_full_sync")} value={st.auto || 0} onChange={(e) => save({ auto: Number(e.target.value) })}>
          {EVERY.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
        </Select>
        <span className="rl-hint">{tr("aa_gc_full_sync_hint")}</span>
      </RackField>
      {Object.entries(st.sync || {}).map(([side, s]) => (
        <RackField key={side} label={side === 'etc' ? tr('aa_g_other') : tr('aa_kind_event')}>
          <div className="rl-rows">
            <span>{tr("aa_gc_status", at(s.lastRun), at(s.autoAt), s.pushAt ? tr("aa_gc_last_push", at(s.pushAt)) : '')}</span>
            {s.held && <span className="rl-warn">{tr("aa_gc_waiting", s.held.why, Object.entries(s.held.counts).map(([k, n]) => `${OP[k] || k} ${n}`).join(' · '))}</span>}
            {s.error && <span className="rl-warn">{tr("aa_gc_auto_failed", s.error)}</span>}
          </div>
        </RackField>
      ))}
    </SettingCard>
  )
}

const OP = {
  import: tr("aa_gc_op_import"), create_google: tr("aa_gc_op_create"), update_google: tr("aa_gc_op_update_goog"),
  update_here: tr("aa_gc_op_update_here"), delete_google: tr("aa_gc_op_delete_goog"), delete_here: tr("aa_gc_op_delete_here"),
  unlink: tr("aa_gc_op_unlink"),  relink: tr("aa_gc_op_relink"),
}

/** One calendar's sync: what it would do (the plan), then — asked twice — doing it. */
function SyncSide({ side, title, hint }) {
  const [plan, setPlan] = useState(null)
  const [log, setLog] = useState(null)
  const [sure, setSure] = useState(false)
  const [busy, setBusy] = useState('')
  const [msg, setMsg] = useState('')
  const run = async (what, f) => { setBusy(what); setMsg(''); try { await f() } catch (e) { setMsg(String(e.message || e)) } finally { setBusy('') } }
  const look = () => run('plan', async () => { setLog(null); setSure(false); setPlan(await api('/plan', { method: 'POST', body: JSON.stringify({ side }) })) })
  const go = () => run('apply', async () => {
    const r = await api('/apply', { method: 'POST', body: JSON.stringify({ side }) })
    setLog(r.log); setPlan(null); setSure(false)
  })
  const groups = plan ? Object.keys(OP).filter((k) => plan.counts[k]) : []
  return (
    <SettingCard icon="refresh" title={title}
      tools={<button type="button" className="rl-btn" disabled={!!busy} onClick={look}>{busy === 'plan' ? tr("aa_gc_planning") : tr("aa_gc_show_plan")}</button>}
      free={<div className="gc-sync">
      <span className="rl-hint">{hint} {tr("aa_gc_plan_hint")}</span>
      {plan && (
        <>
          <p>{groups.length ? groups.map((k) => `${OP[k]} ${plan.counts[k]}`).join(' · ') : tr("aa_gc_nothing")}</p>
          {groups.map((k) => (
            <details key={k} open={plan.counts[k] <= 30}>
              <summary>{OP[k]} ({plan.counts[k]})</summary>
              <ul>{plan.ops.filter((o) => o.op === k).map((o, i) => (
                <li key={i}>{o.when} {o.name}{o.rule ? ` ↻ ${o.rule}` : ''}{o.orig ? tr("aa_gc_occurrence", o.orig) : ''}{o.conflict ? tr("aa_gc_both_changed") : ''}</li>
              ))}</ul>
            </details>
          ))}
          {groups.length > 0 && (sure ? (
            <span className="gc-sure">{tr("aa_gc_really_apply", ' ')}<button type="button" className="rl-btn rl-danger" disabled={!!busy} onClick={go}>{busy === 'apply' ? tr("aa_gc_applying") : tr("aa_gc_apply")}</button>{' '}
              <button type="button" className="rl-btn" onClick={() => setSure(false)}>{tr("aa_cancel")}</button>
            </span>
          ) : <button type="button" className="rl-btn" onClick={() => setSure(true)}>{tr("aa_gc_apply_dots")}</button>)}
        </>
      )}
      {log && (
        <details open>
          <summary>{tr("aa_gc_result", log.length)}</summary>
          <ul>{log.map((l, i) => <li key={i} className={l.startsWith('실패') ? 'rl-warn' : ''}>{l}</li>)}</ul>
        </details>
      )}
      {msg && <p className="rl-hint rl-warn">{msg}</p>}
      </div>} />
  )
}
