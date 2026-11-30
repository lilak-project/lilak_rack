/**
 * The sessions as a board — one card per Claude session, after jobboard's flow board.
 *
 *   arrangements  decide (default): what waits for a decision first, longest waiting on top;
 *                 check: what waits to be looked at first; links: who started whom (a tree,
 *                 left to right); state: a column per state.
 *   click         (right click, long press on touch, or Enter too) open the card, and light up the
 *                 sessions it started, was started by and messaged. Open: the question and its
 *                 choices, what it needs, what to check, an answer to send, open in the app.
 *   Esc           close.
 *
 * An answer written here waits in the outbox until the coordinating session carries it;
 * it is never an approval — an Allow is given in the app.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { tr } from 'lilak-ui/i18n.jsx'
import { PORTAL_BASE, authHeaders, load, save } from 'racklist/portal.js'
import './board.css'
import { needOf, columns, tree, latest } from './board.js'

const API = `${PORTAL_BASE}/api`
const DAY = 24 * 3600 * 1000
const ARR = ['decide', 'check', 'links', 'state']

const ms = (t) => Date.parse(t || '') || 0
export function ago(t) {
  const m = Math.max(0, Math.round((Date.now() - ms(t)) / 60000))
  return m < 1 ? tr('ag_now') : m < 60 ? tr('ag_min', m) : m < 1440 ? tr('ag_hour', Math.round(m / 60)) : tr('ag_day', Math.round(m / 1440))
}

/** The sessions a card is tied to: its parent, its children, whom it messaged, who messaged it. */
function ties(rows, me) {
  if (!me) return new Set()
  const out = new Set()
  for (const r of rows) {
    if (r === me) continue
    if ((me.parent && r.app === me.parent) || (r.parent && r.parent === me.app)
      || (me.talks && r.app in me.talks) || (r.talks && me.app in r.talks)) out.add(r.id)
  }
  return out
}

function Card({ r, picked, tied, onPick, onOpen, style }) {
  const need = needOf(r)
  const lp = useRef(null)
  const text = r.asks || r.needs || r.review || r.detail || r.last || ''
  const talk = Object.values(r.talks || {}).reduce((a, b) => a + b, 0)
  return (
    <div className={`ab-card n-${need}${r.seen ? ' seen' : ''}${picked ? ' picked' : ''}${tied ? ' tied' : ''}`} style={style}
      tabIndex={0} role="button" aria-label={r.title || r.id}
      onClick={() => { onPick(r.id); onOpen(r.id) }}
      onKeyDown={(e) => { if (e.key === 'Enter') onOpen(r.id) }}
      onContextMenu={(e) => { if (e.shiftKey) return; e.preventDefault(); onOpen(r.id) }}
      onPointerDown={(e) => { if (e.pointerType !== 'mouse') lp.current = setTimeout(() => onOpen(r.id), 500) }}
      onPointerUp={() => clearTimeout(lp.current)} onPointerLeave={() => clearTimeout(lp.current)}>
      <div className="ab-plate">
        <span className={`ab-lamp s-${r.state || 'idle'}`} aria-hidden="true" />
        <span className="ab-name">{r.title || r.id.slice(0, 8)}</span>
        {talk > 0 && <span className="ab-dim" title={tr('ag_b_talks', talk)}>✉{talk}</span>}
        <span className="ab-state">{tr(`ag_b_need_${need}`)}</span>
      </div>
      <div className={`ab-line${text ? '' : ' none'}`} title={text}>{text || '—'}</div>
      <div className="ab-line ab-meta">
        <span>{(r.cwd || '').split('/').filter(Boolean).pop() || ''}{r.branch ? ` · ${r.branch}` : ''}</span>
        <span>{need === 'decide' || need === 'check' ? tr('ag_b_waited', ago(r.since || r.at)) : ago(r.at)}</span>
      </div>
    </div>
  )
}

