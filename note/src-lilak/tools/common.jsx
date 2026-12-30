import Select from 'lilak-ui/components/Select.jsx'
import '../strings.js'
import { useState } from 'react'
import { RackField, PathLine, McpRoute, RackStar, IconButton, BoxActs, BoxGap, BoxNote, BoxSec } from 'racklist'
import { press } from 'racklist'
import { tr } from 'lilak-ui/i18n.jsx'

/** 공용 — what every note has, whatever it is written in.
 *
 *  What is done to the note as a whole is the row of buttons at the top; under it, folding:
 *  its day and tags, the lines bookmarked, where it is (for an agent), and a new note. */
// Fields the app writes and shows in its own way (the mode, the lock, the
// title slide, Review's comments), not as a line of their own here.
const OWN = new Set(['format', 'reference', 'ratio', 'cover', 'gdoc_sum', 'numbered', 'mode', 'readonly', 'locked_by', 'locked_at', 'locked_via',
  'reviews', 'subtitle', 'presenter', 'when', 'review_round', 'review_rounds', 'favorite', 'gdoc', 'gdoc_at'])

/** The note's files folder, in the file manager (Finder) of the computer the portal runs on — so only there. */
export const OpenFolder = ({ note, where, ask, say }) => (where?.local ? (
  <IconButton icon="folder" title={tr("nt_folder_open")}
    {...press(() => ask(`/reveal?note=${encodeURIComponent(note.id)}`, { method: 'POST' })
      .then(() => say(tr("nt_folder_opened")))
      .catch(() => say(tr("nt_folder_no"))))} />
) : null)

/** Tags as one line of `#a #b`, written to the body on Enter or on leaving. */
function TagsIn({ tags, setTags, locked }) {
  const shown = tags.map((t) => `#${t}`).join(' ')
  const [v, setV] = useState(null)
  const done = () => {
    if (v == null) return
    const next = [...new Set(v.split(/[\s,]+/).map((w) => w.replace(/^#+/, '')).filter(Boolean))]
    setV(null)
    if (next.join(' ') !== tags.join(' ')) setTags(next)
  }
  return (
    <input className="rl-in nt-tags-in" value={v ?? shown} placeholder={tr("rk_none")} disabled={locked} spellCheck={false}
      onChange={(e) => setV(e.target.value)} onBlur={done}
      onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); done() } if (e.key === 'Escape') setV(null) }} />
  )
}

/** A Google 문서 this note mirrors: its address, 업데이트, and the PDF Google
 *  draws of it. Shared "anyone with the link" — a private one cannot be read. */
