/** The conversation: the portal's messages of this room, and a box to write in. */
import './strings.js'
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { tr } from 'lilak-ui/i18n.jsx'
import { Avatar, Icon, avatarFor } from 'lilak-ui'
import { IC, IC_ROW } from 'racklist/iconsize.js'
import { onShownAgain } from 'racklist/portal.js'
import { dropMessage, fileBlob, readMessages, sawMessage, sendMessage, uploadFile } from './api.js'

const POLL = 3000
const when = (iso) => (iso ? new Date(/Z|[+-]\d\d:\d\d$/.test(iso) ? iso : `${iso}Z`).toLocaleString() : '')   // the portal stores UTC, unmarked

function Attached({ a }) {
  const [url, setUrl] = useState('')
  const image = /^image\/(png|jpe?g|gif|webp|avif)$/.test(a.type || '')
  useEffect(() => {
    if (!image) return undefined
    let mine = '', gone = false
    fileBlob(a.id).then((b) => { if (!gone) { mine = URL.createObjectURL(b); setUrl(mine) } }).catch(() => {})
    return () => { gone = true; if (mine) URL.revokeObjectURL(mine) }
  }, [a.id, image])
  const save = async () => {
    const u = URL.createObjectURL(await fileBlob(a.id))
    Object.assign(document.createElement('a'), { href: u, download: a.name }).click()
    setTimeout(() => URL.revokeObjectURL(u), 5000)
  }
  return (
    <button type="button" className={image ? 'ch-pic' : 'rl-btn'} title={a.name} onClick={() => save().catch(() => {})}>
      {url ? <img src={url} alt={a.name} /> : <><Icon name="attach" size={IC_ROW} /> {a.name}</>}
    </button>
  )
}

function Message({ m, me, drop }) {
  const [sure, setSure] = useState(false)
  const mine = m.user_id === me?.id && !m.via
  return (
    <div className="ch-msg">
      <Avatar {...avatarFor({ username: m.author_username, shape: m.author_shape, color: m.author_color })} size={22} />
      <div className="ch-in">
        <div className="ch-head">
          <b>{m.author_name}</b>{m.via && <span>{m.via}</span>}<span className="ch-when">{when(m.created_at)}</span>
          {!m.deleted && (mine || me?.admin) && (sure
            ? <span className="ch-act on"><button type="button" className="rl-btn rl-danger" onClick={() => drop(m.id)}>{tr('ch_del_sure')}</button>
              <button type="button" className="rl-btn" onClick={() => setSure(false)}>{tr('ch_cancel')}</button></span>
            : <button type="button" className="rl-btn ch-act" title={tr('ch_del')} aria-label={tr('ch_del')} onClick={() => setSure(true)}><Icon name="trash" size={IC_ROW} /></button>)}
        </div>
        {m.reply_to_author && <div className="ch-quote">{m.reply_to_author}: {m.reply_to_body}</div>}
        <div className={`ch-text${m.deleted ? ' gone' : ''}`}>{m.deleted ? tr('ch_deleted') : m.body}</div>
        {m.run?.result && <div className="ch-text ch-run">{m.run.result}</div>}
        {m.attachments?.length > 0 && <div className="ch-files">{m.attachments.map((a) => <Attached key={a.id} a={a} />)}</div>}
      </div>
    </div>
  )
}

