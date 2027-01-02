/** One chat room: the agent connected to it, who sees it, and the place its conversation goes. The conversation is the
 *  portal's own chat (service_manager PortalChat.jsx), drawn over this page where it says (`lilak:chat-page`). */
import './strings.js'
import { useCallback, useEffect, useRef, useState } from 'react'
import { createRoot } from 'react-dom/client'
import { currentLang, tr } from 'lilak-ui/i18n.jsx'
import GUIDE from './guide.js'
import Icon from 'lilak-ui/icons.jsx'
import Avatar, { MANAGER_COLOR, avatarFor } from 'lilak-ui/components/Avatar.jsx'
import { RackX, brandStyle } from 'racklist'
import { IC, IC_BIG, IC_ROW } from 'racklist/iconsize.js'
import { keepAlive } from 'racklist/portal.js'
import 'racklist/rack.css'
import './chat.css'
import { ROOM, everyone, openRoom, readAccess, readRoom, saveAccess, saveRoom, tidyRoom } from './api.js'

/** The settings' parts, after the portal's own settings page: a panel under its strip, a line of a name and its value. */
const Panel = ({ icon, title, say, children }) => (
  <section className="ch-panel"><header><Icon name={icon} size={IC_BIG} /><h2>{title}</h2>{say && <span>{say}</span>}</header>{children}</section>
)
const Row = ({ icon, label, children }) => (
  <div className="ch-row"><div className="ch-name"><Icon name={icon} size={IC} />{label}</div><div className="ch-val">{children}</div></div>
)
const Picks = ({ label, children }) => <div className="ch-picks" role="group" aria-label={label}>{children}</div>
/** What a setting does, in a sentence or two; the rest of it is a press away. */
const Hint = ({ k }) => {
  const more = tr(`${k}_more`)
  return <div className="ch-hint">{tr(k)}{more !== `${k}_more` && <details key={k}><summary>{tr('ch_more')}</summary>{more}</details>}</div>
}
const Sure = ({ words, go, onGo, onStop, bad }) => (
  <div className={`ch-sure${bad ? ' bad' : ''}`}>
    <p><Icon name="warning" size={IC} />{words}</p>
    <button type="button" className="ch-b on" onClick={onGo}>{go}</button>
    <button type="button" className="ch-b" onClick={onStop}>{tr('ch_cancel')}</button>
  </div>
)

