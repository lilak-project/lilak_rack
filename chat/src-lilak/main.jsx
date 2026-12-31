/** One chat room: its conversation (Talk.jsx) and what kind of room it is. */
import './strings.js'
import { useCallback, useEffect, useRef, useState } from 'react'
import { createRoot } from 'react-dom/client'
import { tr } from 'lilak-ui/i18n.jsx'
import { RackBar, RackField, RackTabs, SettingCard, brandStyle } from 'racklist'
import { keepAlive } from 'racklist/portal.js'
import 'racklist/rack.css'
import './chat.css'
import { openRoom, readRoom, saveRoom } from './api.js'
import Talk from './Talk.jsx'

const same = (room, k) => (k === 'people' ? room.kind === 'people' : room.agent === k)

function Settings({ room, setRoom }) {
  const [want, setWant] = useState('')
  const [err, setErr] = useState('')
  const change = async () => {
    try { setRoom(await saveRoom(want === 'people' ? { kind: 'people' } : { kind: 'agent', agent: want })); setWant(''); setErr('') } catch (e) { setErr(e.message) }
  }
  const pick = (k) => setWant(same(room, k) ? '' : k)
  const warn = want && (want === 'people' ? 'ch_to_people' : room.kind === 'people' && 'ch_to_agent')
  return (
    <div className="ch-set">
      <SettingCard icon="chats" title={tr('ch_kind')}>
        <RackField label={tr('ch_kind')}>
          <span className="rl-switch" role="group" aria-label={tr('ch_kind')}>
            {['people', 'claude', 'codex'].map((k) => (
              <button key={k} type="button" className={`rl-btn${(want ? want === k : same(room, k)) ? ' on' : ''}`} aria-pressed={want ? want === k : same(room, k)}
                disabled={!room.can_change || (k !== 'people' && !room.can_agent)} onClick={() => pick(k)}>{tr(`ch_${k}`)}</button>
            ))}
          </span>
          <span className="rl-hint">{tr('ch_kind_hint')}</span>
          {want && <div className="ch-sure">
            {warn && <p>{tr(warn)}</p>}
            <button type="button" className="rl-btn rl-go" onClick={change}>{tr('ch_change')}</button>
            <button type="button" className="rl-btn" onClick={() => setWant('')}>{tr('ch_cancel')}</button>
          </div>}
          {err && <p className="ch-note ch-err" role="alert">{err}</p>}
        </RackField>
        {room.owner && <RackField label={tr('ch_owner')}>{room.owner}</RackField>}
      </SettingCard>
    </div>
  )
}

function Room() {
  const [room, setRoom] = useState(null)
  const [err, setErr] = useState('')
  const [tab, setTab] = useState('talk')
  const bar = useRef(null)
  const start = useCallback(() => {
    setErr('')
    openRoom().then(readRoom).then(setRoom).catch((e) => setErr(e instanceof TypeError ? tr('ch_failed') : e.message))
  }, [])
  useEffect(() => { keepAlive(); start() }, [start])
  const tabs = [{ id: 'talk', label: tr('ch_talk') }, { id: 'set', label: tr('ch_settings') }]
  return (
    <div className="rl" style={brandStyle()}>
      <section className="rl-mod ch-page">
        <RackBar box={bar} spread={{ all: false }} tabs={<RackTabs tabs={tabs} active={tab} fixed={['talk', 'set']} onPick={setTab} />} />
        {err && <div className="rl-msg" role="alert">{err} <button type="button" className="rl-btn" onClick={start}>{tr('ch_retry')}</button></div>}
        {/* Kept mounted: what is being written survives a look at the settings. */}
        {room && <div className="ch-talk" hidden={tab !== 'talk'}><Talk room={room} /></div>}
        {room && tab === 'set' && <Settings room={room} setRoom={setRoom} />}
      </section>
    </div>
  )
}

document.title = tr('ch_title')
createRoot(document.getElementById('root')).render(<Room />)
