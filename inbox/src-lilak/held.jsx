import { useCallback, useEffect, useState } from 'react'
import { currentLang, tr } from 'lilak-ui/i18n.jsx'
import { PORTAL_BASE } from 'racklist'
import { call } from './inbox.jsx'

/** The Google syncs waiting for a manager (backend/gcalheld.py): not records of this inbox, so a tab of
 *  their own, there only while one waits. Asked on opening, on coming back to the window, and every minute. */
export function useHeld() {
  const [items, setItems] = useState([])
  const read = useCallback(() => (document.visibilityState !== 'visible' ? Promise.resolve()
    : call(`${PORTAL_BASE}/api/gcal-held?lang=${currentLang()}`).catch(() => []).then((l) => {
      const now = Array.isArray(l) ? l : []
      setItems((was) => (JSON.stringify(was) === JSON.stringify(now) ? was : now))
    })), [])
  useEffect(() => {
    read()
    const timer = setInterval(read, 60 * 1000)
    window.addEventListener('focus', read)
    return () => { clearInterval(timer); window.removeEventListener('focus', read) }
  }, [read])
  return [items, read]
}

const does = (d) => [tr('ib_gc_apply'), ...['delete', 'make', 'change'].filter((k) => d[k]).map((k) => `${tr(`ib_gc_${k}`)} ${d[k]}`)].join(' · ')

export function Held({ items, read, say }) {
  const [busy, setBusy] = useState('')
  const [bad, setBad] = useState('')
  const go = async (c) => {
    setBusy(c.id); setBad('')
    try {
      await call(`${PORTAL_BASE}/api/inbox/${encodeURIComponent(c.id)}/decide?lang=${currentLang()}`, { method: 'POST', body: JSON.stringify({ action: 'approve' }) })
      say?.(tr('ib_gc_done'))
    } catch (e) { setBad(String(e.message || e)) }        // another plan by now: the list below is read again
    await read()
    setBusy('')
  }
  return (
    <div style={{ padding: '10px 11px', overflow: 'auto', height: '100%', boxSizing: 'border-box' }}>
      {bad && <p className="rl-warn" role="alert">{bad}</p>}
      {items.map((c) => (
        <section key={c.id} style={{ marginBottom: 22 }}>
          <div style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap' }}>
            <b>{c.title}</b><span className="rl-dim">{c.date}</span>
            <button type="button" className={`rl-btn ${c.does.delete ? 'rl-danger' : 'rl-go'}`} disabled={!!busy} onClick={() => go(c)}>{does(c.does)}</button>
            {busy === c.id && <span className="rl-dim">{tr('ib_gc_going')}</span>}
          </div>
          <dl style={{ display: 'grid', gridTemplateColumns: 'max-content 1fr', gap: '6px 13px', margin: '10px 0' }}>
            {c.sections.map((s) => [
              <dt key={s.k} className="rl-dim">{tr(`ib_s_${s.k}`)}</dt>,
              <dd key={`${s.k}t`} style={{ margin: 0, whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}>{s.text}</dd>,
            ])}
          </dl>
        </section>
      ))}
      <p className="rl-dim">{tr('ib_gc_later')}</p>
    </div>
  )
}
