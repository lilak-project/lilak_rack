import '../strings.js'
import { useState } from 'react'
import Select from 'lilak-ui/components/Select.jsx'
import { press, IconButton, BoxActs, BoxNote, BoxSec } from 'racklist'
import { tr } from 'lilak-ui/i18n.jsx'

/** review — a round of review on any note, whatever its form (issue #6).
 *
 *  The note's owner (or a manager; anyone, on a note with no owner) opens a
 *  round: the note as it stands is kept and the text is held still. Then anyone picks a stretch of it in the editor and says something
 *  about it — a comment, a suggestion (what to write there instead), or that
 *  it should go. The note's owner (or a manager) takes or refuses each
 *  suggestion, which goes into the text at once (a note with no owner: a
 *  manager only), and closes the round.
 *  The server does the writing (backend `review_round`, `decide_review`);
 *  in the editor, Enter under what is picked and a line number open the same
 *  (pick.js). */

/** Where a picked stretch stands now — the server's rule (review.py locate):
 *  of the places its words appear, the one whose surroundings match best. */
export function locateRange(body, a) {
  const q = a?.quote || ''
  if (!q) return null
  let best = null, score = -1
  for (let i = body.indexOf(q); i >= 0; i = body.indexOf(q, i + 1)) {
    const b = a.before || '', f = a.after || ''
    const sc = (body.slice(0, i).endsWith(b) ? b.length : 0) + (body.slice(i + q.length).startsWith(f) ? f.length : 0)
    if (sc > score) { best = i; score = sc }
  }
  return best == null ? null : [best, best + q.length]
}

/** Where a stretch whose words are gone stood (stage 3): between the words
 *  that were round it, or after the ones before, or before the ones after. */
export function ghostAt(body, a) {
  const b = a?.before || '', f = a?.after || ''
  let i = b || f ? body.indexOf(b + f) : -1
  if (i >= 0) return i + b.length
  if (b && (i = body.indexOf(b)) >= 0) return i + b.length
  if (f && (i = body.indexOf(f)) >= 0) return i
  // The words round it changed too: what is left of them — the end of what
  // came after, then the start of what came before.
  for (let k = 1; f.length - k >= 6; k += 1) if ((i = body.indexOf(f.slice(k))) >= 0) return i
  for (let k = b.length - 1; k >= 6; k -= 1) if ((i = body.indexOf(b.slice(0, k))) >= 0) return i + k
  return null
}

/** Where a review stands now, as an offset: its words, an accepted
 *  suggestion's new words, or where words now gone stood. */
export function whereOf(body, r) {
  if (r.state === 'accepted' && r.kind === 'suggest') {
    const at = locateRange(body, { ...r.anchor, quote: r.text })
    if (at) return at[0]
  }
  const at = locateRange(body, r.anchor)
  return at ? at[0] : ghostAt(body, r.anchor)
}

/** What a review box holds, as the review to send — or null for nothing to
 *  send. One review says a suggestion (what to write there instead), or that
 *  the words should go (`del`), and why (`comment`); or a comment alone. The
 *  suggestion box left empty, or left as the words it started with, suggests
 *  nothing. */
export function reviewOf({ comment = '', suggest = '', del = false, quote = '' }) {
  const why = comment.trim()
  if (del) return { kind: 'delete', text: '', why }
  if (suggest && suggest !== quote) return { kind: 'suggest', text: suggest, why }
  return why ? { kind: 'comment', text: why } : null
}

/** A box as tall as what is written in it. */
export const grow = (el) => { if (!el) return; el.style.height = 'auto'; el.style.height = `${el.scrollHeight + 2}px` }

/** What the editor marks for the reviews (SourceArea reviewMarks): an open one
 *  where its words stand, or — the words gone — its words struck through where
 *  they stood; and while a round is open, what it changed: an accepted
 *  suggestion's new words lit, the words they replaced (or deleted) struck.
 *  A refused one stays marked, faintly, where its words stand: something was
 *  said there. */
