import '../strings.js'
import { useEffect, useState } from 'react'
import Select from 'lilak-ui/components/Select.jsx'
import { api, fileSrc, noteQ } from '../api.js'
import { LANGS, askReady, keepFile, setKeepFile, setLang, start, stop, useRecording } from '../recorder.js'
import { press, IconButton, RackField, BoxActs, BoxNote, BoxSec } from 'racklist'
import { tr } from 'lilak-ui/i18n.jsx'
import { Ico } from 'racklist/iconbutton.jsx'

/** 녹음 — the buttons for the service's one recorder (recorder.js): on the
 *  원문 bar and in this tab, which also keeps the note's recordings. */
const REC_EMBED = /!\[\[(rec-[^\]|]+)\]\]/g
const two = (n) => String(n).padStart(2, '0')
const clock = (s) => (s >= 3600 ? `${Math.floor(s / 3600)}:${two(Math.floor(s / 60) % 60)}` : `${Math.floor(s / 60)}`) + `:${two(s % 60)}`
const escape = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

/** Which language to listen for. Set before a recording: a piece already sent
 *  was heard in the old one. */
export function LangPick() {
  const r = useRecording()
  return (
    <Select className="rl-in nt-rec-lang" value={r.lang} disabled={r.state !== 'idle'}
      aria-label={tr('nt_rec_lang')} onChange={(e) => setLang(e.target.value)}>
      {LANGS.map((k) => <option key={k} value={k}>{tr(`nt_rec_lang_${k}`)}</option>)}
    </Select>
  )
}

/** Start here, or stop this note's recording. Another note's recording is not
 *  this note's business: nothing is shown for it here. */
export function RecButton({ note, title }) {
  const r = useRecording()
  useEffect(askReady, [])
  if (r.state !== 'idle' && r.note !== note) return null
  if (r.state === 'rec') {
    return (
      <button type="button" className="rl-btn nt-rec-on" title={tr('nt_rec_stop')}
        {...press(() => stop())}><Ico name="stop" weight="fill" /> {clock(r.sec)}</button>
    )
  }
  return (
    <IconButton icon="microphone" title={r.state === 'busy' ? tr('nt_rec_busy') : r.ready === false ? tr('nt_rec_none') : tr('nt_rec_start')} disabled={!r.ready || r.state === 'busy'} {...press(() => start(note, title))} />
  )
}

function Body({ note, setNote, say }) {
  const r = useRecording()
  const [keep, setKeep] = useState(keepFile)
  const [sure, setSure] = useState('')                 // the recording a delete is asking about

  async function drop(name) {
    setSure('')
    const res = await api(`/record/${encodeURIComponent(name)}${noteQ(note.id)}`, { method: 'DELETE' }).catch(() => null)
    if (!res?.ok) { say(tr('nt_rec_del_failed')); return }
    // The line it stood on goes with it; the words written from it stay.
    const at = new RegExp(`^[ \\t]*!\\[\\[${escape(name)}\\]\\][ \\t]*\\n?|!\\[\\[${escape(name)}\\]\\]`, 'm')
    setNote((s) => ({ ...s, body: s.body.replace(at, '') }))
    say(tr('nt_rec_deleted', name))
  }

  const mine = [...new Set([...String(note.body).matchAll(REC_EMBED)].map((m) => m[1]))]
  return (<>
    <BoxActs>
      <RecButton note={note.id} title={note.title} />
      <span className="rl-hint" title={tr('nt_rec_how')}>{tr(r.state === 'busy' ? 'nt_rec_busy' : 'nt_rec_say')}</span>
    </BoxActs>
    {r.ready === false ? <BoxNote>{tr('nt_rec_none')}</BoxNote> : null}
    {r.setup ? (
      // What this host lacks, and how to give it: whisper does not come with the note.
      <BoxNote>
        <span>{tr('nt_rec_missing', r.setup.missing.map((m) => (m === 'model' ? tr('nt_rec_model', r.setup.model) : m)).join(', '))}</span>
        <span>{tr('nt_rec_setup')}</span>
        <code className="rl-mono nt-rec-cmd">sh {r.setup.setup}</code>
      </BoxNote>
    ) : null}
    <BoxSec id="note-rec-set" label={tr('nt_sec_settings')}>
      <div className="rl-rec">
        <RackField label={tr('nt_rec_lang')}><LangPick /></RackField>
        <RackField label={tr('nt_tab_files')}>
          <label className="nt-check">
            <input type="checkbox" checked={keep} disabled={r.state !== 'idle'}
              onChange={(e) => { setKeep(e.target.checked); setKeepFile(e.target.checked) }} />{tr('nt_rec_keep')}</label>
        </RackField>
      </div>
    </BoxSec>
    <BoxSec id="note-recs" label={tr('nt_rec_list')} n={mine.length}>
      {!mine.length ? <p className="rl-tempty">{tr('rk_none')}</p> : (
        <ul className="rl-tlist">
          {mine.map((name) => (
            <li key={name} className="nt-rec-item">
              <span className="rl-tgo rl-mono" title={name}>{name}</span>
              {sure === name
                ? <button type="button" className="rl-btn rl-danger" {...press(() => drop(name))}>{tr('nt_rec_del_sure')}</button>
                : <IconButton icon="trash" className="rl-danger" title={tr('nt_rec_del')} {...press(() => setSure(name))} />}
              <audio controls preload="none" src={fileSrc(name, note.id)} />
            </li>
          ))}
        </ul>
      )}
    </BoxSec>
  </>)
}

export default {
  id: 'record',
  label: 'nt_tab_record',
  modes: ['md'],
  badge: ({ note, recording }) => (recording?.state === 'rec' && recording.note === note.id ? 'dot' : null),
  Body,
}