/** An agent connected makes it an agent room; there is no other kind to choose. Who sees it is a setting of its own. */
function Settings({ room, setRoom }) {
  const [sure, setSure] = useState(false)
  const [err, setErr] = useState('')
  const save = async (want) => { try { setRoom(await saveRoom(want)); setSure(false); setErr('') } catch (e) { setErr(e.message) } }
  const mine = room.owner !== null
  const [access, setAccess] = useState(null)                  // the groups and the people (the portal's)
  const [all, setAll] = useState([])
  const [q, setQ] = useState('')
  const [gate, setGate] = useState('')                      // the group whose files and commands are about to be opened
  const [fresh, setFresh] = useState(false)
  const [copied, setCopied] = useState(false)
  const [dir, setDir] = useState('')                        // a folder being added
  const readIt = () => readAccess().then(setAccess).catch((e) => setErr(e.message))
  useEffect(() => { readIt(); everyone().then(setAll).catch(() => {}) }, [room.owner, room.agent])
  const put = async (want) => { try { setAccess(await saveAccess(want)); setQ(''); setErr(''); return true } catch (e) { setErr(e.message) } }
  const inGroups = (access?.groups || []).map((g) => g.id)
  const groups = [...(access?.groups || []), ...(access?.choices || []).filter((g) => !inGroups.includes(g.id))]
  const own = room.agent && !access?.live?.on                // one the portal starts: what it may is set here
  const word = q.trim().toLowerCase()
  const found = word ? all.filter((u) => !access?.people.some((p) => p.username === u.username) && `${u.username} ${u.name}`.toLowerCase().includes(word)).slice(0, 8) : []
  const pick = (key, label, on, act, { icon, off = !room.can_change, small } = {}) => (
    <button key={key} type="button" className={`ch-b${on ? ' on' : ''}`} aria-pressed={on} disabled={off} onClick={act}>
      {icon && <Icon name={icon} size={IC} />}{label}{small && <small>{small}</small>}</button>
  )
  const face = (p) => <Avatar icon={p.shape} color={p.admin ? MANAGER_COLOR : (p.color || avatarFor(p.username).profile_color)} seed={p.username} size={22} />
  return (
    <div className="ch-set">
      {err && <p className="ch-err" role="alert"><Icon name="warning" size={IC} />{err}</p>}
      <Panel icon="robot" title={tr('ch_agent')} say={room.agent && `${tr(`ch_${room.agent}`)} · ${tr('ch_by')} ${room.by}`}>
        <Row icon="plug" label={tr('ch_connect')}>
          <Picks label={tr('ch_connect')}>
            {[['', 'prohibit'], ['claude', 'sparkle'], ['codex', 'terminal']].map(([k, icon]) => pick(k, tr(`ch_${k || 'none'}`), room.agent === k, () => room.agent !== k && save({ agent: k }),
              { icon, off: !room.can_change || (!!k && !room.can_all) }))}
          </Picks>
          {room.agent && access?.tidy?.on && <div className="ch-line"><span className="ch-state ok">{tr('ch_tidy_is_on')}</span></div>}
          <Hint k="ch_agent_hint" />
        </Row>
        {room.agent && access?.live && (access.live.can || access.live.on) && <Row icon="desktop" label={tr('ch_live')}>
          <Picks label={tr('ch_live')}>
            {[false, true].map((k) => pick(String(k), tr(k ? 'ch_live_on' : 'ch_live_off'), access.live.on === k, () => k !== access.live.on && put({ live: k }), { icon: k ? 'terminal' : 'play', off: !access.live.can }))}
          </Picks>
          {access.live.command && <>
            <div className="ch-line"><code>{access.live.command}</code>
              <button type="button" className="ch-b" onClick={() => navigator.clipboard.writeText(access.live.command).then(() => setCopied(true), () => setErr(tr('ch_live_nocopy')))}><Icon name={copied ? 'check' : 'copy'} size={IC} />{tr(copied ? 'ch_live_copied' : 'ch_live_copy')}</button></div>
            <div className="ch-line" role="status"><span className={`ch-state${access.live.ready ? ' ok' : ''}`}>{tr(access.live.ready ? 'ch_live_ready' : 'ch_live_away')}</span>
              <button type="button" className="ch-b" onClick={readIt}><Icon name="refresh" size={IC} />{tr('ch_live_look')}</button></div>
          </>}
          <Hint k={!access.live.on ? 'ch_live_hint' : room.agent === 'codex' ? 'ch_live_codex' : 'ch_live_claude'} />
        </Row>}
        {access?.tidy && <Row icon="notebook" label={tr('ch_tidy')}>
          <Picks label={tr('ch_tidy')}>
            {[false, true].map((k) => pick(String(k), tr(k ? 'ch_tidy_on' : 'ch_tidy_off'), access.tidy.on === k, () => k !== access.tidy.on && put({ tidy: k }), { icon: k ? 'calendar' : 'prohibit', off: !access.tidy.can }))}
          </Picks>
          {(access.tidy.place || access.tidy.none) && <div className="ch-line"><span className={`ch-state${access.tidy.place ? ' ok' : ''}`}>{access.tidy.place ? tr('ch_tidy_to', access.tidy.place) : tr('ch_tidy_nowhere')}</span></div>}
          <Hint k="ch_tidy_hint" />
        </Row>}
        {own && access?.can_change && <Row icon="arrow-counter-clockwise" label={tr('ch_fresh')}>
          <button type="button" className="ch-b" onClick={async () => { if (await put({ fresh: true })) setFresh(true) }}><Icon name={fresh ? 'check' : 'chats'} size={IC} />{tr(fresh ? 'ch_fresh_done' : 'ch_fresh_do')}</button>
          <Hint k="ch_fresh_hint" />
        </Row>}
      </Panel>
      {own && access && <Panel icon="key" title={tr('ch_can')} say={tr('ch_can_say')}>
        <Row icon="users" label={tr('ch_use')}>
          <Picks label={tr('ch_use')}>
            {access.people.map((p) => <button key={p.username} type="button" className={`ch-b ch-who${p.agent ? ' on' : ''}`} aria-pressed={!!p.agent}
              disabled={!access.can_lend || p.agent === 'role'} onClick={() => put({ agents: { [p.username]: !p.agent } })}>{face(p)}{p.name}{p.agent === 'role' && <small>{tr('ch_use_role')}</small>}</button>)}
          </Picks>
          <Hint k="ch_use_hint" />
        </Row>
        <Row icon="terminal" label={tr('ch_cmds')}>
          {access.commands.map((g) => <div key={g.id}>
            <div className="ch-line">
              <Picks label={`${tr('ch_cmds')} ${g.name}`}>
                {[false, true].map((k) => pick(String(k), tr(k ? 'ch_cmds_on' : 'ch_cmds_off'), (gate === g.id ? !g.on : g.on) === k,
                  () => (k === g.on ? setGate('') : k ? setGate(g.id) : put({ commands: { [g.id]: false } })), { icon: k ? 'lock-simple-open' : 'lock-simple', off: !g.can }))}
              </Picks>{g.name}</div>
            {gate === g.id && <Sure bad words={tr('ch_cmds_sure')} go={tr('ch_cmds_on')} onGo={() => { setGate(''); put({ commands: { [g.id]: true } }) }} onStop={() => setGate('')} />}
          </div>)}
          <Hint k="ch_cmds_hint" />
        </Row>
        {(access.can_folders || access.folders.length > 0) && <Row icon="folder" label={tr('ch_dirs')}>
          {access.folders.map((f) => <div key={f} className="ch-line"><code>{f}</code>
            {access.can_folders && <RackX title={tr('ch_dir_drop', f)} onClick={() => put({ folders: access.folders.filter((x) => x !== f) })} />}</div>)}
          {access.can_folders && <form className="ch-line" onSubmit={async (e) => { e.preventDefault(); if (dir.trim() && await put({ folders: [...access.folders, dir.trim()] })) setDir('') }}>
            <input className="ch-in" value={dir} onChange={(e) => setDir(e.target.value)} placeholder={tr('ch_dir_ph')} aria-label={tr('ch_dir_ph')} spellCheck={false} />
            <button type="submit" className="ch-b" disabled={!dir.trim()}><Icon name="folder-plus" size={IC} />{tr('ch_dir_add')}</button>
          </form>}
          <Hint k="ch_dirs_hint" />
        </Row>}
      </Panel>}
      <Panel icon="users" title={tr('ch_folk')} say={access && tr('ch_count', access.people.length)}>
        <Row icon="eye" label={tr('ch_who')}>
          <Picks label={tr('ch_who')}>
            {[false, true].map((k) => pick(String(k), tr(k ? 'ch_private' : 'ch_open'), (sure ? !mine : mine) === k, () => setSure(k !== mine), { icon: k ? 'lock-simple' : 'users', off: !room.can_change || (k && !room.can_all) }))}
          </Picks>
          {sure && <Sure words={tr(mine ? 'ch_to_open' : 'ch_to_private')} go={tr('ch_change')} onGo={() => save({ private: !mine })} onStop={() => setSure(false)} />}
        </Row>
        <Row icon="users" label={tr('ch_people')}>
          {access && <div className="ch-picks">
            {access.people.map((p) => <span key={p.username} className="ch-person">{face(p)}{p.name}
              {p.username === room.owner ? <small>{tr('ch_owner')}</small> : p.asked && access.can_change
                && <RackX title={tr('ch_drop', p.name)} onClick={() => put({ drop: p.username })} />}
            </span>)}
          </div>}
          {access?.can_change && <div className="ch-picks">
            <input className="ch-in" value={q} onChange={(e) => setQ(e.target.value)} placeholder={tr('ch_ask')} aria-label={tr('ch_ask')} />
            {found.map((u) => <button key={u.username} type="button" className="ch-b ch-who" onClick={() => put({ ask: u.username })}><Icon name="plus" size={IC_ROW} />{face(u)}{u.name}</button>)}
            {word && !found.length && <small>{tr('ch_nobody')}</small>}
          </div>}
          {access?.linked && <div className="ch-line"><span className="ch-state ok">{tr('ch_linked')}</span></div>}
          <Hint k="ch_people_hint" />
        </Row>
        <Row icon="squares-four" label={tr('ch_groups')}>
          {access && <Picks label={tr('ch_groups')}>
            {groups.map((g) => {
              const on = inGroups.includes(g.id)
              return pick(g.id, g.name, on, () => put({ groups: on ? inGroups.filter((x) => x !== g.id) : [...inGroups, g.id] }), { icon: on ? 'check' : 'plus', off: !access.can_change })
            })}
            {!groups.length && tr('ch_none')}
          </Picks>}
          <Hint k="ch_groups_hint" />
        </Row>
      </Panel>
    </div>
  )
}