function Gdoc({ note, gdoc }) {
  const [url, setUrl] = useState('')
  const [busy, setBusy] = useState(false)
  // A note with words of its own: asked here, in the page (confirm() does not reach through the portal)
  const [sure, setSure] = useState(false)
  const run = async (replace = false) => {
    setBusy(true); setSure(false)
    if (await gdoc.pull(gdoc.url ? null : url.trim(), replace) === 'ask') setSure(true)
    setBusy(false)
  }
  const google = /^https:\/\/docs\.google\.com\//.test(gdoc.url)
  return (
    <RackField label={tr("nt_gdoc")}>
      <div className="nt-gdoc">
      <div className="rl-mcp-line">
        {gdoc.url ? <input className="rl-agentline" readOnly value={gdoc.url} title={gdoc.url} onFocus={(e) => e.target.select()} />
          : <input className="rl-in" value={url} placeholder="https://docs.google.com/document|presentation/d/…" spellCheck={false}
            onChange={(e) => setUrl(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter' && url.trim()) run() }} />}
        <button type="button" className="rl-btn" disabled={busy || (!gdoc.url && !url.trim())} title={tr("nt_gdoc_pull_hint")}
          {...press(() => run())}>{busy ? tr("nt_gdoc_busy") : tr(gdoc.url ? "nt_gdoc_update" : "nt_gdoc_get")}</button>
        {google ? <>
          <a className="rl-btn" href={gdoc.url.replace(/\/edit$/, '/export?format=pdf')} target="_blank" rel="noreferrer" title={tr("nt_gdoc_pdf_hint")}>PDF</a>
          <IconButton icon="arrow-square-out" title={tr("nt_gdoc_open_hint")} {...press(() => window.open(gdoc.url, '_blank', 'noopener'))} />
        </> : null}
      </div>
      {sure ? (
        <div className="rl-mcp-line">
          <span className="rl-hint">{tr("nt_gdoc_replace_sure")}</span>
          <button type="button" className="rl-btn" {...press(() => run(true))}>{tr("nt_gdoc_replace_yes")}</button>
          <button type="button" className="rl-btn" {...press(() => setSure(false))}>{tr("nt_gdoc_replace_no")}</button>
        </div>
      ) : null}
      {gdoc.at ? <span className="rl-hint">{tr("nt_gdoc_at", String(gdoc.at).slice(0, 16).replace('T', ' '))}</span> : null}
      </div>
    </RackField>
  )
}

function Body({ note, setNote, go, keep, where, read, slide, print, say, ask, tags, setTags, words, make, lock, back, star, gdoc }) {
  const { pins, marks } = keep
  const lines = String(note.body || '').split('\n')
  const more = Object.entries(note.fields || {}).filter(([k]) => !OWN.has(k))
  return (<>
    <BoxActs note={tr("nt_n_words", words)}>
      <RackStar on={star.on} onToggle={() => { if (!lock.on) star.set(!star.on) }} />
      {/* 읽기 전용: nothing it says can be changed, by anyone, until unlocked —
          and only the one who locked it, or a manager, may unlock it. */}
      <IconButton icon="lock-simple" className={lock.on ? 'on' : ''} aria-pressed={!!lock.on} disabled={lock.on && !lock.can}
        title={lock.on ? tr(lock.can ? "nt_unlock_hint" : "nt_unlock_no") : tr("nt_lock_hint")}
        {...press(() => { if (!lock.on) lock.set(true); else if (lock.can) lock.set(false) })} />
      <IconButton icon="arrow-counter-clockwise" title={`${tr("nt_revert")} — ${tr("rk_revert_hint")}`} disabled={!back.can} {...press(back.run)} />
      {/* How the note is LOOKED at — and markdown is the only kind with two ways. Reading takes
          the editor's place rather than standing beside it: the same words
          twice is not a comparison. */}
      {note.tex ? null : (<>
        <BoxGap />
        {slide ? (
          <IconButton icon="presentation" title={tr("nt_show_hint")} {...press(slide.show)} />
        ) : (
          <IconButton icon="eye" className={read.on ? 'on' : ''} title={tr("nt_preview_hint")} aria-pressed={read.on} {...press(() => read.set(!read.on))} />
        )}
        <IconButton icon="printer" title={tr("nt_print_hint")} {...press(print)} />
      </>)}
    </BoxActs>
    {lock.on ? (
      <BoxNote>{tr("nt_locked")} · {tr("nt_locked_by", lock.via ? `${lock.by || '?'} · ${lock.via}` : (lock.by || '?'), String(lock.at).slice(0, 10))}</BoxNote>
    ) : null}

    <BoxSec id="note-props" label={tr("nt_sec_props")}>
      <div className="rl-rec">
        <RackField label={tr("nt_date")}>
          <input type="date" className="rl-in nt-date" value={note.date || ''} disabled={lock.on}
            onChange={(e) => setNote((s) => ({ ...s, date: e.target.value }))} />
        </RackField>
        {/* The `#tags` the body wears, to read and to change: what is typed here
            is written into the body (App withTags), where a tag lives. A PDF
            note's tag line is drawn on no slide, so this is where it is seen. */}
        <RackField label={tr("nt_tool_tags")}>
          {note.tex || !setTags ? (tags.length ? <span className="nt-tagline">{tags.map((t) => `#${t}`).join(' ')}</span>
            : <span className="rl-hint">{tr("rk_none")}</span>) : <TagsIn tags={tags} setTags={setTags} locked={!!lock?.on} />}
          {/* LaTeX has no `#tag` of its own: `#` is a macro's argument there. */}
          {note.tex ? <span className="rl-hint">{tr("nt_tags_tex_hint")}</span> : null}
        </RackField>
        {gdoc && !note.tex ? <Gdoc note={note} gdoc={gdoc} /> : null}
        {/* Whatever else the front matter holds. The backend keeps keys it does
            not know, so a note brought from somewhere else loses nothing. */}
        {more.map(([k, v]) => (
          <RackField key={k} label={<span className="rl-mono">{k}</span>}>{String(v ?? '')}</RackField>
        ))}
      </div>
    </BoxSec>

    {/* The lines worth coming back to: pressed, the editor goes there. The gutter
        is where one is made and unmade (the ribbon in the title bar). Until a line
        is bookmarked this is the last line typed in, fainter, with nothing to clear. */}
    <BoxSec id="note-marks" label={tr("nt_tool_marks")} n={pins.length}
      acts={pins.length ? <button type="button" className="rl-btn" title={tr("nt_pin_clear_hint")} {...press(keep.clear)}>{tr("nt_pin_clear")}</button> : null}>
      {marks.length ? (
        <ul className="rl-tlist">
          {marks.map((ln) => (
            <li key={ln}>
              <span className="rl-tnum">{ln}</span>
              <button type="button" className={`rl-tgo${pins.length ? '' : ' nt-pin-tmp'}`}
                title={tr(pins.length ? "nt_pin_go" : "nt_pin_last", ln)} {...press(() => go(ln))}>{lines[ln - 1]?.trim() || '—'}</button>
            </li>
          ))}
        </ul>
      ) : <p className="rl-tempty">{tr("rk_none")}</p>}
    </BoxSec>

    {/* Where this note is, to hand an agent: the MCP connection that reaches it, its record
        address (get_note takes it), its folder — opened too, on the computer the portal runs on. */}
    <BoxSec id="address" label={tr("rk_box_address")}>
      <div className="rl-rec">
        <McpRoute />
        <PathLine kind="notes" id={note.id} />
        {where ? (
          <RackField label={tr("nt_folder")}>
            <div className="rl-mcp-line">
              <input className="rl-agentline" readOnly value={where.files} title={where.files} onFocus={(e) => e.target.select()} />
              <OpenFolder {...{ note, where, ask, say }} />
              <IconButton icon="copy" className="rl-copy" title={tr("rk_copy")}
                {...press(() => navigator.clipboard?.writeText(where.files).then(() => say(tr("rk_copied")), () => {}))} />
            </div>
          </RackField>
        ) : null}
      </div>
    </BoxSec>

    {/* A NEW note — the one thing here that is not about the note in front of you. */}
    {make ? (
      <BoxSec id="note-new" label={tr("nt_tool_new")}>
        <div className="rl-rec">
          <RackField label="Daily">
            <IconButton icon="note-blank" make title={tr("nt_today_hint")} {...press(make.daily)} />
          </RackField>
          {/* A template is a note in `templates/`, so this list is a folder
              listing and nothing more. */}
          <RackField label={tr("nt_from_template")}>
            {make.templates.length ? (
              <Select className="rl-in rl-pick" value=""
                onChange={(e) => { if (e.target.value) make.from(e.target.value) }}>
                <option value="">—</option>
                {make.templates.map((t) => <option key={t} value={t}>{t}</option>)}
              </Select>
            ) : <span className="rl-hint">{tr("nt_tmpl_none")}</span>}
          </RackField>
          <Keep make={make} say={say} />
        </div>
      </BoxSec>
    ) : null}
  </>)
}

/** This note, kept as a template under a name. Its own little form: a name
 *  nobody typed yet is not a template, so the button waits for one. */
function Keep({ make, say }) {
  const [name, setName] = useState('')
  const keep = () => {
    if (!name.trim()) return
    make.save(name.trim()).then(() => setName('')).catch((e) => say(String(e.message || e)))
  }
  return (
    <RackField label={tr("nt_tmpl_keep")}>
      <input className="rl-in nt-grow" value={name} placeholder={tr("nt_tmpl_name")}
        onChange={(e) => setName(e.target.value)}
        onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); keep() } }} />
      <IconButton icon="save" disabled={!name.trim()} title={tr("nt_tmpl_keep_hint")} {...press(keep)} />
    </RackField>
  )
}

export default {
  id: 'common',
  label: 'nt_tool_common',
  modes: ['md', 'tex', 'code'],
  Body,
}