export function reviewMarks(body, reviews, round) {
  const out = []
  for (const r of reviews || []) {
    if (r.anchor?.level !== 'range') continue
    const kind = r.kind || 'comment'
    if (r.state === 'open') {
      const at = locateRange(body, r.anchor)
      if (at) { out.push({ from: at[0], to: at[1], kind, id: r.id }); continue }
      const g = ghostAt(body, r.anchor)
      if (g != null) out.push({ from: g, to: g, kind: 'gone', id: r.id, text: r.anchor.quote })
    } else if (r.state === 'rejected') {
      const at = locateRange(body, r.anchor)
      if (at) out.push({ from: at[0], to: at[1], kind: 'rejected', id: r.id })
    } else if (r.state === 'accepted' && round && r.round === round.id) {
      const now = kind === 'suggest' ? locateRange(body, { ...r.anchor, quote: r.text }) : null
      const g = now ? now[0] : ghostAt(body, r.anchor)
      if (g == null) continue
      if (r.original) out.push({ from: g, to: g, kind: 'was', id: r.id, text: r.original })
      if (now && now[1] > now[0]) out.push({ from: now[0], to: now[1], kind: 'accepted', id: r.id })
    }
  }
  return out
}

/** The original against the text now, line by line: [{ t: same|gone|new, text, n }]
 *  — `n` the line's number in the original (gone, same) or now (new). */
// ponytail: plain LCS table, O(lines²); a note of a few thousand lines is the ceiling — Myers if longer ones come.
export function lineDiff(was, now) {
  const a = was.split('\n'), b = now.split('\n')
  const L = Array.from({ length: a.length + 1 }, () => new Uint32Array(b.length + 1))
  for (let i = a.length - 1; i >= 0; i -= 1) {
    for (let j = b.length - 1; j >= 0; j -= 1) L[i][j] = a[i] === b[j] ? L[i + 1][j + 1] + 1 : Math.max(L[i + 1][j], L[i][j + 1])
  }
  const out = []
  let i = 0, j = 0
  while (i < a.length || j < b.length) {
    if (i < a.length && j < b.length && a[i] === b[j]) { out.push({ t: 'same', text: a[i], n: i + 1 }); i += 1; j += 1 }
    else if (i < a.length && (j >= b.length || L[i + 1][j] >= L[i][j + 1])) { out.push({ t: 'gone', text: a[i], n: i + 1 }); i += 1 }
    else { out.push({ t: 'new', text: b[j], n: j + 1 }); j += 1 }
  }
  return out
}

/** 원문 보기 (stage 3): the text as a round found it, in place of the editor,
 *  with what has changed since — lines gone struck, lines come lit. */
/** A round's id (20261129-123737) as a time to read. */
const when = (rid) => String(rid).replace(/^(\d{4})(\d\d)(\d\d)-(\d\d)(\d\d).*/, '$1-$2-$3 $4:$5')

export function OrigPane({ orig, body, onBack }) {
  const [only, setOnly] = useState(false)
  const rows = lineDiff(orig.body, body)
  const changed = rows.filter((x) => x.t !== 'same').length
  return (
    <div className="nt-orig">
      <div className="nt-orig-bar">
        <b>{tr('nt_rr_orig_of', when(orig.round))}</b>
        <span className="rl-hint">{changed ? tr('nt_rr_orig_changed', changed) : tr('nt_rr_orig_same')}</span>
        <button type="button" className={`rl-btn${only ? ' on' : ''}`} onClick={() => setOnly(!only)}>{tr('nt_rr_orig_only')}</button>
        <button type="button" className="rl-btn" {...press(onBack)}>{tr('nt_rr_orig_back')}</button>
      </div>
      <div className="nt-orig-text">
        {rows.map((x, k) => (only && x.t === 'same' ? null : (
          <div key={k} className={`nt-orig-line ${x.t}`}>
            <span className="nt-orig-n">{x.t === 'new' ? '+' : x.n}</span>
            {x.t === 'gone' ? <s>{x.text || ' '}</s> : <span>{x.text || ' '}</span>}
          </div>
        )))}
      </div>
    </div>
  )
}