export default function Talk({ room }) {
  const [list, setList] = useState(null)
  const [me, setMe] = useState(null)
  const [more, setMore] = useState(false)
  const [low, setLow] = useState(true)              // the reader is at the newest message
  const [err, setErr] = useState('')
  const [text, setText] = useState('')
  const [files, setFiles] = useState([])
  const [busy, setBusy] = useState(false)
  const box = useRef(null)
  const pick = useRef(null)
  const last = useRef(0)
  const asking = useRef(false)
  const keep = useRef(0)                             // the height before older messages went in above

  const read = useCallback(async () => {
    if (asking.current) return
    asking.current = true
    try {
      const first = !last.current
      const d = await readMessages(first ? {} : { after: last.current })
      setMe(d.me); setErr('')
      const got = d.messages || []
      if (got.length) last.current = got[got.length - 1].id
      if (first) setMore(got.length >= 80)
      const news = new Map((d.updates || []).map((m) => [m.id, m]))
      setList((l) => (l && !got.length && !news.size ? l : [...(l || []).map((m) => news.get(m.id) || m), ...got]))
    } catch (e) { setErr(e instanceof TypeError ? tr('ch_failed') : e.message) } finally { asking.current = false }
  }, [])

  useEffect(() => {
    read()
    const t = setInterval(() => { if (!document.hidden) read() }, POLL)
    const off = onShownAgain(read)
    return () => { clearInterval(t); off() }
  }, [read])

  useLayoutEffect(() => {
    const el = box.current
    if (!el || !list) return
    if (keep.current) { el.scrollTop += el.scrollHeight - keep.current; keep.current = 0 }
    else if (low) el.scrollTop = el.scrollHeight
  }, [list])                                         // eslint-disable-line react-hooks/exhaustive-deps

  // Read only what was seen: at the foot, with the page in sight.
  const newest = list?.length ? list[list.length - 1].id : 0
  useEffect(() => { if (low && newest && !document.hidden) sawMessage(newest).catch(() => {}) }, [low, newest])

  const older = async () => {
    try {
      const got = (await readMessages({ before: list[0].id })).messages || []
      keep.current = got.length ? box.current.scrollHeight : 0
      setMore(got.length >= 80); setList((l) => [...got, ...l])
    } catch (e) { setErr(e.message) }
  }
  const toFoot = () => { const el = box.current; el.scrollTop = el.scrollHeight; setLow(true) }
  const act = async (fn) => { setBusy(true); try { await fn(); setErr('') } catch (e) { setErr(e.message) } finally { setBusy(false) } }
  const send = () => {
    if (busy || (!text.trim() && !files.length)) return
    act(async () => { await sendMessage(text, files); setText(''); setFiles([]); setLow(true); await read() })
  }
  const add = (picked) => act(async () => { for (const f of picked) { const a = await uploadFile(f); setFiles((l) => [...l, a]) } })
  const drop = (id) => act(async () => { await dropMessage(id); setList((l) => l.map((m) => (m.id === id ? { ...m, deleted: true, body: '', attachments: [] } : m))) })

  return (
    <>
      {room.kind === 'agent' && <p className="ch-note">{tr('ch_agent_off', tr(`ch_${room.agent}`))}</p>}
      <div className="ch-list" ref={box} onScroll={(e) => { const el = e.currentTarget; setLow(el.scrollHeight - el.scrollTop - el.clientHeight < 40) }}>
        {more && <button type="button" className="rl-btn" onClick={older}>{tr('ch_older')}</button>}
        {list?.length === 0 && <p className="rl-msg">{tr('ch_empty')}</p>}
        {list?.map((m) => <Message key={m.id} m={m} me={me} drop={drop} />)}
      </div>
      {!low && <button type="button" className="rl-btn ch-foot" onClick={toFoot}><Icon name="caret-down" size={IC_ROW} /> {tr('ch_new')}</button>}
      {err && <p className="ch-note ch-err" role="alert">{err}</p>}
      <form className="ch-write" onSubmit={(e) => { e.preventDefault(); send() }}
        onDragOver={(e) => e.preventDefault()} onDrop={(e) => { e.preventDefault(); if (e.dataTransfer.files.length) add([...e.dataTransfer.files]) }}>
        {files.length > 0 && <div className="ch-files">{files.map((a) => (
          <button key={a.id} type="button" className="rl-btn" title={tr('ch_unattach')} onClick={() => setFiles((l) => l.filter((x) => x.id !== a.id))}>{a.name} <Icon name="x" size={IC_ROW} /></button>
        ))}</div>}
        <textarea value={text} rows={Math.min(8, Math.max(2, text.split('\n').length))} maxLength={8000} placeholder={tr('ch_write')} aria-label={tr('ch_write')}
          onChange={(e) => setText(e.target.value)}
          onPaste={(e) => { if (e.clipboardData.files.length) { e.preventDefault(); add([...e.clipboardData.files]) } }}
          onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); send() } }} />
        <input ref={pick} type="file" multiple hidden onChange={(e) => { const f = [...e.target.files]; e.target.value = ''; add(f) }} />
        <button type="button" className="rl-btn" title={tr('ch_attach')} aria-label={tr('ch_attach')} disabled={busy} onClick={() => pick.current.click()}><Icon name="attach" size={IC} /></button>
        <button type="submit" className="rl-btn rl-go" disabled={busy || (!text.trim() && !files.length)}>{tr('ch_send')}</button>
      </form>
    </>
  )
}