function Detail({ r, onClose, onSave }) {
  const [draft, setDraft] = useState(r.reply || '')
  const [busy, setBusy] = useState(false)
  useEffect(() => { setDraft(r.reply || '') }, [r.id])                 // eslint-disable-line react-hooks/exhaustive-deps
  const opts = (r.options || '').split(' / ').map((s) => s.trim()).filter(Boolean)
  const sent = r.reply && r.replySent === r.reply
  const put = async (fields) => { setBusy(true); try { await onSave(r.id, fields) } finally { setBusy(false) } }
  const sec = (k, v) => v ? <section><h4>{tr(k)}</h4><p>{v}</p></section> : null
  return (
    <aside className="ab-detail" role="dialog" aria-label={r.title || r.id}>
      <div className="ab-detail-head">
        <span className={`ab-lamp s-${r.state || 'idle'}`} aria-hidden="true" />
        <b>{r.title || r.id}</b>
        <span className="ab-dim">{tr(`ag_st_${r.state || 'idle'}`)} · {ago(r.at)}</span>
        <button type="button" className="rl-btn" onClick={onClose} aria-label={tr('ag_b_close')}>✕</button>
      </div>
      {r.asks && (
        <section><h4>{tr('ag_b_question')}</h4><p>{r.asks}</p>
          {opts.length > 0 && <div className="ab-opts">{opts.map((o) => <button key={o} type="button" className="rl-btn" onClick={() => setDraft(o)}>{o}</button>)}</div>}
        </section>
      )}
      {sec('ag_b_needs', r.needs)}
      {sec('ag_b_review', r.review)}
      {sec('ag_b_detail', r.detail)}
      {sec('ag_f_last', r.last)}
      <section className="ab-where">
        {r.cwd && <span>{tr('ag_f_cwd')} <code>{r.cwd}</code></span>}
        {r.branch && <span>{tr('ag_f_branch')} <code>{r.branch}</code></span>}
      </section>
      <section>
        <h4>{tr('ag_f_reply')}</h4>
        <textarea rows={4} value={draft} onChange={(e) => setDraft(e.target.value)} placeholder={tr('ag_b_reply_ph')}
          onKeyDown={(e) => { if (e.key === 'Enter' && (e.metaKey || e.ctrlKey) && !busy && draft !== (r.reply || '')) { e.preventDefault(); put({ reply: draft }) } }} />
        <p className="ab-hint">{tr('ag_f_reply_hint')}</p>
        <div className="ab-opts">
          <button type="button" className="rl-btn" disabled={busy || draft === (r.reply || '')} onClick={() => put({ reply: draft })}>{tr('ag_b_queue')} <span className="ab-dim">⌘↵</span></button>
          {r.reply && <span className="ab-dim">{sent ? `${tr('ag_f_sent')} · ${ago(r.sentAt)}` : tr('ag_b_queued')}</span>}
        </div>
      </section>
      <div className="ab-opts ab-foot">
        <button type="button" className="rl-btn rl-swap" disabled={busy} onClick={() => put({ seen: !r.seen })}>{tr(r.seen ? 'ag_b_unseen' : 'ag_b_seen')}</button>
        {r.link
          ? <a className="rl-btn" href={r.link}>{tr('ag_b_open_app')}</a>
          : <span className="ab-dim">{tr('ag_b_no_link')}</span>}
      </div>
    </aside>
  )
}

const W = 236, H = 70, GX = 36, GY = 10