function Body({ note, edit, go, say, review }) {
  const { round, can } = review
  // Opening: the owner or a manager, or anyone on a note with no owner.
  // Closing: those, or whoever opened it (backend review_round).
  const canOpen = can || !review.owner
  const canClose = can || review.isMe(round?.by)
  // The new review's two boxes, kept apart: writing in one never clears the other.
  const [comment, setComment] = useState('')
  const [suggest, setSuggest] = useState('')
  const [del, setDel] = useState(false)
  const [answer, setAnswer] = useState({})     // a reply being written, by review
  const [who, setWho] = useState('')            // only this reviewer's, or everyone's
  const all = (note.fields?.reviews || []).filter((r) => r.anchor?.level === 'range' || (r.round && r.anchor?.level === 'doc'))
  const shown = (round ? all.filter((r) => r.round === round.id) : all).filter((r) => !who || r.by === who)
  const people = [...new Set(all.map((r) => r.by).filter(Boolean))]
  const lineOf = (r) => { const at = whereOf(note.body, r); return at == null ? 0 : note.body.slice(0, at).split('\n').length }
  const gone = (r) => r.state === 'open' && r.anchor?.level === 'range' && !locateRange(note.body, r.anchor)
  const rounds = [...(note.fields?.review_rounds || [])].reverse()
  const [sure, setSure] = useState('')          // the round whose 되돌리기 was pressed once
  const next = () => {
    const open = shown.filter((r) => r.state === 'open').map(lineOf).filter(Boolean).sort((a, b) => a - b)
    const here = edit.at()
    const to = open.find((n) => n > here) || open[0]
    if (to) go(to)
  }

  const clear = () => { setComment(''); setSuggest(''); setDel(false) }
  const add = async () => {
    // The whole note picked (the title row's 문서): a comment on all of it.
    if (review.pick === 'doc') {
      if (!comment.trim()) return
      if (await review.call('/reviews', { kind: 'comment', level: 'doc', text: comment })) { clear(); review.reload() }
      return
    }
    const s = edit.sel()
    if (!s || s.from === s.to) { say(tr('nt_rr_pick_first')); return }
    const r = reviewOf({ comment, suggest, del, quote: note.body.slice(s.from, s.to) })
    if (!r) return
    if (await review.call('/reviews', { ...r, start: s.from, end: s.to })) { clear(); review.reload() }
  }
  const decide = async (r, accept) => { if (await review.call(`/reviews/${r.id}/decide`, { accept })) review.reload() }
  const undo = async (r) => { if (await review.call(`/reviews/${r.id}/undo`, {})) review.reload() }
  const reply = async (r) => {
    const text = (answer[r.id] || '').trim()
    if (text && await review.call(`/reviews/${r.id}/replies`, { text })) { setAnswer((a) => ({ ...a, [r.id]: '' })); review.reload() }
  }
  const roundDo = async (action, extra) => { if (await review.call('/round', { action, ...extra })) review.reload() }
  const revert = (rid) => {
    if (sure !== rid) { setSure(rid); setTimeout(() => setSure((x) => (x === rid ? '' : x)), 4000); return }
    setSure('')
    roundDo('revert', { round: rid })
  }

  const fixed = note.fields?.readonly
  const open = shown.filter((r) => r.state === 'open').length
  return (<>
    <BoxActs note={open ? tr('nt_rr_n_open', open) : null}>
      {round
        ? canClose ? <button type="button" className="rl-btn" title={tr('nt_rr_close_hint')} {...press(() => roundDo('close'))}>{tr('nt_rr_close')}</button> : null
        : canOpen && !fixed ? <button type="button" className="rl-btn" title={tr('nt_rr_open_hint')} {...press(() => roundDo('open'))}>{tr('nt_rr_open')}</button> : null}
      <IconButton icon="arrow-down" title={tr('nt_rr_next')} disabled={!open} {...press(next)} />
      {people.length > 1 ? (
        <Select className="rl-in" value={who} aria-label={tr('nt_rr_everyone')} onChange={(e) => setWho(e.target.value)}>
          <option value="">{tr('nt_rr_everyone')}</option>
          {people.map((p) => <option key={p} value={p}>{p}</option>)}
        </Select>
      ) : null}
    </BoxActs>
    {/* What is going on, and why nothing can be started. */}
    <BoxNote>
      {round ? <><b>{tr('nt_round_on')}</b>{tr('nt_rr_by', round.by || '?', String(round.at || '').slice(0, 16).replace('T', ' '))}</>
        : <>{tr('nt_rr_none')}
          {fixed || !canOpen ? <span>{tr(fixed ? 'nt_rr_open_locked' : 'nt_rr_open_owner')}</span> : null}
          {/* A note with no owner: opening makes you its owner (backend review_round). */}
          {canOpen && !fixed && !review.owner ? <span>{tr('nt_rr_open_will_own')}</span> : null}</>}
    </BoxNote>

    {round ? (
      <BoxSec id="note-rr-new" label={tr('nt_rr_add')}>
        <div className="nt-rr-new">
          <textarea className="rl-in nt-rr-in" rows={1} value={comment} ref={grow} placeholder={tr('nt_rr_comment_ph')} aria-label={tr('nt_rr_comment')}
            onChange={(e) => { setComment(e.target.value); grow(e.target) }} />
          {review.pick !== 'doc' ? (
            <textarea className={`rl-in nt-rr-in${del ? ' nt-rr-del' : ''}`} rows={1} value={del ? '' : suggest} ref={grow} disabled={del}
              placeholder={tr(del ? 'nt_rr_del_ph' : 'nt_rr_suggest_ph')} aria-label={tr('nt_rr_suggest')}
              onChange={(e) => { setSuggest(e.target.value); grow(e.target) }} />
          ) : null}
          <div className="nt-rc-foot">
            {review.pick !== 'doc' ? (
              <label className="nt-check" title={tr('nt_rr_del_hint')}><input type="checkbox" checked={del} onChange={() => setDel(!del)} />{tr('nt_rr_delete')}</label>
            ) : null}
            <button type="button" className="rl-btn" title={tr('nt_rr_add_hint')} {...press(add)}>{tr('nt_rr_add')}</button>
          </div>
        </div>
      </BoxSec>
    ) : null}

    <BoxSec id="note-rr" label={tr('nt_rr_list')} n={shown.length}>
      {!shown.length ? <p className="rl-tempty">{tr('nt_rr_empty')}</p> : null}
      <ol className="nt-rr-list">
        {shown.map((r) => (
          <li key={r.id} className={`nt-rr-item nt-rr-${r.kind || 'comment'} ${r.state}${gone(r) ? ' gone' : ''}`}>
            <button type="button" className="nt-rr-where" onClick={() => { const n = lineOf(r); if (n) go(n) }}>
              {r.anchor?.level === 'doc' ? <i>{tr('nt_pick_doc')}</i> : gone(r) ? <s>{r.anchor.quote}</s> : r.kind === 'delete' ? <s>{r.anchor.quote}</s> : r.kind === 'suggest'
                ? <><s>{r.original ?? r.anchor.quote}</s> → <b>{r.text}</b></> : <q>{r.anchor.quote}</q>}
            </button>
            {gone(r) ? <div className="nt-rr-gone-note rl-hint">{tr('nt_rr_gone')}</div> : null}
            {r.kind === 'comment' || !r.kind ? <div className="nt-rr-text">{r.text}</div> : r.why ? <div className="nt-rr-text">{r.why}</div> : null}
            <div className="nt-rr-meta">
              <span className="rl-hint">{tr(`nt_rr_${r.kind || 'comment'}`)} · {r.by}{r.via ? ` · ${r.via}` : ''}</span>
              {r.state !== 'open' ? <span className={`nt-rr-state ${r.state}`}>{tr(`nt_rr_${r.state}`)}</span> : null}
              {can && r.state === 'open' && (r.kind === 'suggest' || r.kind === 'delete') ? (<>
                <IconButton icon="check" title={tr('nt_rr_accept')} {...press(() => decide(r, true))} />
                <IconButton icon="close" title={tr('nt_rr_reject')} {...press(() => decide(r, false))} />
              </>) : null}
              {can && (r.state === 'accepted' || r.state === 'rejected') && (r.kind === 'suggest' || r.kind === 'delete')
                ? <IconButton icon="arrow-counter-clockwise" title={tr('nt_rr_undo_hint')} {...press(() => undo(r))} /> : null}
            </div>
            {(r.replies || []).map((x, k) => (
              <div key={k} className="nt-rr-reply"><span>{x.text}</span>
                <span className="rl-hint"> · {x.by} · {String(x.at || '').slice(0, 16).replace('T', ' ')}</span></div>
            ))}
            <div className="nt-rr-answer">
              <textarea className="rl-in nt-rr-in" rows={1} value={answer[r.id] || ''} ref={grow} placeholder={tr('nt_rr_reply_ph')}
                onChange={(e) => { setAnswer((a) => ({ ...a, [r.id]: e.target.value })); grow(e.target) }}
                onKeyDown={(e) => { if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) { e.preventDefault(); reply(r) } }} />
              {(answer[r.id] || '').trim() ? <button type="button" className="rl-btn" {...press(() => reply(r))}>{tr('nt_rr_reply')}</button> : null}
            </div>
          </li>
        ))}
      </ol>
    </BoxSec>

    {rounds.length ? (
      <BoxSec id="note-rounds" label={tr('nt_rr_rounds')} n={rounds.length} shut>
        <ul className="rl-tlist">
          {/* The text as it is now: where a preview comes back to. */}
          <li className={review.orig ? '' : 'on'}>
            <span className="rl-tgo">{tr('nt_rr_current')}</span>
            <IconButton icon="eye" className={review.orig ? '' : 'on'} title={tr('nt_rr_orig_back')} {...press(() => review.original(null))} />
          </li>
          {rounds.map((x) => {
            const said = `${x.revert_of ? tr('nt_rr_revert_kept', when(x.revert_of)) : tr('nt_rr_round_of', x.by || '?')}${round?.id === x.id ? ` · ${tr('nt_round_on')}` : ''}`
            return (
              <li key={x.id} className={review.orig === x.id ? 'on' : ''}>
                <span className="rl-tnum">{String(x.at || '').slice(5, 16).replace('T', ' ')}</span>
                <span className="rl-tgo" title={said}>{said}</span>
                <IconButton icon="eye" className={review.orig === x.id ? 'on' : ''} title={tr('nt_rr_orig_hint')}
                  {...press(() => review.original(review.orig === x.id ? null : x.id))} />
                {can && !round ? (sure === x.id
                  ? <button type="button" className="rl-btn rl-danger" title={tr('nt_rr_revert_hint')} {...press(() => revert(x.id))}>{tr('nt_rr_revert_sure')}</button>
                  : <IconButton icon="arrow-counter-clockwise" title={tr('nt_rr_revert_hint')} {...press(() => revert(x.id))} />
                ) : null}
              </li>
            )
          })}
        </ul>
      </BoxSec>
    ) : null}
  </>)
}

export default {
  id: 'review',
  label: 'nt_tool_review',
  modes: ['md', 'tex', 'code'],
  badge: ({ note }) => (note.fields?.review_round ? 'dot' : null),
  Body,
}