/** How the chat is used: the settings' panels, what is pressed or written on the left. */
const Guide = () => (
  <div className="ch-set">
    {(GUIDE[currentLang()] || GUIDE.en).map(([icon, title, say, rows]) => <Panel key={title} icon={icon} title={title} say={say}>
      {rows.map(([what, does]) => <div key={what} className="ch-row"><div className="ch-keys">{/^[/;@⌘#[]|^(Esc|Enter)$/.test(what) ? what.split(/ {2}| \/ /).map((k) => <kbd key={k}>{k}</kbd>) : what}</div>
        <div className="ch-does">{does}</div></div>)}
    </Panel>)}
  </div>
)

/** The empty place under the tiles; the portal is told where it starts, what goes there (`view`: the talk, or its pictures
 *  and files), and when it is gone. */
function Talk({ view }) {
  const box = useRef(null)
  const alone = window.parent === window
  const now = useRef(view)
  const say = (o) => window.parent.postMessage({ type: 'lilak:chat-page', ...o }, window.location.origin)
  const tell = () => say({ room: ROOM, top: box.current.getBoundingClientRect().top, view: now.current })
  useEffect(() => { now.current = view; if (!alone) tell() }, [view])
  useEffect(() => {
    if (alone) return undefined
    const seen = new ResizeObserver(tell)
    seen.observe(box.current)
    return () => { seen.disconnect(); say({ room: '' }) }
  }, [alone])
  return (
    <>
      <div className="ch-talk" ref={box}>
        {alone && <p className="rl-msg"><a href={`/?s=chat&p=${encodeURIComponent(ROOM.split('/')[1])}`}>{tr('ch_in_portal')}</a></p>}
      </div>
    </>
  )
}

function Room() {
  const [room, setRoom] = useState(null)
  const [err, setErr] = useState('')
  const [tab, setTab] = useState('talk')
  const start = useCallback(() => {
    setErr('')
    openRoom().then(readRoom).then(setRoom).catch((e) => setErr(e instanceof TypeError ? tr('ch_failed') : e.message))
  }, [])
  useEffect(() => { keepAlive(); start() }, [start])
  useEffect(() => {
    const on = (e) => { if (e.origin === window.location.origin && e.source === window.parent) {
      if (e.data?.type === 'lilak:chat-talk') setTab('talk')
      if (e.data?.type === 'lilak:chat-size' && 'sml'.includes(e.data.size)) setSize(e.data.size)
    } }
    window.addEventListener('message', on)
    return () => window.removeEventListener('message', on)
  }, [])
  const [size, setSize] = useState('m')                     // the chat's: the tiles are as high as the box written in
  const [tidying, setTidying] = useState(false)
  const tidy = async () => {
    setTidying(true); setErr(''); setTab('talk')              // the talk says how it goes
    try { await tidyRoom() } catch (e) { setNote(e.message) }
    setTidying(false)
  }
  const [note, setNote] = useState('')
  useEffect(() => { if (!note) return undefined; const t = setTimeout(() => setNote(''), 6000); return () => clearTimeout(t) }, [note])
  const tabs = [['talk', 'chats', 'ch_talk'], ['files', 'images', 'ch_files'], ['set', 'sliders', 'ch_settings'], ['guide', 'question', 'ch_guide']]
  return (
    <div className="rl" style={brandStyle()}>
      <section className="rl-mod ch-page">
        <nav className={`ch-tabs ch-size-${size}`}>
          {tabs.map(([id, icon, label]) => <button key={id} type="button" className={tab === id ? 'on' : ''} aria-current={tab === id ? 'page' : undefined} onClick={() => setTab(id)}>
            <Icon name={icon} size={IC_BIG} />{tr(label)}</button>)}
          {room?.agent && <button type="button" className="ch-tidy" title={tr('ch_tidy_now_hint')} disabled={tidying} onClick={tidy}><Icon name="notebook" size={IC_BIG} />{tr('ch_tidy_now')}</button>}
          {note && <span className="ch-note" role="status">{note}</span>}
        </nav>
        {err && <div className="rl-msg" role="alert">{err} <button type="button" className="rl-btn" onClick={start}>{tr('ch_retry')}</button></div>}
        {room && (tab === 'talk' || tab === 'files') && <Talk view={tab} />}
        {tab === 'guide' && <Guide />}
        {room && tab === 'set' && <Settings room={room} setRoom={setRoom} />}
      </section>
    </div>
  )
}

document.title = tr('ch_title')
createRoot(document.getElementById('root')).render(<Room />)