export default function Board() {
  const [data, setRows] = useState(null)               // null: not loaded yet
  const rows = data || []
  const [err, setErr] = useState('')
  const [arr, setArr] = useState(() => (ARR.includes(load('ag-board-arr')) ? load('ag-board-arr') : 'decide'))
  const [picked, setPicked] = useState(null)
  const [open, setOpen] = useState(null)

  const reload = useCallback(async () => {
    try {
      const r = await fetch(`${API}/data`, { headers: authHeaders() })
      if (!r.ok) { setErr(r.status === 403 ? tr('ag_b_managers') : `${r.status}`); return }
      setRows((await r.json()).sessions || []); setErr('')
    } catch { setErr(tr('ag_b_offline')) }
  }, [])
  useEffect(() => { reload(); const t = setInterval(reload, 15000); return () => clearInterval(t) }, [reload])
  useEffect(() => { save('ag-board-arr', arr) }, [arr])
  useEffect(() => {
    const k = (e) => { if (e.key === 'Escape') { if (open) setOpen(null); else setPicked(null) } }
    window.addEventListener('keydown', k); return () => window.removeEventListener('keydown', k)
  }, [open])

  const onSave = async (id, fields) => {
    const r = await fetch(`${API}/records/update`, { method: 'POST', headers: { ...authHeaders(), 'Content-Type': 'application/json' },
      body: JSON.stringify({ key: 'sessions', id, fields }) })
    if (!r.ok) setErr(`${r.status}`)
    await reload()
  }

  const me = rows.find((r) => r.id === picked)
  const tied = useMemo(() => ties(rows, me), [rows, me])
  const counts = useMemo(() => rows.reduce((c, r) => { const n = needOf(r); c[n] = (c[n] || 0) + (r.seen ? 0 : 1); return c }, {}), [rows])
  // Nothing opened: the latest alert (what most recently came to need a decision or a look).
  const opened = rows.find((r) => r.id === open) || latest(rows)
  const card = (r, style) => <Card key={r.id} r={r} style={style} picked={r.id === picked} tied={tied.has(r.id)} onPick={setPicked} onOpen={setOpen} />

  let body
  if (arr === 'links') {
    const { pos, lines } = tree(rows)
    const at = (id) => pos.get(id)
    const cols = Math.max(0, ...[...pos.values()].map((p) => p.col)) + 1
    const size = { width: cols * (W + GX), height: pos.size * (H + GY) }
    body = (
      <div className="ab-tree" style={size}>
        <svg className="ab-links" width={size.width} height={size.height} aria-hidden="true">
          {lines.map(([a, b]) => {
            const p = at(a), q = at(b), x1 = p.col * (W + GX) + W, y1 = p.row * (H + GY) + H / 2
            const x2 = q.col * (W + GX), y2 = q.row * (H + GY) + H / 2, xm = x1 + GX / 2
            const on = a === picked || b === picked
            return <path key={`${a}-${b}`} className={on ? 'on' : ''} d={`M${x1},${y1} H${xm} V${y2} H${x2}`} />
          })}
        </svg>
        {rows.filter((r) => pos.has(r.id)).map((r) => card(r, { position: 'absolute', left: at(r.id).col * (W + GX), top: at(r.id).row * (H + GY), width: W, height: H }))}
      </div>
    )
  } else {
    const cols = columns(rows, arr)
    const grid = { gridTemplateColumns: `repeat(${cols.length}, minmax(220px, 1fr))` }
    body = (
      <div className="ab-colwrap">
        <div className="ab-head" style={grid}>
          {cols.map(([k, list]) => (
            <div key={k} className={`ab-h c-${k}`}>{tr(k.startsWith('st_') ? `ag_${k}` : `ag_b_col_${k}`)} <span className="ab-dim">{list.length}</span></div>
          ))}
        </div>
        <div className="ab-cols" style={grid}>
          {cols.map(([k, list]) => (
            <div key={k} className={`ab-col c-${k}`}>
              {list.length ? list.map((r) => card(r)) : <div className="ab-empty">{tr('ag_b_none')}</div>}
            </div>
          ))}
        </div>
      </div>
    )
  }

  return (
    <div className="ab-root">
      <div className="ab-bar">
        <b className="ab-title">{tr('ag_title')}</b>
        <span className="ab-dim">{tr('ag_b_counts', counts.decide || 0, counts.check || 0, counts.working || 0)}</span>
        <div className="ab-arr" role="group" aria-label={tr('ag_b_arrange')}>
          {ARR.map((a) => <button key={a} type="button" className="rl-btn" aria-pressed={arr === a} onClick={() => setArr(a)}>{tr(`ag_b_arr_${a}`)}</button>)}
        </div>
        <span className="ab-dim ab-help">{tr('ag_b_help')}</span>
      </div>
      {err && <div className="ab-err">{err}</div>}
      <div className={`ab-main${open ? ' with-detail' : ''}`}>
        <div className="ab-board" onClick={(e) => { if (e.target === e.currentTarget) setPicked(null) }}>{data && body}</div>
        {opened && <Detail r={opened} onClose={() => setOpen(null)} onSave={onSave} />}
      </div>
    </div>
  )
}
