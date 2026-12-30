/**
 * note — one markdown file per note, listed as every rack service lists: the
 * screen is the kit's RackService (racklist/service.jsx) — the ⋯ and the search
 * in the title bar, the tabs (notes · tags · todos), the table, the panes.
 *
 * A note is a FILE: YAML front matter (title, date, tags, and whatever else you
 * put there) and a markdown body. The folder opens in Obsidian unchanged, so
 * nothing here is a format of our own — the todos are GFM checkboxes, and a
 * template is just a note in templates/. What RackService cannot know is said
 * below (NOTE_DEF, the slots): where the notes are (note's own API, not
 * rackstore), the editor, a PDF, the to-dos tab, daily · templates · print.
 */
import './strings.js'
import { readAhead, readNote, takeAhead } from './ahead.js'
import { api, ask, fileSrc, kb, noteQ, openTab, openWindow, putFile } from './api.js'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  RackService, RackTable, RackRow, RackActions, useRackKeys, useReloadKey, useFrameKeys, FAV, bumpSort, byKeys, PORTAL_BASE, brandStyle,
  projectKey, load, authHeaders, tagKey, mergeTags as tagCounts, useTagSources, uniqueTags, useProjects,
  useReferences, useAuthors, save, addReference, referenceDoc, bibText, isFlowTag, withFlowTag, FULL, IconButton,
  RackLinks, useRemoteDocs, forgetRemote, projectWears, useMe } from 'racklist'
import { isManager, linkProject, onShownAgain, portalUser, remoteDocOf, SHARE } from 'racklist/portal.js'
import { numberHeadings, tagLine, TAG_RE, TAG_COMMENT, URGENT_RE, outsideCode, replaceOutsideCode, untagged, setTagChoices, setProjChoices, setCiteChoices, setAuthorChoices, setJobChoices, authorShow } from './marks.js'
import SourceArea from './SourceArea.jsx'
import CodeArea, { LANGS } from './CodeArea.jsx'
import { reviewMarks, OrigPane, whereOf, locateRange } from './tools/rounds.jsx'
import { defineNoteEx, bufferAt, noteVim, focusOnVim, vimSays } from './vimex.js'
import { wrapSel } from './liveedit.js'
import { Rendered, NoteFiles } from './reading.jsx'
import { DeckMeasure, SlidePrint, SlideShow, coverOf, enterFull, gapBefore, slideH } from './slides.jsx'
import { pdfDoc, pdfOf, pdfRatio } from './pdfdeck.js'
import { rebase, retext } from './merge3.js'
import { toolsFor } from './tools/index.js'
import { flowItems, noteSteps, noteFlow, joinFlow } from './flow.js'
import { press, RackToolbox as Toolbox, PaneFind } from 'racklist'
import { citedIn, citeMap } from './tools/bib.jsx'
import { LangPick, RecButton } from './tools/record.jsx'
import { attach, placeAt, setSay, useRecording } from './recorder.js'
import { placeBack, placeSave } from './scrolled.js'
import { clearPins, lastEdit, marksOf, pinned, sawEdit, togglePin } from './pins.js'
import 'katex/dist/katex.min.css'
import 'racklist/rack.css'
import './note.css'
import { tr, currentLang } from 'lilak-ui/i18n.jsx'
import KitIcon from 'lilak-ui/icons.jsx'
import { IC } from 'racklist/iconsize.js'
import Select from 'lilak-ui/components/Select.jsx'
import { Ico } from 'racklist/iconbutton.jsx'

const VIEW_KEY = projectKey('nt', 'view')
/** Where a file a note embeds is served from. `note` is the tex note whose
 *  own folder to look in first (see the backend's `_files`); a markdown note
 *  passes nothing and reads the project's shared files folder. */
/** `\bibliography{reference}` — the file the document asks for, without its
 *  `.bib`. A document that does not say takes the name everyone writes. */
const BIB_AT = /\\bibliography\s*\{([^}]*)\}/g
const bibName = (body) => {
  const names = [...String(body || '').matchAll(BIB_AT)]
    .flatMap((m) => m[1].split(',').map((x) => x.trim()))
    .filter((x) => x && !x.startsWith('<'))      // the template's `<your bibdatabase>`
  return (names.length === 1 ? names[0] : 'reference').replace(/\.bib$/i, '')
}

/** Where this project keeps its notes and their files — asked once, since it
 *  is the same answer for every tab. */
const whereAsked = {}
const whereIs = (note = '') => (whereAsked[note] ||=
  ask(`/where${noteQ(note)}`).then((r) => r.body).catch(() => null))

const D = '·'
const tagsOf = (n) => (n.tags || []).filter(Boolean)
/** The people a note mentions, by the name authors shows them under —
 *  so `@이정우` and `@JungWooLee` are ONE value here however the note spells
 *  them, and a `@word` naming nobody is left as it was written. */
const peopleOf = (n) => [...new Set((n.authors || []).map((w) => authorShow(w) || w).filter(Boolean))]
/** The body as it renders: with its heading numbers, if the note has them on. */
/** Headings are numbered unless the note says not (`numbered: false`): on by
 *  default, and a note turned off keeps that in its front matter. */
export const isNumbered = (n) => n?.fields?.numbered !== false
const headed = (n) => (isNumbered(n) ? numberHeadings(n.body) : n.body)
/** The text with the empty line `ln` (1-based) given a word, as it will be once typed on. */
const typingOn = (body, ln) => {
  if (!ln) return body
  const ls = body.split('\n')
  if (ls[ln - 1] == null || ls[ln - 1].trim()) return body
  // Among the tags that open the note: the title slide's, not a slide's line.
  if (ls.slice(0, ln - 1).every((t) => !t.trim() || tagLine(t))) return body
  ls[ln - 1] = 'x'
  return ls.join('\n')
}
/** `format: tex` in the front matter — the note is a LaTeX document. */
const texNote = (n) => String(n?.fields?.format || '').toLowerCase() === 'tex'
/** The tags a body carries — and the body is the only place one lives.
 *  `#태그` is Obsidian's spelling, and markdown's own rule keeps it apart from
 *  a heading: `# ` has a space after the hash. */
export function bodyTags(body) {
  const out = []
  for (const m of outsideCode(body).matchAll(TAG_RE)) {
    if (!out.includes(m[2])) out.push(m[2])
  }
  return out
}
// A tag is the same tag whatever its case (`#spirit` is `#SpiRIT`), here and
// in every service that shares tags.
/** The body wearing exactly the tags `next`: the ones it should no longer wear
 *  taken out wherever they are, the new ones put on its first line (a tag line
 *  of its own at the top when it has none). The toolbox's Tags row. */
export function withTags(body, next) {
  const now = bodyTags(body)
  const has = (list, t) => list.some((x) => tagKey(x) === tagKey(t))
  const top = tagLine(String(body || '').split('\n')[0])
  let out = body
  for (const t of now) if (!has(next, t)) out = renameBodyTag(out, t, '')
  if (top) out = String(out).replace(/^[^\n]*/, (l) => l.replace(/[ \t]{2,}/g, ' ').trim())
  // A tag line emptied: it goes, with the blank lines under it.
  if (top && !String(out).split('\n')[0].trim()) out = String(out).replace(/^[ \t]*(\n[ \t]*)*\n/, '')
  const add = next.filter((t) => !has(now, t)).map((t) => `#${t}`).join(' ')
  if (!add) return out
  const lines = String(out || '').split('\n')
  if (tagLine(lines[0])) lines[0] = `${lines[0].trimEnd()} ${add}`
  else lines.unshift(add, '')
  return lines.join('\n')
}
/** A tag lives in the body and nowhere else, so renaming one is an edit to the
 *  text: `#old` becomes `#new` wherever the tag rule says a tag starts. The
 *  character in front is kept — it is what made it a tag rather than part of a
 *  word, and `#oldish` is a different tag entirely. */
export function renameBodyTag(body, from, to) {
  return replaceOutsideCode(body, TAG_RE, (m, lead, name) =>
    (tagKey(name) !== tagKey(from) ? m : to ? `${lead}#${to}` : lead))
}

/** The todo without its tags: they have a column of their own, and a list of a
 *  hundred reads better when the sentence is the sentence. The note keeps them
 *  — this is what the table shows, not what is saved. */
/** A day as this app writes one. The browser's own, not UTC: a note saved at
 *  half past midnight was saved today. */
const day = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
/** The weekday in the title, in English and three letters whatever the
 *  language: a daily note's name is read in a file listing as often as on the
 *  screen, and `2026-11-04 (Wed)` sorts the same as `2026-11-04` did. */
const WDAY = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']
export const dayName = (d) => `${day(d)} (${WDAY[d.getDay()]})`
/** When the FILE last changed. The list already carries it: `version` is the
 *  file's modification time in nanoseconds, which is what a save compares
 *  against — the date beside it is the one the note itself claims. */
const updatedOn = (n) => {
  const ms = Number(n.version) / 1e6
  return ms > 0 ? day(new Date(ms)) : ''
}

/** Urgent and not done: on top whatever the sort, and the mark before its text. */
const urgentNow = (t) => !!t.urgent && !t.done
const TODO_COLS = [
  { k: 'chk', w: 26, min: 26, fix: true },
  { k: 'num', w: 40, min: 30, fix: true, label: '#' },
  { k: 'text', w: 380, min: 120, label: tr("nt_todo") },
  { k: 'tags', w: 150, min: 60, label: 'tags' },
  { k: 'people', w: 130, min: 60, label: tr("nt_people"), drop: 1100 },
  { k: 'title', w: 200, min: 80, label: 'note' },
  { k: 'date', w: 100, min: 84, label: 'date' },
  { k: 'due', w: 100, min: 84, label: tr("nt_due") },
  { k: 'done', w: 100, min: 84, label: tr("nt_done") },
]
const TONE = { title: 'ink', text: 'ink', date: 'dim', updated: 'dim', tags: 'dim', people: 'dim', excerpt: 'dim' }

const TODO_SORTERS = {
  text: (t) => t.text || '', title: (t) => t.title || '', date: (t) => t.date || '',
  tags: Object.assign((t) => (t.tags || []).join(' '), { many: (t) => t.tags || [] }), done: (t) => t.doneAt || '',
  people: Object.assign((t) => peopleOf(t).join(', '), { many: peopleOf }),
  // A todo with no date is not due before everything that has one.
  due: (t) => t.due || '9999',
}

/** Which todos the tab shows. A list of things to do is mostly the ones not
 *  done; the done ones are a record, and both together are the whole note. */
/** Due, and not done: the only state a date makes urgent. */
const late = (t) => !t.done && !!t.due && t.due < new Date().toISOString().slice(0, 10)

/** A todo written with `#system` is one to do together with Claude, and has a
 *  tab of its own; every other todo is the person's own. */
const isSystemTodo = (t) => (t.tags || []).some((x) => tagKey(x) === 'system')

const TODO_SCOPES = [
  { k: 'open', short: () => tr("nt_open"), hint: () => tr("nt_todo_open_hint"), is: (t) => !t.done },
  { k: 'all', short: () => tr("nt_all"), hint: () => tr("nt_todo_all_hint"), is: () => true },
  { k: 'done', short: () => tr("nt_finished"), hint: () => tr("nt_todo_done_hint"), is: (t) => t.done },
]


/** project_manager's projects, handed to what `+` offers and draws — while
 *  rendering, not after: the page drawn in this same pass asks it. And
 *  authors's people, for `@`, which works the same way. */
function useProjectChoices() {
  const projects = useProjects()
  const people = useAuthors()
  const me = useMe()            // `@me` in its own colour (reading.jsx, livemd.js): drawn again when it changes
  useMemo(() => setProjChoices(projects.map((p) => p.name)), [projects])
  useMemo(() => setAuthorChoices(people), [people, me])
  // jobboard's jobs, for `::219c0f`: once per page, from its main project.
  useEffect(() => {
    const proj = linkProject('jobboard')
    if (proj) remoteDocOf('jobboard', proj)
      .then((d) => setJobChoices((d?.jobs || []).map((j) => ({ id: j.id, name: j.recipe || j.title || '', title: j.title || '', at: `${j.date || ''} ${j.time || ''}`.trim() }))))
      .catch(() => {})
  }, [])
}

/** The tags `#` offers: every service's that shares them (note's own among
 *  them, by its entry project) and, where the caller has them, this list's —
 *  one written since the page opened is here before the others know it.
 *  A solo note has no list, so it offers the shared ones alone. */
function useTagChoices(own) {
  const tagSources = useTagSources()
  const shared = useMemo(() => tagCounts(tagSources.map((x) => x.tags)).map((x) => x.name), [tagSources])
  // A solo note is one note of THIS project, which the shared list may not
  // cover (it asks each service for its entry project). One request, and the
  // tags of the project the note is actually in.
  const [mine, setMine] = useState([])
  useEffect(() => {
    if (own) return undefined
    let alive = true
    ask('/tags')
      .then(({ body }) => { if (alive) setMine(tagCounts([body.tags]).map((x) => x.name)) })
      .catch(() => {})
    return () => { alive = false }
  }, [own])
  useEffect(() => { setTagChoices(uniqueTags([...shared, ...(own || mine)])) }, [shared, own, mine])
  return tagSources
}

/** A note is a file, behind note's own API — so the document the rack screen
 *  holds is the LIST of notes (/notes: title, date, tags, a first line…), and
 *  a save is turned back into what it means for the files. The rack screen only
 *  ever changes a note's tags (a merge, a rename, the star, the bulk editor) or
 *  drops notes (the bulk editor's delete); everything else is the note editor's.
 *  A tag lives in the body, so a tag change is an edit to the text: the ones
 *  gone are renamed into the one that came (a merge, a rename) or taken out,
 *  and one that is new and not in the text yet is added at the end. */
/** ★ is about the FILE, not about what is written in it, so it lives in the
 *  front matter (`favorite: true`) and not as a `#favorite` in the text. The
 *  kit's star reads it from a field of its own (`star`, NOTE_DEF.item.favorite)
 *  rather than from the tags — otherwise starring a note edits its words.
 *
 *  A `#favorite` already in the body still lights the star, and comes out of
 *  the text the first time the star is turned off: the notes migrate as they
 *  are touched rather than all at once. */
// As the FILE has it — the front matter, or an old `#favorite` in the text.
const wasStarred = (n) => !!n.fields?.favorite || tagsOf(n).some((t) => tagKey(t) === FAV)
// As the RECORD has it: the kit's star writes `star`, and loadNotes fills it
// from the file. One field, so a change is a comparison rather than a guess.
const starred = (n) => (Array.isArray(n?.star) ? n.star : []).some((t) => tagKey(t) === FAV)
async function loadNotes() {
  const { body } = await ask('/notes')
  return {
    notes: (body.notes || []).map((n) => ({ ...n, star: wasStarred(n) ? [FAV] : [] })),
    templates: body.templates || [],
    version: String(Date.now()),
  }
}
async function saveNotes(next, doc) {
  const was = new Map((doc.notes || []).map((n) => [n.id, n]))
  const now = new Map((next.notes || []).map((n) => [n.id, n]))
  for (const id of was.keys()) {
    if (now.has(id)) continue
    const r = await api(`/notes/${encodeURIComponent(id)}`, { method: 'DELETE' })
    if (!r.ok) throw new Error(`DELETE /notes/${id} → ${r.status}`)
  }
  const same = (a, b) => tagKey(a) === tagKey(b)
  // ★ first, and on its own: it is a key in the front matter, so it never
  // touches the text — except to take an old `#favorite` out of it.
  for (const [id, n] of now) {
    const old = was.get(id)
    if (!old || starred(old) === starred(n)) continue
    const { body: cur } = await ask(`/notes/${encodeURIComponent(id)}`)
    const fields = { ...(cur.fields || {}) }
    if (starred(n)) fields.favorite = true
    else delete fields.favorite
    const body = starred(n) ? undefined : renameBodyTag(cur.body, FAV, '').replace(/\s+$/, '')
    const { conflict } = await putNote(id, cur.version, { fields, ...(body === undefined ? {} : { body }) })
    if (conflict) return { conflict: true, doc: await loadNotes() }
  }
  for (const [id, n] of now) {
    const old = was.get(id)
    if (!old) continue
    const gone = tagsOf(old).filter((t) => !tagsOf(n).some((x) => same(x, t)))
    const came = tagsOf(n).filter((t) => !tagsOf(old).some((x) => same(x, t)))
    if (!gone.length && !came.length) continue
    const { body: cur } = await ask(`/notes/${encodeURIComponent(id)}`)
    const tex = texNote(n) || texNote(cur)
    let text = cur.body
    // A tex note's tag line is written again below, so it comes off first —
    // renaming inside it would leave the `%` standing on its own.
    if (tex) text = text.split('\n').filter((l) => !TAG_COMMENT.test(l)).join('\n')
    for (const g of gone) text = renameBodyTag(text, g, came.length === 1 ? came[0] : '')
    // A line that held only the tags taken out goes with them.
    const lines = String(cur.body || '').split('\n')
    text = text.split('\n').filter((l, i) => l.trim() || !lines[i]?.trim()).join('\n')
    if (tex) {
      // A LaTeX document cannot hold a bare `#`: it is TeX's macro parameter
      // character, and a `#태그` written into the document errors where it
      // lands ("You can't use `macro parameter character #' in vertical
      // mode"). So a tex note keeps its tags on ONE comment line at the end —
      // `% #a #b` — which LaTeX ignores and the tag rule still reads. It is
      // rewritten whole rather than edited: the record's tags are the truth,
      // and a tag the document already wears somewhere else is left where it
      // is rather than said twice.
      const body = text.replace(/\s+$/, '')
      const mine = tagsOf(n).filter((t) => !bodyTags(body).some((x) => same(x, t)))
      text = mine.length ? `${body}\n\n% ${mine.map((t) => `#${t}`).join(' ')}` : body
    } else {
      for (const t of came) if (!bodyTags(text).some((x) => same(x, t))) text = `${String(text || '').replace(/\n+$/, '')}\n\n#${t}`
    }
    // The server ends the file with one newline of its own.
    text = text.replace(/\s+$/, '')
    if (text === String(cur.body || '').replace(/\s+$/, '')) continue
    const { conflict } = await putNote(id, cur.version, { title: cur.title, body: text })
    if (conflict) return { conflict: true, doc: await loadNotes() }
  }
  return { doc: await loadNotes() }
}

const NOTE_DEF = {
  name: 'note', key: 'note', title: tr("nt_notes"), unit: tr("nt_unit"),
  source: { load: loadNotes, save: saveNotes },
  item: {
    key: 'notes', noun: tr("nt_noun"), label: 'title', tabId: 'notes', allLabel: tr('nt_tab_notes'),
    // ★ is the file's own property (`favorite:` in the front matter), carried
    // on a field of its own so the kit's star never edits the body's tags.
    favorite: 'star',
    findHint: tr("nt_find_hint"),
    order: { k: 'date', dir: -1 },
    // Made at once by the API (a file needs a name), then opened at its title.
    create: async () => {
      const { body } = await ask('/notes', { method: 'POST', body: JSON.stringify({ title: tr("nt_untitled"), template: null }) })
      FRESH.add(body.id)
      return { id: body.id, label: body.title }
    },
    // The list carries a first line, not the body — so the server looks inside.
    find: async (q) => {
      const { body } = await ask(`/search?q=${encodeURIComponent(q)}`)
      return new Map(body.hits.map((h) => [h.id, h.text]))
    },
    search: (n, q, ctx) => [n.title, n.date, n.excerpt, ...tagsOf(n), ...peopleOf(n), ...(n.authors || [])]
      .filter(Boolean).some((v) => String(v).toLowerCase().includes(q)) || !!ctx.hits?.has(n.id),
    fields: [
      // When the FILE last changed — first, because it is how you find what you
      // were doing. A whole 2026-08-04 at 15px is 90px wide, and the cell keeps
      // 6 either side.
      // Shown and filtered by the day, sorted by the moment: of today's notes,
      // the one changed last comes first.
      { k: 'updated', label: 'updated', get: updatedOn, sort: (_v, _c, n) => Number(n.version) || '', many: updatedOn,
        col: { w: 106, min: 84 }, tone: 'dim' },
      // A Google 문서's mirror wears a link before its title (only a mark: the row opens the note).
      { k: 'title', label: 'title', get: (n) => n.title || '', col: { w: 260, min: 100 }, tone: 'ink',
        cell: (n) => (n.fields?.gdoc ? <span className="nt-gdoc-t" title={tr("nt_gdoc_mirror")}><Ico name="link-simple-horizontal" />{n.title || ''}</span> : n.title || '') },
      { k: 'tags', label: 'tags', type: 'tags', bulk: true, col: { w: 170, min: 60 }, tone: 'dim' },
      // Who the note mentions (`@이정우`). Like tags, it lives in the body and
      // nowhere else — so it is read, never edited here — and the filter
      // offers one row per person rather than the list as one string.
      { k: 'people', label: tr("nt_people"), get: (n) => peopleOf(n).join(`, `),
        many: peopleOf, col: { w: 150, min: 60, drop: 1100 }, tone: 'dim' },
      // The date the NOTE gives itself, which is about the note rather than
      // about the file — so it stands with what the note says, not with when
      // it was touched.
      // Sorted by the day and, within a day, by when the file last changed:
      // the list's own order is by date, and of one day's notes the one written
      // last was anywhere among them (`version` is 19 digits, so it sorts as text).
      { k: 'date', label: 'date', get: (n) => n.date || '', sort: (_v, _c, n) => `${n.date || ''} ${String(n.version || '').padStart(19, '0')}`,
        col: { w: 106, min: 84 }, tone: 'dim' },
      { k: 'todo', label: tr("nt_todo"), get: (n) => (n.todo ? `${n.todo}` : n.done ? '✓' : ''), cell: (n) => (n.todo ? `${n.todo}` : n.done ? <Ico name="check" /> : D), col: { w: 52, min: 40 } },
      { k: 'words', label: 'words', get: (n) => (n.words ? `${n.words}` : ''), col: { w: 58, min: 40, drop: 1040 } },
      // While searching, the line the BODY matched on is more use than the first line.
      { k: 'excerpt', label: tr("nt_first_line"), get: (n, ctx) => ctx?.hits?.get(n.id) || n.excerpt || '',
        col: { w: 360, min: 120, drop: 1180 }, tone: 'dim' },
    ],
  },
  classes: [{ k: 'tags', label: tr('nt_tab_tags'), field: 'tags' }],
}
/** The compiled PDF, in a pane of this app.
 *
 *  The viewer is the browser's own (PDFium) and cannot be restyled, so its
 *  toolbar is turned off — the pane is too narrow to give its top half to one
 *  — and the buttons worth having are drawn in the rack's own row instead.
 *
 *  Zoom is the FRAME's width, not the viewer's: every browser's viewer draws a
 *  page to the width it is given (`view=FitH` asks Chrome's to; Safari's does
 *  nothing else), so a frame twice as wide as the pane is the page at twice
 *  the size, scrolled sideways in the pane. It used to be `#zoom=150` in the
 *  address, which Chrome's viewer reads and Safari's ignores: the number went
 *  up and the page stayed as it was. The width is read as the document LOADS
 *  (Safari does not fit again when the frame changes), so a new size remounts
 *  the frame (`key`), and the PDF comes back from the browser's cache.
 *  What the viewer will not tell us is which page is on screen, so there are
 *  no page buttons: `btab` opens the whole viewer.
 */
const ZOOMS = [50, 75, 100, 125, 150, 200, 300]      // of the pane's width: 100 is the page fitted to it

function PdfPane({ t }) {
  const [zoom, setZoom] = useState(100)
  // A PDF viewer that has the focus keeps every key to itself — Esc, Enter and
  // ⌥W never reach this page, and nothing here can read them out of it. So the
  // focus comes back whenever the pointer is not on the PDF: as it leaves, and
  // when the viewer takes the focus unasked (as it loads, after a compile).
  // Pressed and still pointed at, it keeps the keys: that is reading it.
  const frame = useRef(null)
  const over = useRef(false)
  const back = () => {
    if (document.activeElement !== frame.current) return
    frame.current.blur()
    window.focus()
  }
  useEffect(() => {
    const lost = () => setTimeout(() => { if (!over.current) back() }, 0)
    window.addEventListener('blur', lost)
    return () => window.removeEventListener('blur', lost)
  }, [])
  const step = (d) => setZoom((z) => ZOOMS[Math.max(0, Math.min(ZOOMS.length - 1, ZOOMS.indexOf(z) + d))])
  return (
    <div className="nt-pdfpane">
      <div className="nt-pdfbar">
        <span className="rl-hint">{t.label}</span>
        <span className="rl-sp" />
        <button type="button" className="rl-btn rl-key" title={tr("nt_pdf_out")}
          disabled={zoom === ZOOMS[0]} onClick={() => step(-1)}><Ico name="minus" /></button>
        {/* What it is at, and the way back to the width — one control, because
            a reading saying 맞춤 beside a button saying 맞춤 says it twice. */}
        <button type="button" className="rl-btn nt-pdfzoom" title={tr("nt_pdf_fit_hint")}
          disabled={zoom === 100} onClick={() => setZoom(100)}>
          {zoom === 100 ? tr("nt_pdf_fit") : `${zoom}%`}</button>
        <button type="button" className="rl-btn rl-key" title={tr("nt_pdf_in")}
          disabled={zoom === ZOOMS[ZOOMS.length - 1]} onClick={() => step(1)}><Ico name="plus" /></button>
        <IconButton icon="arrow-square-out" title={tr("nt_tex_btab")} href={t.src} target="_blank" rel="noreferrer" />
        <IconButton icon="download" title={tr("nt_tex_save")} href={t.src} download={`${t.who}.pdf`} />
      </div>
      <div className="nt-pdfscroll" onMouseEnter={() => { over.current = true }}
        onMouseLeave={() => { over.current = false; back() }}>
        <iframe key={zoom} ref={frame} className="nt-pdf" style={{ width: `${zoom}%` }}
          src={`${t.src}#toolbar=0&navpanes=0&view=FitH`} title={t.label} />
      </div>
    </div>
  )
}

/** The same, in the open menu: every choice in sight, under a name that says
 *  what the three are choosing between — "All · Mine · Agent" alone does not. */
function NoteChoice({ title, list, now, set }) {
  return (
    <div className="nt-choice" data-keep>
      <span className="nt-choice-t">{title}</span>
      <span className="rl-seg">
        {list.map((x) => (
          <button key={x.k} type="button" title={x.hint?.()} className={`rl-btn${x === now ? ' on' : ''}${x.short().length > 6 ? ' rl-seg-long' : ''}`} onClick={() => set(x.k)}>{x.short()}</button>
        ))}
      </span>
    </div>
  )
}

/** Notes just made: their editor takes the caret at the title, once. */
const FRESH = new Set()
// Whether `who` (an owner, a locker, a round's opener, as the server stored it:
// by email, or by account name) is the one signed in — the server's own rule.
const isMe = (who) => !!who && (portalUser()?.names || []).includes(who)
// Notes a vim :bn / :b went to: their editor takes the keys when it is drawn.
const VIM_FOCUS = new Set()

/** The tool a tab has open, handed to the note that takes its place: which
 *  tool is open belongs to the TAB, and `scrolled.js` keeps it under the note
 *  because a note is what a tab holds. */
const carryTools = (from, to) => {
  placeSave(`${to}:tab`, placeBack(`${from}:tab`) ?? '')
  placeSave(`${to}:was`, placeBack(`${from}:was`) ?? '')
}

/** The notes, listed by the kit's RackService as every rack service is — the
 *  table, the tags tab, the ⋯, the panes. What is a note's own is said here:
 *  the editor, a PDF, the to-dos, daily · templates · print. */
export default function App() {
  // What `#` and `+` offer in the editor.
  useTagChoices()
  useProjectChoices()
  const [tscope, setTscope] = useState(() => load(VIEW_KEY, {}).tscope || 'open')
  useEffect(() => { save(VIEW_KEY, { ...load(VIEW_KEY, {}), tscope }) }, [tscope])
  // The "whose" and "what kind" filters are gone (2026-12-07): every note is
  // listed. A choice saved by them (`who`, `kind` in VIEW_KEY) is not read.

  // A file dropped anywhere but the editor: the browser's own answer is to
  // leave the app and show the picture, which inside the portal's frame reads
  // as the service disappearing. The editor's handler runs first and marks the
  // drop as taken; what is left here is refused quietly.
  useEffect(() => {
    const stop = (e) => { if (!e.defaultPrevented && [...(e.dataTransfer?.types || [])].includes('Files')) e.preventDefault() }
    window.addEventListener('dragover', stop)
    window.addEventListener('drop', stop)
    return () => {
      window.removeEventListener('dragover', stop)
      window.removeEventListener('drop', stop)
    }
  }, [])

  const slots = useMemo(() => ({
    commands: (a) => <button type="button" className="rl-btn rl-go" title={tr("nt_today_hint")} onClick={() => openDaily(a)}>+Daily</button>,
    show: (a) => <TodoScopes a={a} tscope={tscope} setTscope={setTscope} />,
    tabs: [
      { id: 'todos', label: tr('nt_tab_todos'), render: (a) => <Todos a={a} tscope={tscope} /> },
      { id: 'system', label: tr('nt_tab_system'), render: (a) => <Todos a={a} tscope={tscope} system /> },
      { id: 'help', label: tr('nt_tab_help'), render: (a) => <Help a={a} /> },
    ],
    editors: {
      item: (t, a) => (
        <Editor key={t.who} id={t.who} say={a.setNote} onSaved={a.reload} openRecord={a.openRecord}
          onOpenNote={(name) => {
            // `[[…]]` names a note by its file name or by its title.
            const k = name.toLowerCase()
            const n = (a.doc?.notes || []).find((x) => x.id.toLowerCase() === k)
              || (a.doc?.notes || []).find((x) => (x.title || '').toLowerCase() === k)
            if (n) a.openItem(n.id)
            // The editor keeps the list it was opened with: a note made since
            // (a slide note, App.jsx slideDrop) is asked for by its file name.
            else ask(`/notes/${encodeURIComponent(name)}`)
              .then(() => a.reload()).then(() => a.openItem(name))
              .catch(() => a.setNote(tr("nt_no_note", name)))
          }}
          takeCaret={FRESH.has(t.who)} onCaret={() => FRESH.delete(t.who)}
          flow={{ notes: a.doc?.notes, open: (nid) => a.openItem(nid), reload: a.reload,
            step: (nid, title) => {
              // A step along the flow swaps the NOTE in this tab, so the tab
              // keeps what it was wearing: the toolbox was open at 흐름, and
              // shutting it to step is the editor jumping wider under the
              // hand that pressed. The toolbox is kept against the note
              // (scrolled.js), so the new note is given this one's.
              carryTools(t.who, nid)
              a.panes.step(t.id, { id: `item:${nid}`, kind: 'item', who: nid, label: title || nid })
            } }}
          onPdf={(nid, title, v) => {
            // A tab already open keeps what it was opened with, and the PDF
            // behind it has just changed — so the old one goes for the new one.
            a.closeEdit(`pdf:${nid}`)
            a.openEdit({ id: `pdf:${nid}`, kind: 'pdf', who: nid, label: `${title || nid}.pdf`,
              src: `${PORTAL_BASE}/api/pdf/${encodeURIComponent(nid)}?v=${v}` })
          }}
          onPrint={() => preview([t.who], a.setNote)}
          make={{
            // `daily` is the button beside the list, not a line in it.
            templates: (a.doc?.templates || []).filter((t) => t !== 'daily'),
            from: (template) => fromTemplate(a, template),
            daily: () => openDaily(a),
            save: (name, body) => saveTemplate(a, name, body),
          }}
          onClosed={() => { a.closeEdit(t.id); a.reload() }}
          // vim's buffers (vimex.js, #9): the tabs of the column this one is in.
          buffers={{
            me: t.id,
            list: () => a.panes.inCol(a.panes.full ? FULL : t.col),
            go: (to) => { if (to.kind === 'item') VIM_FOCUS.add(to.who); a.panes.pick(a.panes.full ? FULL : t.col, to.id) },
          }} />
      ),
      pdf: (t) => <PdfPane t={t} />,
      help: (t) => <HelpPane t={t} />,
    },
  }), [tscope])

  return <RackService def={NOTE_DEF} slots={slots} />
}

/** The note as it reads, in a tab of its own — and that page is also what
 *  prints, because a PDF with Korean in it needs the system's fonts, which is
 *  the one thing a JS pdf library makes hard and a print dialog makes free. */
function preview(ids, say) {
  if (!ids.length) { say(tr("nt_pick_note")); return }
  openWindow(`${PORTAL_BASE}/?print=${ids.join(',')}`)
}

/** A new note from a template, made and opened. Parked in the toolbox's
 *  `공용`: nothing uses templates now, and `templates/` is a folder, so the
 *  one place it could go without a store behind it is beside the note. */
async function fromTemplate(a, template) {
  try {
    const { body } = await ask('/notes', { method: 'POST', body: JSON.stringify({ title: tr("nt_untitled"), template }) })
    await made(a, body, tr("nt_made_from_template", template))
  } catch (e) { a.setNote(String(e.message || e)) }
}

/** A note made (from a template, or today's) and opened. */
async function made(a, body, said) {
  await a.reload()
  FRESH.add(body.id)
  a.openEdit({ id: `item:${body.id}`, kind: 'item', who: body.id, label: body.title || body.id })
  a.setNote(said)
}

/** Today's note, under the name it always has. One a day: if today's is
 *  already there this opens it instead of making a second one, and a template
 *  called `daily` is used when there is one.
 *
 *  Two places press this — the ⋯ menu and the toolbox's `공용` — because it is
 *  the one template that gets used, so it is a button and not a list entry. */
async function openDaily(a) {
  const now = new Date()
  const title = `Daily ${dayName(now)}`
  // Found by the DATE, not the whole title: the notes made before the weekday
  // was part of the name are still that day's note, and a second one would be
  // the one thing this button exists to prevent.
  const had = (a.doc?.notes || []).find((n) => (n.title || '').startsWith(`Daily ${day(now)}`))
  if (had) { a.openItem(had.id); a.setNote(tr("nt_opened", title)); return }
  try {
    const template = (a.doc?.templates || []).includes('daily') ? 'daily' : null
    const { body } = await ask('/notes', { method: 'POST', body: JSON.stringify({ title, template }) })
    // The tag lives in the body, like every other tag here.
    if (!bodyTags(body.body).includes('daily')) {
      await putNote(body.id, body.version,
        { title, body: body.body ? `${body.body.replace(/\n+$/, '')}\n\n#daily` : '#daily' })
    }
    await made(a, { ...body, title }, tr("nt_made_named", title))
  } catch (e) { a.setNote(String(e.message || e)) }
}

/** This note's text, kept in `templates/` under a name. */
async function saveTemplate(a, name, body) {
  await ask('/templates', { method: 'POST', body: JSON.stringify({ name, body }) })
  await a.reload()
  a.setNote(tr("nt_tmpl_saved", name))
}

/** note's own line in the ⋯: today's note, and, on the to-dos tab, which of
 *  them it shows. Printing and templates live in the toolbox (`공용`). */
function TodoScopes({ a, tscope, setTscope }) {
  return (a.tab?.id === 'todos' || a.tab?.id === 'system') && (
    <NoteChoice title={tr("nt_choice_todo")} list={TODO_SCOPES}
      now={TODO_SCOPES.find((x) => x.k === tscope) || TODO_SCOPES[0]} set={setTscope} />
  )
}

/** The to-dos: every GFM checkbox in every note, read by the server. A press
 *  ticks one (an edit to its note's text); a right-click opens the note. */
/** 도움말 (#55, #27): the portal's how-to, each service's HELP.md and the
 *  release notes — files in the code repos, read here and never written (note
 *  backend /api/help). The portal's own 도움말 page shows the same files. */
const HELP_COLS = [
  { k: 'title', w: 360, min: 120, label: 'title' },
  { k: 'kind', w: 120, min: 60, label: 'kind' },
  { k: 'date', w: 100, min: 84, label: 'date' },
]
const helpPath = (p) => p.split('/').map(encodeURIComponent).join('/')
function Help({ a }) {
  const [docs, setDocs] = useState(null)
  useEffect(() => { ask('/help').then(({ body }) => setDocs(body.docs)).catch((e) => a.setNote(String(e.message || e))) }, [])   // eslint-disable-line react-hooks/exhaustive-deps
  const cols = a.colsOf('h:', HELP_COLS)
  const q = (a.query || '').trim().toLowerCase()
  const rows = (docs || []).filter((d) => !q || `${d.title} ${d.service}`.toLowerCase().includes(q))
  const kind = (d) => (d.group === 'portal' ? tr('nt_help_portal') : d.group === 'release' ? tr('nt_help_release') : d.service)
  if (!docs) return <p className="rl-msg">{tr('rk_loading')}</p>
  if (!docs.length) return <p className="rl-msg">{tr('nt_help_none')}</p>
  return (
    <RackTable cols={cols}>
      {rows.map((d) => (
        <RackRow key={d.path} cols={cols} cell={{ title: d.title, kind: kind(d), date: d.date }} tone={{ kind: 'dim', date: 'dim' }}
          onClick={() => a.openEdit({ id: `help:${d.path}`, kind: 'help', who: d.path, label: d.title })} />
      ))}
    </RackTable>
  )
}
function HelpPane({ t }) {
  const [d, setD] = useState(null)
  const [err, setErr] = useState('')
  useEffect(() => { ask(`/help/${helpPath(t.who)}`).then(({ body }) => setD(body)).catch((e) => setErr(String(e.message || e))) }, [t.who])
  if (err) return <p className="rl-msg">{err}</p>
  if (!d) return <p className="rl-msg">{tr('rk_loading')}</p>
  return (
    <div className="nt-read">
      <article className="nt-sheet">
        <h1>{d.title}</h1>
        <p className="nt-meta">{[d.date, tr('nt_help_readonly')].filter(Boolean).join(' · ')}</p>
        <Rendered>{d.body}</Rendered>
      </article>
    </div>
  )
}

function Todos({ a, tscope, system = false }) {
  const [todos, setTodos] = useState(null)
  const [sort, setSort] = useState([{ k: 'date', dir: -1 }])
  // This table's own columns, at whatever width they were last dragged to —
  // `t:` keeps them apart from the notes table's, which has a `tags` column too.
  const cols = a.colsOf('t:', TODO_COLS)
  const reload = useCallback(() => ask('/todos').then(({ body }) => setTodos(body.todos)).catch((e) => a.setNote(String(e.message || e))), [])   // eslint-disable-line react-hooks/exhaustive-deps
  // Read again whenever the notes are — a note saved may have ticked one.
  useEffect(() => { reload() }, [reload, a.doc])
  // `cut` is how many this tab HAS that a filter is holding back — an empty
  // table that says "write `- [ ] 할 일`" when there are 24 of them behind the
  // 누구의 노트 button is telling the reader the wrong thing to do.
  const { rows, cut } = useMemo(() => {
    const q = (a.query || '').trim().toLowerCase()
    const keep = (TODO_SCOPES.find((x) => x.k === tscope) || TODO_SCOPES[0]).is
    // A todo goes by the note it is in: its own tags say what it is, not whose.
    const shown = new Set((a.doc?.notes || []).map((n) => n.id))
    const mine = (todos || []).filter((t) => isSystemTodo(t) === system).filter(keep)
    const out = mine.filter((t) => shown.has(t.id))
      .filter((t) => !q || [t.text, t.title, ...(t.tags || []), ...peopleOf(t)].filter(Boolean).some((v) => String(v).toLowerCase().includes(q)))
      .sort((x, y) => urgentNow(y) - urgentNow(x) || byKeys(sort, TODO_SORTERS)(x, y))
    return { rows: out, cut: mine.length - out.length }
  }, [todos, a.query, tscope, sort, system, a.doc])
  async function toggle(t) {
    try {
      const { conflict, body } = await ask('/todos', { method: 'PUT',
        body: JSON.stringify({ id: t.id, line: t.line, done: !t.done, text: t.text }) })
      if (conflict) a.setNote(body.detail || tr("nt_note_changed"))
      await a.reload()
    } catch (e) { a.setNote(String(e.message || e)) }
  }
  if (!todos) return <p className="rl-msg">{tr("nt_loading")}</p>
  return (
    <RackTable cols={cols} onDrag={a.drag('t:')} sort={sort} onSort={(k) => setSort((s) => bumpSort(s, k))}>
      {rows.map((t, i) => (
        <RackRow key={`${t.id}:${t.line}`} cols={cols} tone={TONE}
          className={`rl-hit${t.done ? ' rl-done' : ''}${late(t) ? ' nt-late' : ''}`}
          title={tr("nt_todo_hint")}
          onClick={() => toggle(t)}
          onContextMenu={(e) => { e.preventDefault(); a.openItem(t.id) }}
          cell={{
            chk: <input type="checkbox" checked={t.done} aria-label={t.text}
              onChange={() => toggle(t)} onClick={(e) => e.stopPropagation()} />,
            num: i + 1,
            text: <>{urgentNow(t) && <b className="nt-urgent">!!</b>}{untagged(t.text.replace(URGENT_RE, '$1')) || D}</>,
            title: (
              <button type="button" className="rl-lnk"
                onClick={(e) => { e.stopPropagation(); a.openItem(t.id) }}>{t.title}</button>
            ),
            date: t.date || D,
            tags: (t.tags || []).join(' ') || D,
            people: peopleOf(t).join(', ') || D,
            due: t.due || D,
            done: t.doneAt || D,
          }} />
      ))}
      {rows.length === 0 && (
        <p className="rl-msg">{!cut ? tr(system ? "nt_no_system_todos" : "nt_no_todos")
          : tr("nt_todos_find", cut)}</p>
      )}
    </RackTable>
  )
}

// ─── One note ───────────────────────────────────────────────────────────────
/** Only the two things a person writes — and the file keeps a last newline the
 *  editor does not, which is not a change anyone made. Everything else (the
 *  version, the date) comes back from the server on every save and would read
 *  as one. */
const sameNote = (a, b) => a.title === b.title && (a.date || '') === (b.date || '')
  && JSON.stringify(a.fields || {}) === JSON.stringify(b.fields || {})
  && String(a.body || '').trimEnd() === String(b.body || '').trimEnd()
/** `o.merge`: this page is leaving and cannot come back for a 409, so the
 *  server puts the two together itself (main.py put_note). */
/** What a note shows as slides (`![[x.pdf|slides]]`): a PDF only. A pptx or odp is kept as a file;
 *  the portal's tidy counts those still to be made into a PDF (note /api/files/slides). */
const SLIDE_FILE = /\.pdf$/i
const OLD_DECK = /^\s*!\[\[([^\]|\n]+\.pdf)\s*\|\s*slides\s*\]\]\s*$/i
/** Drawn as slides: a note in the slide mode, or a PDF note. */
const isSlides = (n) => (n.fields?.mode === 'slide' || !!pdfOf(n.fields)) && !texNote(n)
const putNote = (id, baseVersion, v, { merge, ...o } = {}) => ask(`/notes/${encodeURIComponent(id)}`, {
  ...o, method: 'PUT',
  body: JSON.stringify({ baseVersion, title: v.title, date: v.date, body: v.body,
    fields: v.fields, ...(merge ? { merge: true } : {}) }),
})

/** The note is read when the tab opens, not from the list — the list carries a
 *  first line, and this needs the file. */
/** ?solo=<id>: one note's editor and nothing else — what another service
 *  opens as a tab of its own (an activity's note, beside the activity). Its
 *  cancel has no list to go back to; a note deleted here says so. */
export function SoloNote({ id: first }) {
  const [id, setId] = useState(first)      // the flow walks it to another note
  useReloadKey()
  useFrameKeys()
  // Opened inside another service, this window is the whole app: what `#` and
  // `+` offer has to be asked for here too, since there is no list to do it.
  useTagChoices()
  useProjectChoices()
  const [said, say] = useState('')
  const [gone, setGone] = useState(false)
  // Framed in another service, close is that service's tab closing (rackClose).
  const closed = () => {
    if (window.parent !== window) window.parent.postMessage({ rackClose: { was: id } }, window.location.origin)
    ask(`/notes/${encodeURIComponent(id)}`).catch(() => setGone(true))
  }
  // Its flow is read from the list here (there is no list beside it); a step
  // is this page showing the other note.
  const [notes, setNotes] = useState(null)
  const reload = useCallback(() => { ask('/notes').then(({ body }) => setNotes(body.notes || [])).catch(() => {}) }, [])
  useEffect(() => { reload() }, [reload])
  const to = (nid, title) => {
    const u = new URL(window.location.href)
    u.searchParams.set('solo', nid)
    // Framed in another service (an activity's note): the tab over there is
    // showing THIS address, and it is the address a refresh draws again. So
    // the tab is told to step with us — otherwise the frame walks on and the
    // tab it lives in stays pointed at the note it was opened with.
    window.history.replaceState(null, '', u)
    if (window.parent !== window) {
      window.parent.postMessage({ rackStep: { was: id, id: nid, label: title, src: u.pathname + u.search,
        day: notes?.find((x) => x.id === nid)?.date } }, window.location.origin)
    }
    carryTools(id, nid)
    setGone(false)
    setId(nid)
  }
  return (
    <div className="rl nt-solo" style={brandStyle()}>
      {gone ? <p className="rl-msg">{tr("nt_deleted")}</p> : (
        <Editor key={id} id={id} say={say} onClosed={closed} onSaved={reload}
          openRecord={window.parent === window ? undefined : (rackOpen) => window.parent.postMessage({ rackOpen }, window.location.origin)}
          flow={notes ? { notes, reload, open: to, step: to } : null}
          onPrint={() => openWindow(`${PORTAL_BASE}/?print=${encodeURIComponent(id)}`)} />
      )}
      {said && <div className="rl-hint nt-solo-note">{said}</div>}
    </div>
  )
}

/** A bookmark ribbon: what the line column is DOING.
 *
 *  Filled, the numbers bookmark: press one and that line is kept. Hollow,
 *  they navigate: press one and the view goes there and leaves nothing
 *  behind. One switch at the head of the column, because a click on a number
 *  had to mean one thing or the other and there was no way to say which. */
const Ribbon = ({ on }) => <KitIcon name="bookmark-simple" size={IC} weight={on ? 'fill' : 'regular'} />

/** A button of the title row: an icon, no box. `on`: it is a switch, and this is where it stands. */
const RowIcon = ({ icon, title, label = title, on, ...rest }) => (
  <button type="button" className={`nt-titlebtn${on ? ' on' : ''}`} title={title} aria-label={label} aria-pressed={on} {...rest}>
    <KitIcon name={icon} size={IC} />
  </button>
)

// ─── the modes ──────────────────────────────────────────────────────────────
/**
 * What a note is being edited AS.
 *
 * A mode is two things at once: how the text is shown, and what the file IS.
 * `format: tex` in the front matter is a fact about the document rather than a
 * way of looking at it, which is why LaTeX stands in the same list instead of
 * in a checkbox somewhere else — picking a mode is picking what you are
 * editing.
 *
 * A mode has a KIND, and the kind is what tools are for (`tools/`): `md` is
 * the two ways of looking at markdown, `tex` is a LaTeX document. The mode
 * does not list its tools — each tool says which kinds it appears for, so a
 * new tool is a file and a line in `tools/index.js`, not an edit here.
 */
const ZOOM = [-3, 12]          // px off the text's size, either way: the −/+ in the bar
const MODES = {
  live: { kind: 'md', label: () => 'MD', paint: true },
  raw: { kind: 'md', label: () => tr("nt_raw") },
  slide: { kind: 'md', label: () => tr("nt_slide"), paint: true },
  tex: { kind: 'tex', label: () => 'LaTeX', hint: () => tr("nt_tex"), format: 'tex' },
  // A file of code (`format: code`, its language `lang:`): CodeArea.jsx,
  // which other services take too. No markdown, so none of md's tools.
  code: { kind: 'code', label: () => 'Code', hint: () => tr("nt_code_hint"), format: 'code' },
}

// `fixed`: a PDF note is slides and only slides — the menu offers that alone.
/** How a markdown note is looked at, and the mode a note is in (a tex or a code one: its format's). */
const viewOf = (n) => (pdfOf(n?.fields) ? 'slide' : MODES[n?.fields?.mode] && !MODES[n.fields.mode].format ? n.fields.mode : 'live')
const modeOf = (n) => (texNote(n) ? 'tex' : String(n?.fields?.format || '').toLowerCase() === 'code' ? 'code' : viewOf(n))
const ModePick = ({ mode, onPick, fixed = false }) => (
  <Select className="rl-in" steady value={mode} aria-label={tr("nt_mode")} onChange={(e) => onPick(e.target.value)}>
    {Object.entries(MODES).filter(([k]) => !fixed || k === 'slide').map(([k, m]) => <option key={k} value={k} title={m.hint?.()}>{m.label()}</option>)}
  </Select>
)

/** Who keeps a note of theirs here: an activity, a conference's task. Only the services this project shares
 *  with (its share set) are asked — another project's records are not this note's. */
const NOTE_OF = [
  { k: 'activities', label: tr('nt_link_activity'), type: 'backlinks', pick: true,
    from: { svc: 'activities', item: 'activities', field: 'note', label: (a) => `${a.start || ''} ${a.name || ''}`.trim() } },
  { k: 'tasks', label: tr('nt_link_task'), type: 'backlinks', from: { svc: 'conference', item: 'tasks', field: 'noteLink', label: 'name' } },
].filter((fl) => (SHARE ? SHARE[fl.from.svc] : linkProject(fl.from.svc)))
const LINK_DEF = { name: 'note', item: { key: 'notes', fields: NOTE_OF }, classes: [] }

/** The bar's links button (racklist links.jsx), as every rack editor's: whose note this is, its tags' projects. */
function NoteLinks({ id, title, linked, onLinked, tags, openRecord, say }) {
  const remote = useRemoteDocs(LINK_DEF)
  const projects = useProjects()
  // An activity that has just made this note is saved after it: asked again when one comes to the page.
  useEffect(() => {
    const again = () => NOTE_OF.forEach(({ from: { svc } }) => forgetRemote(svc, linkProject(svc)))
    window.addEventListener('focus', again)
    const off = onShownAgain(again)
    return () => { window.removeEventListener('focus', again); off() }
  }, [])
  return <RackLinks fields={NOTE_OF} rec={{ id, linked }} me={onLinked && { id, label: title }} patch={(p) => onLinked(p.linked)}
    projects={projects.filter((p) => projectWears(p, tags))}
    ctx={{ def: LINK_DEF, remote, openRecord, say }} />
}

// A next note being made (flow.js): one at a time, whichever editor asked.
let following = false
// Whether this host lets a note take a Google 문서 (backend GDOC_ON), asked once a page.
let gdocAsked
const gdocHere = () => (gdocAsked ||= api('/gdoc').then((r) => (r.ok ? r.json() : {})).then((j) => j?.on === true, () => false))

function Editor({ id, say, onSaved, onClosed, onPrint, takeCaret, onCaret, onOpenNote, onPdf, make, flow: notes, buffers, openRecord }) {
  const [gdocOn, setGdocOn] = useState(false)
  useEffect(() => { gdocHere().then(setGdocOn) }, [])
  // Read before it was asked for (ahead.js), it is drawn at once.
  const [had] = useState(() => takeAhead(id, notes?.notes?.find((x) => x.id === id)?.version))
  const [n, setN] = useState(had)
  const [f, setF] = useState(had)
  const fNow = useRef(null)
  const [deckAsk, setDeckAsk] = useState(null)   // a slide file dropped: { name, resolve } while asking
  const [where, setWhere] = useState(null)   // the folders, once a tool asks
  // Which markdown mode: live (the text with the markdown drawn over it), raw
  // (the text alone) or slide. Written with the note (`mode: raw|slide`, none
  // for live), so it is still that mode after a reload and on the next
  // machine. A tex note is none of these — its mode is the format.
  // A PDF note (`pdf:` in its front matter) is slides and nothing else.
  const pdfName = pdfOf(f?.fields)
  const view = viewOf(f)
  // A slide note: where the renderer cut it, and whether it is being shown.
  const [pages, setPages] = useState([])
  const [showing, setShowing] = useState(null)       // the slide it started on
  // The text a few px larger or smaller (the −/+ in the bar), kept in this
  // browser for every note.
  const [zoom, setZoomRaw] = useState(() => { try { return Number(localStorage.getItem('nt.zoom')) || 0 } catch { return 0 } })
  // The text's real size at step 0 (the kit's --rk-fs), to show the size itself.
  const [fsBase, setFsBase] = useState(0)
  useEffect(() => {
    const el = document.querySelector('.rl') || document.body
    setFsBase(Math.round(parseFloat(getComputedStyle(el).getPropertyValue('--rk-fs'))) || 0)
  }, [])
  const setZoom = (z) => {
    const v = Math.max(ZOOM[0], Math.min(ZOOM[1], z))
    setZoomRaw(v)
    try { localStorage.setItem('nt.zoom', String(v)) } catch { /* private window: this sitting only */ }
  }
  // The unit a review round picks text by (pick.js, #6): word, sentence,
  // paragraph, or the whole note — chosen in the title row while a round is open.
  const [pick, setPickUnit] = useState(null)
  // 원문 보기 (#6, stage 3): a past round's text, shown in place of the editor.
  const [kept, setKept] = useState(null)              // { round, body }
  // vim keys (#9): this browser's, every note's. Turned on and off from the
  // portal's chat (`/vim`, which posts { lilakVim: true|false|'toggle' } to the
  // page) or by the VIM mark in the bar; the portal is told, to dim itself.
  const [vimKeys, setVimRaw] = useState(() => { try { return localStorage.getItem('nt.vim') === '1' } catch { return false } })
  const setVim = (on) => {
    setVimRaw(on)
    try { localStorage.setItem('nt.vim', on ? '1' : '0') } catch { /* this sitting only */ }
  }
  useEffect(() => {
    const msg = (e) => {
      const want = e.data?.lilakVim
      // Only the portal this page is served under (its origin, the frame round it) turns it on or off.
      if (!vimSays(e)) return
      setVimRaw((was) => {
        const on = want === 'toggle' ? !was : !!want
        try { localStorage.setItem('nt.vim', on ? '1' : '0') } catch { /* this sitting only */ }
        return on
      })
    }
    window.addEventListener('message', msg)
    return () => window.removeEventListener('message', msg)
  }, [])
  useEffect(() => { focusOnVim() }, [])
  useEffect(() => {
    document.body.classList.toggle('nt-vim', vimKeys)
    const tell = () => { try { window.parent?.postMessage({ lilakVimOn: vimKeys }, '*') } catch { /* no parent */ } }
    tell()
    return onShownAgain(tell)          // the portal forgot it while another service was up
  }, [vimKeys])
  // The editor over the whole page, the title bar and the list included —
  // everything inside the portal's panel; the portal's own sidebar stays.
  const [wide, setWide] = useState(false)
  // Expanded, the text can be held still (the lock beside expand): a slide
  // shown to a room is not typed into by a stray key. This tab only, nothing
  // written to the note; it holds while expanded.
  const [shut, setShut] = useState(false)
  // Find in this note, in the title row's right end: 0 shut, else bumped on
  // each ⌥F so the box takes the keys again.
  const [finding, setFinding] = useState(0)
  const titleRow = useRef(null)
  useEffect(() => {
    const el = titleRow.current
    if (!el) return undefined
    const on = () => setFinding((k) => k + 1)
    el.addEventListener('rack-find', on)
    return () => el.removeEventListener('rack-find', on)
  })
  useEffect(() => {
    if (!wide) return undefined
    const key = (e) => { if (e.key === 'Escape' && !e.defaultPrevented && !document.fullscreenElement) setWide(false) }
    window.addEventListener('keydown', key)
    return () => window.removeEventListener('keydown', key)
  }, [wide])
  // The title slide's fields, typed on the slide itself (slides.jsx Cover).
  useEffect(() => {
    const el = root.current
    if (!el) return undefined
    const typed = (e) => {
      const { k, v } = e.detail
      setF((st) => {
        if (!st) return st
        const fields = { ...(st.fields || {}) }
        if (v.trim()) fields[k] = v
        else delete fields[k]
        return { ...st, fields }
      })
    }
    el.addEventListener('nt-cover', typed)
    return () => el.removeEventListener('nt-cover', typed)
  }, [!!f])   // eslint-disable-line react-hooks/exhaustive-deps
  // Which tool is open, '' for shut. The toolbox belongs to THIS tab: moving
  // to another takes it away with this editor, and that tab opens and shuts
  // its own. Kept with the rest of where-you-were (scrolled.js).
  const [tab, setTab] = useState(() => placeBack(`${id}:tab`) || '')
  // The note as this tab first had it: what revert (공용, in the toolbox) goes back to.
  const opened = useRef(null)
  useEffect(() => { if (n && !opened.current) opened.current = { title: n.title, date: n.date, body: n.body } }, [n])
  useEffect(() => { placeSave(`${id}:tab`, tab); if (tab) placeSave(`${id}:was`, tab) }, [id, tab])
  // One toolbox at a time: it hangs over the pane next door, so a press in
  // ANOTHER editor's pane (its tab, its text) shuts this one's.
  useEffect(() => {
    if (!tab) return undefined
    const on = (e) => {
      const pane = e.target.closest?.('.rl-epane')
      if (pane && !pane.contains(root.current)) setTab('')
    }
    window.addEventListener('pointerdown', on, true)
    return () => window.removeEventListener('pointerdown', on, true)
  }, [tab])
  // What the toolbox hangs off: this editor's own box. It is drawn OVER the
  // pane next door, not inside this one, so it measures rather than flows.
  const root = useRef(null)
  // How far the toolbox pushes the editor over, when it had nowhere beside
  // the pane to stand (a full-width tab). 0 the rest of the time — covering
  // the list is free, covering the text is not.
  const [push, setPush] = useState(0)
  // The editor itself, for `edit` below: a tool changes the document through
  // that and never touches CodeMirror.
  const cm = useRef(null)
  /** What a tool may do to the DOCUMENT, and the whole of it. Each call is one
   *  transaction, so one undo takes it back — a tool is not allowed to leave a
   *  mess that takes five presses to clear. */
  const edit = useMemo(() => {
    const now = () => cm.current
    return {
      /** At the caret, replacing what is selected. */
      put(text) {
        const v = now()
        if (!v) return
        const r = v.state.selection.main
        v.dispatch({ changes: { from: r.from, to: r.to, insert: text },
          selection: { anchor: r.from + text.length }, scrollIntoView: true })
        v.focus()
      },
      /** Text after `anchor`, where it last appears (recorder.js) — not at the
       *  caret, which has gone wherever the user went meanwhile, and which is
       *  left where it is. No anchor: at the caret. */
      after(anchor, text) {
        const v = now()
        if (!v) {
          // No editor to write in — the reading sheet is up, or the editor is
          // being rebuilt: into the note's text itself, which the editor shows
          // when it is back. Said and not written, it was simply lost.
          // `false`: not even the note is here yet, and the recorder sends it
          // to the server instead.
          if (!live.current?.f) return false
          setF((st) => {
            if (!st) return st
            const at = placeAt(st.body, anchor)
            const to = at < 0 ? st.body.length : at
            return { ...st, body: st.body.slice(0, to) + text + st.body.slice(to) }
          })
          return true
        }
        const at = placeAt(v.state.doc.toString(), anchor)
        if (at >= 0) { v.dispatch({ changes: { from: at, insert: text } }); return true }
        // At the caret, and beside what is selected, not instead of it: the
        // first words arrive seconds after record was pressed, and whatever
        // had been selected by then was replaced by them.
        const r = v.state.selection.main
        v.dispatch({ changes: { from: r.head, insert: text }, ...(r.empty ? { selection: { anchor: r.head + text.length } } : {}) })
        return true
      },
      /** Something that is a LINE and not a word — a picture, a file. It goes
       *  on a line of its own under the caret's, and the caret goes PAST it.
       *
       *  `put` would drop it wherever the caret happens to be, and the caret
       *  in a live note is often inside the markup of a picture already there
       *  (`![[a.png]]`), which the new name then cuts in half: both pictures
       *  gone, and the only sign of it a line of text where one of them was.
       *  Left ON the new line it would be no better — the caret's line is
       *  drawn as the markup it IS, so the picture would not appear until you
       *  pressed an arrow key. And a selection is left alone: pressing a
       *  picture in the files tool is not an edit to whatever is selected. */
      block(text) {
        const v = now()
        if (!v) return
        const line = v.state.doc.lineAt(v.state.selection.main.head)
        const insert = (line.text.trim() ? '\n' : '') + (text.endsWith('\n') ? text : `${text}\n`)
        v.dispatch({ changes: { from: line.to, insert },
          selection: { anchor: line.to + insert.length }, scrollIntoView: true })
        v.focus()
      },
      /** Round what is selected — `**` and `**`, `\\textbf{` and `}`. The same
       *  function ⌘B is bound to (liveedit.js), so they cannot disagree. */
      wrap(before, after = before) {
        const v = now()
        if (!v) return
        wrapSel(v, before, after)
        v.focus()
      },
      /** Over the lines the selection touches: return the line as it should
       *  be, or anything else to leave it alone. */
      lines(fn) {
        const v = now()
        if (!v) return
        const r = v.state.selection.main
        const changes = []
        for (let n = v.state.doc.lineAt(r.from).number; n <= v.state.doc.lineAt(r.to).number; n += 1) {
          const line = v.state.doc.line(n)
          const next = fn(line.text, n)
          if (typeof next === 'string' && next !== line.text) {
            changes.push({ from: line.from, to: line.to, insert: next })
          }
        }
        if (changes.length) v.dispatch({ changes })
        v.focus()
      },
      /** What is selected, made into something else in one change — the
       *  lines of a list inside their `\\begin{itemize}`. One undo. */
      swap(fn) {
        const v = now()
        if (!v) return
        const r = v.state.selection.main
        const next = fn(v.state.sliceDoc(r.from, r.to))
        if (typeof next !== 'string') return
        v.dispatch({ changes: { from: r.from, to: r.to, insert: next }, selection: { anchor: r.from + next.length }, scrollIntoView: true })
        v.focus()
      },
      at: () => { const v = now(); return v ? v.state.doc.lineAt(v.state.selection.main.head).number : 0 },
      /** What is selected: { from, to, text } (a review round's tool asks). */
      sel: () => { const v = now(); if (!v) return null; const r = v.state.selection.main; return { from: r.from, to: r.to, text: v.state.sliceDoc(r.from, r.to) } },
      text: () => now()?.state.doc.toString() ?? '',
    }
  }, [])
  // The microphone is the service's (recorder.js): this editor is its way into
  // this note while the note is open here.
  const recording = useRecording()
  useEffect(() => attach(id, edit), [id, edit])
  useEffect(() => { setSay(say) }, [say])
  // What is in the note's folder, for the files tab (`/api/files`).
  const [files, setFiles] = useState(null)
  // Lines bookmarked in this note, and the line last typed in (pins.js). Both
  // are read from the store rather than kept only here, because the editor is
  // built again every time the pane moves and the bookmarks are not.
  const [pins, setPins] = useState(() => pinned(id))
  const [last, setLast] = useState(() => lastEdit(id))
  // The line the caret is on while the slides are typed in (0: elsewhere).
  const [caretLn, setCaretLn] = useState(0)
  // Where a bookmark button is sending the editor: the line, and a nonce so
  // that pressing the same one twice goes there twice.
  const [go, setGo] = useState(null)
  // How wide the gutter's numbers are, so the title bar can carry the column
  // up to itself and have it line up. Told only when it changes (SourceArea).
  const [gut, setGut] = useState(0)
  // The note as it READS, in place of the editor. A markdown note's one
  // other way of being looked at — the 공용 tool holds the switch, because
  // that is where the note itself is described.
  const [read, setRead] = useState(() => !!placeBack(`${id}:sheet`))
  useEffect(() => { placeSave(`${id}:sheet`, read) }, [id, read])
  // Are this note's `%` lines folded (comments.js)? Kept with the rest of
  // where-you-were: a pane moving sideways is no reason to unfold them.
  const [fold, setFold] = useState(() => !!placeBack(`${id}:fold`))
  useEffect(() => { placeSave(`${id}:fold`, fold) }, [id, fold])
  // What a click on a line number does: leave a bookmark, or go there. Kept
  // with the rest of where-you-were (scrolled.js) — it is a way of working,
  // and the pane moving sideways is no reason to put the pen down.
  const [marking, setMarking] = useState(() => !!placeBack(`${id}:mark`))
  useEffect(() => { placeSave(`${id}:mark`, marking) }, [id, marking])
  // The line typed into the jump bar's box, digits only.
  const [num, setNum] = useState('')
  // The line this editor opens at — read ONCE, when the tab opens, because it
  // is about arriving rather than about the list as it stands.
  const openAt = useRef(marksOf(id).at(-1) || 0).current
  // What the fold shows and what the gutter marks: the bookmarks, or — until
  // there is one — the line last edited, held as a bookmark the note made.
  const marks = pins.length ? pins : [last].filter(Boolean)
  const gutter = useMemo(() => ({ lines: marks, tmp: !pins.length }), [marks.join(), pins.length])   // eslint-disable-line react-hooks/exhaustive-deps

  const orig = useRef(null)                  // how the tab found it — revert
  // `format: tex` in the front matter: this note is a LaTeX document, not
  // markdown. The backend keeps unknown front-matter keys as they are, so the
  // flag costs nothing there — the editor reads it and changes language, and
  // the note's files get a folder of their own (`files/<id>/`), because LaTeX
  // names a plain `fig1.pdf` that the compile copies next to main.tex.
  const tex = texNote(f)
  const code = String(f?.fields?.format || '').toLowerCase() === 'code'
  // The mode this note is in, and what it can do (MODES above). A tex or a
  // code note is in its format's mode whatever `view` says; a markdown note
  // is in the one it is being looked at in.
  const mode = modeOf(f)
  const can = MODES[mode] || MODES.live
  const isDeck = view === 'slide' && !tex && !code
  const deckH = slideH(f?.fields?.ratio)
  // A PDF note's pages (slides after its text's) and how many there are, asked once.
  const isPdf = isDeck && !!pdfName
  // No title slide: a PDF note, or one whose slides are its own (`cover: false`, a Google 슬라이드's)
  const bare = isPdf || (isDeck && f?.fields?.cover === false)
  const pdfSrc = isPdf ? fileSrc(pdfName, id) : ''
  const [pdfN, setPdfN] = useState(0)
  useEffect(() => {
    setPdfN(0)
    if (pdfSrc) pdfDoc(pdfSrc).then((d) => setPdfN(d.numPages), () => say(tr("nt_deck_failed")))
  }, [pdfSrc])   // eslint-disable-line react-hooks/exhaustive-deps
  const pdfDeck = useMemo(() => (pdfSrc && pdfN ? { src: pdfSrc, n: pdfN } : null), [pdfSrc, pdfN])
  // A note made before PDF notes (2026-12-08 to 12-10) shows its PDF by a line,
  // `![[talk.pdf|slides]]`: opened, it becomes a PDF note — the line goes, `pdf:` comes.
  const moved = useRef('')
  useEffect(() => {
    if (!f || tex || pdfName || moved.current === id) return
    const lines = f.body.split('\n')
    const at = lines.findIndex((l) => OLD_DECK.test(l))
    if (at < 0) return
    moved.current = id
    const name = OLD_DECK.exec(lines[at])[1].trim()
    pdfRatio(fileSrc(name, id)).then((ratio) => setF((s) => {
      const ls = s.body.split('\n')
      const i = ls.findIndex((l) => OLD_DECK.test(l))
      if (i >= 0) ls.splice(i, 1)
      return { ...s, body: ls.join('\n'), fields: { ...(s.fields || {}), pdf: name, ratio } }
    }), () => {})
  }, [id, !!f])   // eslint-disable-line react-hooks/exhaustive-deps
  // A PDF note has no title slide: slide 0 is its text's first (pages[1]), or its PDF's first page.
  const textN = bare ? Math.max(0, pages.length - 1) : pages.length
  const slideN = bare ? textN + (isPdf ? pdfN : 0) : pages.length
  // Which slide a line is on, and going to one: to the top of the box.
  const slideOf = (ln) => {
    const at = pages.reduce((a, p, i) => (i && p.from <= ln ? i : a), 0)
    return bare ? Math.max(0, at - 1) : at
  }
  const toSlide = (i, quiet = false) => {
    const n = Math.max(0, Math.min(slideN - 1, i))
    if (isPdf && n >= textN) { setGo({ line: 1, pdf: n + 1, quiet: true, n: Date.now() }); return n }
    const pi = bare ? n + 1 : n
    const p = pages[pi]
    if (p) setGo({ line: pi ? p.from : 1, flush: gapBefore(pages, pi), slide: pi, quiet, n: Date.now() })
    return n
  }
  // `<<` `>>`: from the slide in front of you, or the one still being glided
  // to when the button is pressed again in the middle of the glide.
  const heading = useRef({ at: 0, until: 0 })
  const stepSlide = (by) => {
    const from = Date.now() < heading.current.until ? heading.current.at : viewing()
    heading.current = { at: toSlide(from + by, true), until: Date.now() + 400 }
  }
  // Expanded and locked (the lock beside expand), a deck is being shown:
  // ← → (and PageUp/PageDown) go a slide back and on.
  const stepRef = useRef(stepSlide)
  stepRef.current = stepSlide
  const turning = wide && shut && isDeck
  useEffect(() => {
    if (!turning) return undefined
    const key = (e) => {
      if (e.metaKey || e.ctrlKey || e.altKey || e.defaultPrevented) return
      const by = { ArrowRight: 1, PageDown: 1, ArrowLeft: -1, PageUp: -1 }[e.key]
      const t = e.target
      if (!by || (t !== document.body && !root.current?.contains(t)) || t.closest?.('input, textarea, select')) return
      e.preventDefault()
      stepRef.current(by)
    }
    window.addEventListener('keydown', key)
    return () => window.removeEventListener('keydown', key)
  }, [turning])
  // The slide in front of you: the caret's if you are typing and it is on
  // screen, or else the one at the top of the box.
  const viewing = () => {
    const v = cm.current
    if (!v) return 0
    const { head } = v.state.selection.main
    const at = v.coordsAtPos(head)
    const box = v.scrollDOM.getBoundingClientRect()
    const pos = v.hasFocus && at && at.top >= box.top && at.bottom <= box.bottom ? head : v.lineBlockAtHeight(v.scrollDOM.scrollTop + 8).to
    // Down among a PDF note's pages: the last one whose top is above a third of the box.
    if (isPdf) {
      const past = [...v.dom.querySelectorAll('.nt-pdf-slide')].filter((el) => el.getBoundingClientRect().top <= box.top + box.height / 3)
      if (past.length) return Number(past[past.length - 1].dataset.slide) - 1
    }
    return slideOf(v.state.doc.lineAt(pos).number)
  }
  const startShow = () => { enterFull(); setShowing(viewing()) }
  const [errs, setErrs] = useState(null)      // what stopped the last compile
  const [busy, setBusy] = useState(false)
  // When this note's PDF was made (nanoseconds, the backend's `_pdf_at`), or
  // '' for none. It says both things worth knowing: whether there is a PDF to
  // open, and whether it is still this note — its stamp against the note
  // file's own (`version`). It comes from the SERVER rather than from what
  // this tab remembers, because opening the PDF beside the text replaces this
  // editor in its pane: coming back builds a new one, which remembers nothing.
  const [pdfAt, setPdfAt] = useState('')
  // What the last zip import brought in, shown once and dismissed. Not stored
  // on the note: it describes an act, not the document.
  const [imp, setImp] = useState(null)
  // The cite keys this note's own .bib defines — what a `\cite{}` will
  // actually resolve when it compiles. reference_manager's library is the
  // other half of the menu, and the two are not the same thing: a key only
  // the library has will still come out of the PDF as a `?`.
  const [bib, setBib] = useState([])
  // The record made from this note just now: `useReferences` read the library
  // once, so without this the paper you have just created still reads as a
  // key that names nothing.
  const [made, setMade] = useState(null)
  // What a `.bib 맞추기` would write, worked out and SHOWN before it writes:
  // the file it would land on already holds someone's bibliography, and the
  // keys reference_manager has never heard of are the ones worth seeing.
  const [plan, setPlan] = useState(null)
  const [lib, setLib] = useState(null)       // reference_manager's document: null not asked, false no answer
  // Which paper this document IS — reference_manager's record, named by the
  // cite key, which is both what `\cite{…}` writes and what reads as a word
  // in the file. The key is stored; the record behind it is looked up, so a
  // key that names nothing simply has nothing to open.
  const references = useReferences()
  // Asked again after an import, which is what brings a .bib in.
  useEffect(() => {
    if (!tex) { setBib([]); return }
    ask(`/bib/${encodeURIComponent(id)}`).then(({ body }) => setBib(body.keys || [])).catch(() => setBib([]))
  }, [id, tex, imp])   // eslint-disable-line react-hooks/exhaustive-deps
  // The menu is the editor module's, not a prop: the same shape the tag and
  // project menus use. The bib's keys are marked, so they can be offered first
  // and checked against the body.
  useEffect(() => setCiteChoices(!tex ? [] : [
    ...bib.map((c) => ({ ...c, bib: true })),
    ...references.filter((r) => !bib.some((c) => c.key === r.citeKey))
      .map((r) => ({ key: r.citeKey, title: r.title, bib: false })),
  ]), [tex, bib, references])
  const pdfUrl = (frame) => `${PORTAL_BASE}/api/pdf/${encodeURIComponent(id)}?v=${pdfAt}`
    // No toolbar inside our own tab — the pane is small and the browser's bar
    // is half of it. A browser tab gets the whole viewer, which is the point
    // of opening one.
    + (frame ? '#toolbar=0&navpanes=0' : '')
  // The folders (공용 names them). Asked once per note — `whereIs` answers
  // every tab of it from the same promise.
  useEffect(() => { whereIs(id).then(setWhere) }, [id])
  /** What is in the note's folder. Asked when the tab opens and after
   *  anything puts a file there — an import, an upload, a generated .bib. */
  // `null` not asked yet · `false` asked and could not be read · [] the folder
  // is empty. The three are different things and the tool says so — read as
  // "empty", a folder that failed had the note pointing at files that are not
  // there, which was a lie about the note. (A backend too old for /api/files
  // answers 200 with the SPA's own HTML, which is how this was found.)
  const seeFiles = useCallback(() => {
    ask(`/files${noteQ(id)}`).then(({ body }) => setFiles(body.files || []))
      .catch(() => setFiles(false))
  }, [id, tex])
  useEffect(() => { seeFiles() }, [seeFiles, imp])
  const live = useRef({})                    // the latest, for the last save
  const titleRef = useRef(null)
  live.current = { f, n }
  // What the last good save SENT. The server may spell it differently (a title
  // trimmed, an empty field dropped, blank lines taken off the top), and a note
  // compared with the server's copy alone was then "unsaved" for ever: a save
  // every 0.8 s for as long as the tab stood open.
  const sent = useRef(null)
  const saved = (v, disk) => sameNote(v, disk) || (!!sent.current && sameNote(v, sent.current))
  const saving = useRef(null)                // the save that is out, if one is
  useEffect(() => {
    let alive = true
    // A note compiled in an earlier sitting still has its PDF.
    const show = (body) => { setN(body); setF(body); setPdfAt(body.pdf_at || '') }
    // The note as it is now, unless something typed here is not saved yet.
    const again = () => readNote(id).then((body) => {
      const { f: cur, n: disk } = live.current
      if (!alive || saving.current || !cur || !disk || body.version === disk.version || !saved(cur, disk)) return false
      show(body)
      return body
    })
    if (had) {
      orig.current = had
      setPdfAt(had.pdf_at || '')
      again().then((body) => { if (body) orig.current = body }).catch((e) => say(String(e.message || e)))
    } else {
      readNote(id).then((body) => { if (alive) { show(body); orig.current = body } })
        .catch((e) => say(String(e.message || e)))
    }
    // Kept behind another service and back.
    const off = onShownAgain(() => again().catch(() => {}))
    return () => { alive = false; off() }
  }, [id])   // eslint-disable-line react-hooks/exhaustive-deps

  // The note saves itself a moment after you stop typing. A keystroke is not a
  // decision worth confirming, and a note that is only on screen is a note you
  // can lose; what you can still undo is the whole sitting, with revert.
  useEffect(() => {
    if (!f || !n || saved(f, n)) return
    const t = setTimeout(() => { saveNote() }, 800)
    return () => clearTimeout(t)
  }, [f, n])   // eslint-disable-line react-hooks/exhaustive-deps

  // Closing the tab inside that moment must not drop the last sentence — nor
  // reloading the page, which unmounts nothing, so `pagehide` sends it too.
  // ponytail: keepalive caps the body at 64 KB; a longer note left within the
  // 0.8 s keeps only what the last autosave wrote.
  useEffect(() => {
    const flush = (o) => {
      const { f: cur, n: disk } = live.current
      if (!cur || !disk || saved(cur, disk)) return null
      // Changed elsewhere meanwhile: put together and sent once more, as
      // saveNote does — the tab is gone, so there is nobody left to ask.
      return putNote(id, disk.version, cur, o).then(({ conflict, body }) => {
        if (!conflict) return null
        const { note } = rebase(disk, cur, body.current)
        return sameNote(note, body.current) ? null : putNote(id, body.current.version, note, o)
      })
    }
    const leave = () => { flush({ keepalive: true, merge: true })?.catch(() => {}) }
    window.addEventListener('pagehide', leave)
    return () => {
      window.removeEventListener('pagehide', leave)
      flush()?.then(() => onSaved?.()).catch(() => {})
    }
  }, [id])   // eslint-disable-line react-hooks/exhaustive-deps
  // A note just opened: the caret goes to its title. A name the app chose is
  // selected (type over it); one a person wrote is left alone, caret at the
  // end. In an EFFECT, not in the fetch's `then`: the field does not exist
  // until React has drawn the loaded note, and a focus aimed at a ref that is
  // still null is a focus that silently does not happen.
  const tookCaret = useRef(false)
  useEffect(() => {
    // Once. `n` changes again at the first autosave, while `takeCaret` is still
    // what the list said when it drew this tab — and the caret was pulled out
    // of the sentence being written, back up to the title.
    if (!takeCaret || !n || tookCaret.current) return
    const el = titleRef.current
    if (!el) return
    tookCaret.current = true
    el.focus()
    // Untitled in this language, or in Korean (notes made before English existed).
    if (n.title === tr("nt_untitled") || n.title === '제목 없음') el.select()
    else el.setSelectionRange(el.value.length, el.value.length)
    onCaret?.()
  }, [takeCaret, n])   // eslint-disable-line react-hooks/exhaustive-deps

  // ⌘S saves the note you are in, wherever the caret is. ABOVE the early
  // return: a hook that only runs once the note has loaded is a hook the first
  // render did not have, and React drops the whole tree over it (#310) — which
  // is a blank pane, not a missing shortcut.
  useRackKeys({ onSave: () => { if (f && n) saveNote() } })

  // vim's ex commands (vimex.js, #9), typed in this editor: what each does is
  // `exDo`, set below the return with this render's save and close.
  const exDo = useRef(null)
  useEffect(() => {
    defineNoteEx()
    const el = root.current
    if (!el) return undefined
    const on = (e) => exDo.current?.(e.detail)
    el.addEventListener('nt-ex', on)
    return () => el.removeEventListener('nt-ex', on)
  }, [!!f])   // eslint-disable-line react-hooks/exhaustive-deps
  // Come to by :bn / :b — the keys go on into this note's text.
  useEffect(() => {
    if (n && VIM_FOCUS.delete(id)) requestAnimationFrame(() => (cm.current || root.current?.querySelector('.cm-content'))?.focus())
  }, [!!n])   // eslint-disable-line react-hooks/exhaustive-deps

  // ── the bar, there before the note is ─────────────────────────────────────
  // What it says — the mode, the links, where in its flow — is in the list already, so a step along the flow
  // never takes it away (it used to wait for the note, and the press after the next had nothing to press).
  const items = notes?.notes ? flowItems(notes.notes, f && { id, ...f }) : null
  const steps = items && noteSteps(items, id)
  const titleOf = (s) => items?.find((x) => x.id === s?.id)?.title || ''
  const stepTo = (s, dir) => (
    <button type="button" className="rl-btn rl-key nt-sym" disabled={!s} title={s ? `${titleOf(s)} · ${s.day}` : ''}
      {...press(() => notes.step(s.id, titleOf(s)))}><Ico name={dir < 0 ? 'caret-left' : 'caret-right'} /></button>
  )
  /* The note before and after this one in its flow. It walks the
     TAB to another note rather than doing anything to the note in hand,
     so it stands after close rather than among that note's own buttons. */
  const flowKeys = steps ? (<>
    {stepTo(steps.prev, -1)}
    <span className="rl-hint" title={tr('nt_flow_at')}>{steps.at}/{steps.total}</span>
    {stepTo(steps.next, 1)}
  </>) : null
  // The two it steps to are read once this one is shown.
  const near = [steps?.prev?.id, steps?.next?.id].filter(Boolean).join('\n')
  useEffect(() => {
    if (n && near) near.split('\n').forEach((x) => readAhead(x, notes.notes.find((y) => y.id === x)?.version))
  }, [!!n, near])   // eslint-disable-line react-hooks/exhaustive-deps
  // The text's size, a step at a time — this browser's, every note's (#12).
  const zoomKeys = (
    <span className="nt-zoom">
      <button type="button" className="rl-btn rl-key nt-sym" title={tr("nt_zoom_out")} disabled={zoom <= ZOOM[0]} {...press(() => setZoom(zoom - 1))}><Ico name="minus" /></button>
      <button type="button" className="rl-btn" title={tr("nt_zoom_reset")} aria-label={`${tr("nt_zoom_reset")} (${fsBase ? `${fsBase + zoom}px` : zoom})`} disabled={zoom === 0} {...press(() => setZoom(0))}><span className="nt-zoom-aa" aria-hidden="true"><small>A</small>A</span>
        <span className="nt-zoom-n" aria-hidden="true">{fsBase ? fsBase + zoom : zoom}</span></button>
      <button type="button" className="rl-btn rl-key nt-sym" title={tr("nt_zoom_in")} disabled={zoom >= ZOOM[1]} {...press(() => setZoom(zoom + 1))}><Ico name="plus" /></button>
    </span>
  )

  // ↑ EVERY hook belongs above this line: the note is read after the editor is
  // first drawn, so this return happens on the first render and React counts
  // the hooks it saw. A useState added below it is a blank screen.
  if (!f || !n) {
    const g = notes?.notes?.find((x) => x.id === id)
    return (
      <div className="nt-edit">
        <RackActions key={id} onClose={() => onClosed?.(id)} onDelete={() => {}} after={flowKeys}
          tool={{ on: !!tab, onPress: () => setTab(tab ? '' : (placeBack(`${id}:was`) || '')), title: tr('nt_manage_hint') }}
          extra={g && <>
            <ModePick mode={modeOf(g)} fixed={!!pdfOf(g.fields)} onPick={() => {}} />
            <NoteLinks id={id} title={g.title} linked={g.fields?.linked} tags={g.tags || []} openRecord={openRecord} say={say} />
            {zoomKeys}
          </>} />
        <p className="rl-msg">{tr("nt_loading")}</p>
      </div>
    )
  }
  const dirty = !saved(f, n)
  exDo.current = async ({ cmd, arg }) => {
    const tabs = buffers?.list() || []
    const at = tabs.findIndex((t) => t.id === buffers?.me)
    // Closed, the keys go on in whatever this pane shows next.
    const pane = root.current?.closest('.rl-epane')
    const after = () => setTimeout(() => (pane?.isConnected ? pane : document).querySelector('.cm-content')?.focus(), 300)
    const close = async () => { if (dirty) await saveNote(); onClosed?.(id); after() }
    if (cmd === 'write') { await saveNote(); say(tr('nt_vim_saved')) }
    else if (cmd === 'quit' || cmd === 'bdelete') await close()
    else if (cmd === 'wq' || cmd === 'xit') { await saveNote(); onClosed?.(id); after() }
    else if (cmd === 'bnext' || cmd === 'bprevious') {
      if (tabs.length < 2 || at < 0) { say(tr('nt_vim_one_tab')); return }
      if (dirty) await saveNote()
      buffers.go(tabs[(at + (cmd === 'bnext' ? 1 : tabs.length - 1)) % tabs.length])
    } else if (cmd === 'ls') {
      say(tabs.length ? tabs.map((t, i) => `${i + 1}${i === at ? '%' : ''} ${t.label || t.id}`).join('   ') : tr('nt_vim_one_tab'))
    } else if (cmd === 'buffer') {
      const i = arg ? bufferAt(tabs, arg) : -1
      if (i < 0) say(tr('nt_vim_no_tab', arg))
      else if (i !== at) { if (dirty) await saveNote(); buffers.go(tabs[i]) }
    } else if (cmd === 'edit') {
      if (!arg) say(tr('nt_vim_edit_what'))
      else if (onOpenNote) {
        const k = arg.toLowerCase()
        const to = (notes?.notes || []).find((x) => x.id.toLowerCase() === k || (x.title || '').toLowerCase() === k)
        if (to) VIM_FOCUS.add(to.id)
        onOpenNote(arg)
      }
      else say(tr('nt_vim_no_tabs_here'))
    }
  }
  // Locked against editing (the 잠금 in 공용, backend lock_note).
  const locked = !!f?.fields?.readonly
  // A review round open (#6): the text held still for it, as a lock holds it —
  // but text can still be picked, to say something about it.
  const round = f?.fields?.review_round || null
  const held = locked || !!round || (wide && shut)
  // Where the round's open reviews stand in the text, for the editor to mark.
  // (Worked out here, not in a hook: this is below the loading return.)
  const rmarks = reviewMarks(f.body, f.fields?.reviews, round)
  // How many lines there are, for `맨 뒤` and for the box: a line nobody has
  // is not a place, so every jump is clamped to the document.
  const lines = f.body.split('\n').length
  const jump = (ln) => ln >= 1 && setGo({ line: Math.min(ln, lines), n: Date.now() })
  // Nothing has changed since the PDF was made: compiling again would spend
  // ten seconds writing the same file. Both stamps are nanoseconds, past what
  // a number holds exactly.
  const asPdf = !dirty && !!pdfAt && BigInt(pdfAt) > BigInt(n.version || 0)
  // Tags live in the BODY now (#태그), so this is what the note will carry the
  // moment it is saved — shown rather than edited.
  const tags = bodyTags(f.body)
  // A zip REPLACES the body, so it is only offered where there is nothing to
  // lose: a tex note still empty. That one rule makes dropping a zip safe too
  // — the dangerous case cannot be reached by accident — and re-importing
  // means clearing the note first, which is the same decision said out loud.
  const empty = !f.body.trim()
  // A slide PDF dropped in the text. On a new, empty note it
  // becomes that note: the title is the file's name and the body shows it as
  // slides. In a note with words already it asks first, then makes a slide
  // note of its own and leaves a link to it here — or just links the file.
  // The editor holds the `onFiles` it was built with: what the note is NOW is read from a ref.
  fNow.current = f
  const slideDrop = async (file) => {
    const stem = file.name.replace(/\.[^.]+$/, '')
    const cur = fNow.current
    try {
      if (!cur.body.trim() && [tr("nt_untitled"), '제목 없음', 'Untitled', ''].includes((cur.title || '').trim())) {
        say(tr("nt_deck_making", file.name))
        const name = await putFile(file, id)
        seeFiles()
        // The note becomes the PDF's: its pages are its slides, at the PDF's own size.
        const ratio = await pdfRatio(fileSrc(name, id))
        setF((s) => ({ ...s, title: stem, fields: { ...(s.fields || {}), pdf: name, ratio } }))
        say('')
        return null
      }
      const yes = await new Promise((resolve) => setDeckAsk({ name: file.name, resolve }))
      setDeckAsk(null)
      if (!yes) {
        const name = await putFile(file, id)
        seeFiles()
        return name
      }
      say(tr("nt_deck_making", file.name))
      const { body } = await ask('/notes', { method: 'POST', body: JSON.stringify({ title: stem }) })
      const name = await putFile(file, body.id)
      const ratio = await pdfRatio(fileSrc(name, body.id))
      await putNote(body.id, body.version, { ...body, fields: { ...(body.fields || {}), pdf: name, ratio } })
      say('')
      notes?.reload?.()
      return { text: `[[${body.id}|${stem}]]\n` }
    } catch (e) { setDeckAsk(null); say(String(e.message || e)); return null }
  }
  const refKey = String(f.fields?.reference || '').trim()
  const ref = !refKey ? null
    : references.find((r) => r.citeKey === refKey) || (made?.citeKey === refKey ? made : null)
  // Keys the body cites that this note's bib does not define: each one is a
  // `?` in the PDF. Checked only when there IS a bib — a note without one
  // has nothing to be measured against, not a hundred mistakes.
  const missing = !tex || !bib.length ? [] : citeMap(f.body, bib).loose.map((c) => c.key)
  // What a shut panel still has to say. A compile that failed and a `\cite{}`
  // nothing answers are both things worth knowing while writing, and both now
  // live inside a tab — so the button wears a dot and its title says why.
  const flag = [
    errs?.length ? tr("nt_flag_errs", errs.length) : '',
    missing.length ? tr("nt_flag_cites", missing.length) : '',
  ].filter(Boolean)


  /** This manuscript, as a paper in reference_manager. The key is the one
   *  typed in the cite box — not a key rule worked out here, because the rule
   *  is reference_manager's and a second opinion about cite keys is how two
   *  records of one paper happen. */
  async function makeRef() {
    setBusy(true)
    try {
      const { ref: made, had } = await addReference({
        citeKey: refKey, title: f.title || '', type: 'paper',
        year: String(f.date || '').slice(0, 4), note: tr("nt_ref_from_note"),
      })
      // `useReferences` asked once and cached; this one is known here until
      // the next load, so the link opens without a reload.
      setMade(made)
      say(had ? tr("nt_ref_had", made.citeKey) : tr("nt_ref_made", made.citeKey))
    } catch (e) {
      say(String(e.message || e) === 'reference_manager' ? tr("nt_ref_no_svc") : String(e.message || e))
    } finally { setBusy(false) }
  }

  /** The .bib this note needs, out of reference_manager.
   *
   *  Two sources, and their union: every key the BODY cites — which is what
   *  has to resolve for the PDF not to print a `?` — and the reference list of
   *  the paper this note IS, if it has one, which is the bookkeeping the
   *  library keeps. An entry that is in the file but never cited costs
   *  nothing; bibtex prints what is cited. */
  async function planBib() {
    setBusy(true)
    try {
      const doc = await referenceDoc()
      if (!doc) { say(tr("nt_ref_no_svc")); return }
      const want = new Set(citedIn(f.body).map((c) => c.key))
      const key = (r) => String(r?.citeKey || '').trim()
      const mine = refKey ? (doc.references || []).find((r) => key(r) === refKey) : null
      for (const c of mine?.cites || []) {
        const r = c?.ref && (doc.references || []).find((x) => x.id === c.ref)
        if (key(r)) want.add(key(r))
      }
      const have = (doc.references || []).filter((r) => want.has(key(r)))
      setPlan({
        doc, have, name: `${bibName(f.body)}.bib`, cited: mine ? (mine.cites || []).length : 0,
        gone: [...want].filter((k) => !have.some((r) => key(r) === k)),
      })
    } catch (e) { say(String(e.message || e)) } finally { setBusy(false) }
  }

  /** reference_manager's records, whole — the bib tool searches them by
   *  author and year, which the list every note loads (`useReferences`: key
   *  and title) does not carry. Asked when that tool is opened, and again
   *  when it asks. */
  async function seeLib() {
    try { setLib((await referenceDoc()) || false) } catch { setLib(false) }
  }
  /** One paper of the library written into this note's `.bib`, at its end —
   *  what is in the file stays (a co-author's entries the library has never
   *  heard of are not this button's to drop; `.bib 맞추기` is the one that
   *  rewrites the file, and it shows its plan first). */
  async function addToBib(key) {
    setBusy(true)
    try {
      const doc = lib || await referenceDoc()
      const r = (doc?.references || []).find((x) => String(x.citeKey || '').trim() === key)
      if (!r) { say(tr("nt_ref_unknown")); return }
      const name = `${bibName(f.body)}.bib`
      const had = await fetch(fileSrc(name, id), { headers: authHeaders() }).then((x) => (x.ok ? x.text() : '')).catch(() => '')
      const text = (had.trim() ? `${had.replace(/\s+$/, '')}\n\n` : '') + bibText(doc, [r])
      await putFile(new File([text], name, { type: 'text/plain' }), id, true)
      if (tab === 'files') seeFiles()
      const { body } = await ask(`/bib/${encodeURIComponent(id)}`)
      setBib(body.keys || [])
      say(tr("nt_bib_added", key, name))
    } catch (e) { say(String(e.message || e)) } finally { setBusy(false) }
  }

  async function writeBib() {
    setBusy(true)
    try {
      const text = bibText(plan.doc, plan.have)
      await putFile(new File([text], plan.name, { type: 'text/plain' }), id, true)
      setPlan(null)
      if (tab === 'files') seeFiles()
      const { body } = await ask(`/bib/${encodeURIComponent(id)}`)
      setBib(body.keys || [])     // so the missing-cite line answers at once
      say(tr("nt_bib_written", plan.name, plan.have.length))
    } catch (e) { say(String(e.message || e)) } finally { setBusy(false) }
  }
  /** One save at a time: two on the same version are a conflict with oneself.
   *  A failed one says so — it used to be an unhandled rejection and silence. */
  async function saveNote() {
    while (saving.current) await saving.current.catch(() => {})
    const run = saveOnce()
    saving.current = run
    try { await run } catch (e) { say(String(e.message || e)) } finally { if (saving.current === run) saving.current = null }
  }
  async function saveOnce() {
    let { f: mine, n: base } = live.current
    if (!mine || !base || saved(mine, base)) return
    for (let turn = 0; turn < 2; turn += 1) {
      const { conflict, body } = await putNote(id, base.version, mine)
      if (!conflict) {
        // Only what is on disk: `f` is what is being typed, and a save that
        // lands mid-sentence must not take the caret back with it.
        sent.current = mine
        setN(body)
        live.current = { ...live.current, n: body }   // a close right after: nothing left for the last save
        onSaved?.()
        return
      }
      // Changed somewhere else since it was read (a to-do ticked in the list,
      // the recorder, an agent, a sync). It used to REPLACE what was on the
      // screen, typing and all; now the two are put together (merge3.js) and
      // saved again. The editor's own text is what is mine — read and written
      // back in one go, so a key pressed meanwhile cannot fall between.
      const theirs = body.current
      const view = cm.current
      const now = { ...live.current.f, ...(view ? { body: view.state.doc.toString() } : {}) }
      const { note, clash, lost } = rebase(base, now, theirs)
      if (view) retext(view, note.body)
      sent.current = null
      setN(theirs); setF(note)
      live.current = { f: note, n: theirs }
      say(tr(lost ? "nt_merge_lost" : clash ? "nt_merge_clash" : "nt_merged"))
      if (sameNote(note, theirs)) return
      mine = note; base = theirs
    }
  }
  /** The note, typeset. It compiles what is ON DISK, so what is being typed
   *  is saved first — otherwise the PDF is of the note as it was. */
  async function compile() {
    setBusy(true)
    try {
      if (dirty) await saveNote()
      const { body } = await ask(`/compile/${encodeURIComponent(id)}`, { method: 'POST' })
      setErrs(body.ok ? null : (body.errors || []))
      if (!body.ok) return
      setPdfAt(body.pdf_at || '')
      onPdf?.(id, f.title, body.pdf_at || '')
    } catch (e) {
      say(String(e.message || e))
    } finally {
      setBusy(false)
    }
  }
  /** A LaTeX manuscript zip becomes THIS note: main.tex as the body, the rest
   *  in the note's own files folder, the paths in the body rewritten to match.
   *  The server does all of it and hands back the note it wrote — so what is
   *  on screen is what is on disk, and revert still holds the note as this tab
   *  found it. */
  async function importZip(file) {
    setBusy(true)
    try {
      const form = new FormData()
      form.append('f', file)
      const r = await fetch(`${PORTAL_BASE}/api/import/${encodeURIComponent(id)}`,
        { method: 'POST', headers: authHeaders(), body: form })
      const body = await r.json()
      if (!r.ok) throw new Error(body.detail || tr("nt_upload_failed", r.status))
      setN(body); setF(body)
      setErrs(null); setPdfAt(body.pdf_at || '')
      setImp(body)
      // Which paper this manuscript IS cannot be read out of the zip — its own
      // .bib holds what it cites, not itself. So the fold opens on the cite box.
      if (!String(body.fields?.reference || '').trim()) setTab('bib')
    } catch (e) {
      say(String(e.message || e))
    } finally {
      setBusy(false)
    }
  }
  async function remove() {
    await ask(`/notes/${encodeURIComponent(id)}`, { method: 'DELETE' })
    say(tr("nt_deleted_named", n.title))
    onClosed?.(id)
  }


  // ── the note's flow (flow.js) ─────────────────────────────────────────────
  // `notes` (from whoever shows this editor): the list, step(id, title) — this
  // tab shows that note instead — open(id), reload(). The list is as saved;
  // this note is read as it stands in the form.
  // Drawn above, with the bar: `items`, `steps`.
  // A flow is a `#>name` tag in the text (racklist chain.js); the front
  // matter's chain is what came before, kept only for a flow not yet moved.
  const setChain = (v) => setF((st) => {
    const fields = { ...(st.fields || {}) }
    if (v && !isFlowTag(v)) fields.chain = v
    else delete fields.chain
    return { ...st, fields, body: withFlowTag(st.body, isFlowTag(v) ? v : '') }
  })
  const flowTool = !items ? null : {
    members: noteFlow(items, id).map((x) => ({ id: x.id, title: x.title, date: x.date })),
    here: id,
    own: !!f.fields?.chain || /(^|[\s(])#>\S/.test(f.body || ''),
    // Any other note, newest first — the tool searches this itself and shows
    // what it found, so it is the notes rather than a list of labels.
    others: [...items].filter((x) => x.id !== id).sort((a, b) => String(b.date).localeCompare(String(a.date))),
    step: (nid, title) => notes.step(nid, title),
    out: () => setChain(''),
    // Up or down the flow. The order IS the days, so moving a note trades days
    // with the one it passes — which is also the only thing that could be
    // meant by "put this one first": it was written first. Two notes of the
    // same day have nothing to trade, and the tool greys the arrow out.
    move: async (nid, dir) => {
      const line = noteFlow(items, id)
      const i = line.findIndex((x) => x.id === nid)
      const a = line[i], b = line[i + dir]
      if (!a || !b || a.date === b.date) return
      try {
        for (const [x, date] of [[a, b.date], [b, a.date]]) {
          // This note is the one being edited: its date belongs to the form,
          // and writing the file under it would throw away everything else
          // unsaved. The other note is saved where it lies.
          if (x.id === id) { setF((st) => ({ ...st, date })); continue }
          const { body } = await ask(`/notes/${encodeURIComponent(x.id)}`)
          await putNote(x.id, body.version, { ...body, date })
        }
        notes.reload?.()
      } catch (e) { say(String(e.message || e)) }
    },
    // In the flow `t` is in — `t` given it too if it was in none (it is saved
    // here, read fresh, so its own edits are kept).
    put: async (t) => {
      const { flow: to, mark } = joinFlow(items, t)
      try {
        if (mark) {
          const { body } = await ask(`/notes/${encodeURIComponent(t.id)}`)
          const { chain, ...rest } = body.fields || {}
          await putNote(t.id, body.version, isFlowTag(to) ? { ...body, body: withFlowTag(body.body, to), fields: rest }
            : { ...body, fields: { ...rest, chain: to } })
        }
        setChain(to)
        notes.reload?.()
      } catch (e) { say(String(e.message || e)) }
    },
    // A new note after this one, in its flow (named after this note if it was in none).
    follow: async () => {
      if (following) return        // a second press while the first is making it
      following = true
      const { flow: to, mark } = joinFlow(items, items.find((x) => x.id === id))
      try {
        if (mark) setChain(to)
        const { body } = await ask('/notes', { method: 'POST', body: JSON.stringify({ title: f.title }) })
        await putNote(body.id, body.version, isFlowTag(to) ? { ...body, body: withFlowTag(body.body, to) }
          : { ...body, fields: { ...(body.fields || {}), chain: to } })
        notes.reload?.()
        notes.open(body.id)
      } catch (e) { say(String(e.message || e)) } finally { following = false }
    },
  }

  // ── what a tool is given (tools/index.js) ───────────────────────────────
  // Built here because it is all about THIS note; the tools themselves are
  // files that know nothing but this.
  const kit = toolsFor(can.kind)
  const Tool = kit.find((t) => t.id === tab) || kit[0]
  const ctx = {
    note: { id, title: f.title, body: f.body, date: f.date, fields: f.fields, tex, dirty },
    // Read-only (backend lock_note): anyone locks; the one who did, or a
    // manager, unlocks. What is typed first is saved, then the lock.
    lock: {
      on: locked,
      by: f.fields?.locked_by || '',
      via: f.fields?.locked_via || '',
      at: f.fields?.locked_at || '',
      can: !locked || isManager() || isMe(f.fields?.locked_by),
      async set(on) {
        try {
          if (dirty) await saveNote()
          const { body } = await ask(`/notes/${encodeURIComponent(id)}/lock`, { method: 'POST', body: JSON.stringify({ on }) })
          sent.current = null; setN(body); setF(body); live.current = { f: body, n: body }
          say(tr(on ? "nt_locked_now" : "nt_unlocked_now"))
        } catch (e) { say(String(e.message || e)) }
      },
    },
    // A Google 문서 mirrored here (backend pull_gdoc): 업데이트 takes it again,
    // over whatever is here (its words go to the bin). Only where the host turned it on.
    gdoc: gdocOn && {
      url: f.fields?.gdoc || '',
      at: f.fields?.gdoc_at || '',
      // 'ask': the note has words of its own, and the person has not said yes (409)
      async pull(url, replace = false) {
        try {
          if (dirty) await saveNote()
          const { body, conflict } = await ask(`/notes/${encodeURIComponent(id)}/gdoc`, { method: 'POST', body: JSON.stringify({ url: url || null, replace }) })
          if (conflict) return 'ask'
          sent.current = null; setN(body); setF(body); live.current = { f: body, n: body }
          seeFiles()
          say(tr("nt_gdoc_done"))
        } catch (e) { say(String(e.message || e)) }
      },
    },
    // A review round (#6): who may decide, and the note read again after a
    // call that changed it (on the server, under the hold).
    review: {
      round,
      pick: round ? pick : null,
      orig: kept?.round || null,
      async original(rid) {
        if (!rid) { setKept(null); return }
        try {
          const { body } = await ask(`/notes/${encodeURIComponent(id)}/rounds/${encodeURIComponent(rid)}`)
          setKept({ round: rid, body: body.body })
        } catch (e) { say(String(e.message || e)) }
      },
      owner: f.fields?.owner || '',
      // Who decides: the owner, or a manager — a note with no owner, only a
      // manager. `me`, for the round's own opener, who may close it.
      can: isManager() || isMe(f.fields?.owner),
      isMe,
      async reload() {
        try {
          const { body } = await ask(`/notes/${encodeURIComponent(id)}`)
          sent.current = null; setN(body); setF(body); live.current = { f: body, n: body }
        } catch (e) { say(String(e.message || e)) }
      },
      async call(path, data) {
        try {
          if (dirty) await saveNote()
          const r = await ask(`/notes/${encodeURIComponent(id)}${path}`, { method: 'POST', body: JSON.stringify(data) })
          if (r.conflict) { say(r.body?.detail || tr('nt_rv_changed')); return null }
          return r.body
        } catch (e) { say(String(e.message || e)); return null }
      },
    },
    setNote: setF,
    // Back to the note as this tab opened it, and the ★ — out of the bar,
    // in the toolbox (every rack's, 2026-11-30).
    back: {
      can: !held && !!opened.current && ['title', 'date', 'body'].some((k) => opened.current[k] !== f[k]),
      run: () => { const o = opened.current; if (o && !held) setF((st) => ({ ...st, ...o })) },
    },
    star: {
      on: wasStarred(f),
      set: (on) => setF((st) => {
        const fields = { ...(st.fields || {}) }
        if (on) fields.favorite = true
        else delete fields.favorite
        // An old `#favorite` in the text goes when the star is turned off.
        return { ...st, fields, ...(on ? {} : { body: renameBodyTag(st.body, FAV, '').replace(/\s+$/, '') }) }
      }),
    },
    edit,
    recording,
    // A slide note: to the slide the line is on, the whole slide on screen.
    go: (ln) => (isDeck ? toSlide(slideOf(ln)) : jump(ln)),
    print: onPrint,
    say,
    ask,
    keep: { pins, last, marks, setPins, clear: () => { setPins(clearPins(id)); setGo(null) } },
    flow: flowTool,
    where,
    tags,
    setTags: (next) => setF((st) => ({ ...st, body: withTags(st.body, next) })),
    words: f.body.split(/\s+/).filter(Boolean).length,
    fold: { on: fold, set: setFold },
    read: { on: read, set: setRead },
    numbered: {
      on: isNumbered(f),
      set: (on) => setF((st) => {
        const fields = { ...(st.fields || {}) }
        // on is the default and needs nothing written
        if (on) delete fields.numbered
        else fields.numbered = false
        return { ...st, fields }
      }),
    },
    slide: isDeck ? {
      show: startShow,
      ratio: f.fields?.ratio,
      setRatio: (ratio) => setF((st) => ({ ...st, fields: { ...(st.fields || {}), ratio } })),
    } : null,
    // The note's folder — both kinds have one, so it is not tex's.
    files,
    seeFiles,
    // Making a note, which is not about THIS note — the toolbox is simply
    // the only field grid note has.
    // Making a note, which is not about THIS note — except `save`, which is
    // this note's text under a template's name.
    make: !make ? null : { ...make, save: (name) => make.save(name, f.body) },
    // ponytail: still Editor's state, handed down. It moves into a hook of
    // its own when something other than these three tools wants it.
    tex: !tex ? null : {
      busy, errs, pdfAt, asPdf, compile, empty, importZip, imp, setImp,
      // The stamp is nanoseconds; what is worth reading is the clock time.
      madeAt: pdfAt ? new Date(Number(pdfAt) / 1e6).toLocaleString() : '',
      refKey, references, ref, makeRef, plan, setPlan, planBib, writeBib, missing, keys: bib,
      lib, seeLib, addToBib,
      rtab: onPdf ? () => onPdf(id, f.title, pdfAt) : null,
      btab: () => openTab(pdfUrl(false)),
    },
  }

  return (
    <div className={`nt-edit${wide ? ' nt-wide' : ''}`} ref={root}
      style={!push ? undefined : push.side === 'left' ? { paddingLeft: push.px } : { paddingRight: push.px }}>
      {/* The buttons sit above the title: everything below them is the note.
          The same bar every editor in every rack-list service wears. */}
      {/* The note saves itself, and closing it keeps what is there. */}
      <RackActions key={id}
        pending={dirty}
        // Saved first: a note framed in another service closes with its frame,
        // and a page that is gone sends nothing.
        onClose={async () => { if (dirty) await saveNote(); onClosed?.(id) }}
        extra={<>
          {/* One choice, not a row of buttons that have to agree with each
              other. What it picks is the MODE (see MODES): three of these are
              ways of writing markdown and the fourth says the file is a LaTeX
              document. What the mode can DO is the buttons after it. */}
          <ModePick mode={mode} fixed={!!pdfName}
            onPick={(v) => {
              setF((st) => {
                const fields = { ...(st.fields || {}) }
                if (MODES[v].format) fields.format = MODES[v].format
                else delete fields.format
                if (v === 'slide' || v === 'raw') fields.mode = v
                else delete fields.mode
                return { ...st, fields }
              })
              // A tool belongs to the kind that has it: leaving for a kind
              // without this tool puts the column away rather than leaving it
              // open on something the note no longer is.
              if (tab && !toolsFor(MODES[v].kind).some((t) => t.id === tab)) setTab('')
            }} />
          <NoteLinks id={id} title={f.title} linked={f.fields?.linked} tags={tags} openRecord={openRecord} say={say}
            onLinked={locked || round ? undefined : (linked) => setF((st) => ({ ...st, fields: { ...(st.fields || {}), linked } }))} />
          {/* Recording shows only on the note being recorded: another note's bar stays its own. */}
          {(mode === 'raw' && recording.state === 'idle') || recording.note === id
            ? <>{recording.state === 'idle' ? <LangPick /> : null}<RecButton note={id} title={f.title} /></> : null}
          {isDeck ? <IconButton icon="presentation" title={tr("nt_show_hint")} {...press(startShow)} /> : null}
          {code ? (
            <Select className="rl-in" steady value={f.fields?.lang || ''} aria-label={tr("nt_code_lang")}
              onChange={({ target: { value: l } }) => setF((st) => {
                const fields = { ...(st.fields || {}) }
                if (l) fields.lang = l
                else delete fields.lang
                return { ...st, fields }
              })}>
              <option value="">{tr("nt_code_plain")}</option>
              {LANGS.map((l) => <option key={l} value={l}>{l}</option>)}
            </Select>
          ) : null}
          {zoomKeys}
          {/* vim keys on: said in the bar, and pressed to go back to plain keys. */}
          {vimKeys ? <button type="button" className="rl-btn nt-vim-on" title={tr("nt_vim_off_hint")} {...press(() => setVim(false))}>VIM</button> : null}
        </>}
        after={flowKeys}
        // Every tool behind ONE button, on the right with every rack's (tool ·
        // close · delete). The dot is what a shut toolbox still says: something
        // inside it wants reading.
        tool={{ on: !!tab, onPress: () => setTab(tab ? '' : (placeBack(`${id}:was`) || kit[0].id)),
          dot: flag.length && !tab, title: flag.join(' · ') || tr('nt_manage_hint') }}
        onDelete={remove} />

      {/* Reading, the sheet carries the title and the date itself. */}
      {/* One line: the title, its tags, and the fold — a button with a word on
          it, big enough to hit — which opens the date and the file's name below. */}
      {/* Cut as they will be once the empty line being typed on has words in
          it, as the editor draws them (marks.js blankHeights): Enter after
          Enter fills the slide and goes on to the next, the slide never grows. */}
      {/* Its pictures are in its own folder (notes/<id>/): every drawing of it says whose it is. */}
      <NoteFiles.Provider value={id}>
      {isDeck ? <DeckMeasure body={typingOn(headed(f), caretLn)} h={deckH} onPages={setPages} /> : null}
      {showing != null ? <SlideShow title={f.title} cover={coverOf(f.fields)} body={headed(f)} pages={pages} h={deckH} start={showing} pdf={pdfDeck} bare={bare} onClose={() => setShowing(null)} /> : null}
      </NoteFiles.Provider>
      <div className="nt-work">
        <div className="nt-main" style={zoom ? { '--nt-zoom': `${zoom}px` } : undefined}>
              <div className="nt-titlerow" ref={titleRow} data-rack-find="" style={gut ? { '--nt-gut': `${gut}px` } : undefined}>
            {/* The line column, carried up to the title bar. What stands at the
                top of it is the number the caret is in, and it is clicked for the
                same thing every other number in that column is clicked for:
                bookmark this line, and again to take it off. */}
            <button type="button" className={`nt-linetop${marking ? ' on' : ''}`}
              aria-pressed={marking} aria-label={tr(marking ? "nt_mark_on" : "nt_mark_off")}
              title={tr(marking ? "nt_mark_on" : "nt_mark_off")}
              {...press(() => setMarking(!marking))}>
              <Ribbon on={marking} />
            </button>
            {marking ? (
              /* Bookmark mode takes the title's PLACE rather than finding room
                 beside it: in this mode the line is what you are naming, not the
                 note. The two ends, the line last typed in, every bookmark, and —
                 last — a box for a line nobody bookmarked. */
              <span className="nt-jump">
                {isDeck ? (<>
                  <button type="button" className="rl-btn rl-key" title={tr("nt_slide_prev")} aria-label={tr("nt_slide_prev")} {...press(() => stepSlide(-1))}>{'<<'}</button>
                  <button type="button" className="rl-btn rl-key" title={tr("nt_slide_next")} aria-label={tr("nt_slide_next")} {...press(() => stepSlide(1))}>{'>>'}</button>
                </>) : null}
                <RowIcon icon="arrow-line-up" title={tr("nt_jump_top")} {...press(() => jump(1))} />
                <RowIcon icon="arrow-line-down" title={tr("nt_jump_end")} {...press(() => jump(lines))} />
                {last && !pins.includes(last) ? (
                  <button type="button" className="rl-btn nt-pin-go nt-pin-tmp" title={tr("nt_pin_last")}
                    {...press(() => jump(last))}>{last}</button>
                ) : null}
                {/* On a slide note a bookmark is named by its slide, and goes to it. */}
                {pins.map((ln) => (
                  <button key={ln} type="button" className="rl-btn nt-pin-go"
                    title={isDeck ? tr("nt_pin_slide", slideOf(ln) + 1) : tr("nt_pin_go", ln)}
                    {...press(() => (isDeck ? toSlide(slideOf(ln)) : jump(ln)))}>{isDeck ? `#${slideOf(ln) + 1}` : ln}</button>
                ))}
                {pins.length ? (
                  <RowIcon icon="eraser" title={tr("nt_pin_clear_hint")} label={tr("nt_pin_clear")}
                    {...press(() => { setPins(clearPins(id)); setGo(null) })} />
                ) : null}
                {/* A form, so the Enter key is the `go` button and neither has to
                    be told about the other. */}
                <form className="nt-goto" onSubmit={(e) => {
                  e.preventDefault()
                  const to = parseInt(num, 10)
                  if (isDeck) { if (to >= 1) toSlide(to - 1) } else jump(to)
                }}>
                  <input className="rl-in nt-gotoin" inputMode="numeric" value={num} title={tr(isDeck ? "nt_slide_at_hint" : "nt_jump_hint")}
                    placeholder={tr(isDeck ? "nt_slide_at" : "nt_jump_at")} onChange={(e) => setNum(e.target.value.replace(/\D/g, ''))} />
                  <RowIcon type="submit" icon="arrow-elbow-down-left" title={tr("nt_jump_go")} />
                </form>
              </span>
            ) : (
              <>
                {f.fields?.gdoc ? (
                  <a className="nt-gdoc-mark" href={f.fields.gdoc} target="_blank" rel="noreferrer"
                    title={`${tr("nt_gdoc_open_hint")}${f.fields.gdoc_at ? ` · ${tr("nt_gdoc_at", String(f.fields.gdoc_at).slice(0, 16).replace('T', ' '))}` : ''}`}>
                    <Ico name="link-simple-horizontal" /></a>
                ) : null}
                <input className="nt-title" ref={titleRef} value={f.title} placeholder={tr("nt_title")} readOnly={held}
                  onChange={(e) => setF((s) => ({ ...s, title: e.target.value }))} />
                {locked ? <span className="nt-locked" title={tr("nt_locked_hint", f.fields.locked_by || '?')}>{tr("nt_locked")}</span> : null}
                {round ? <span className="nt-locked nt-round" title={tr("nt_round_hint", round.by || '?')}>{tr("nt_round_on")}</span> : null}
                {round ? (
                  /* What a press in the text picks, for a review (#6). */
                  <span className="rl-seg nt-pick">
                    {['word', 'sentence', 'paragraph', 'doc'].map((k) => (
                      <button key={k} type="button" className={`rl-btn${pick === k ? ' on' : ''}`} title={tr(`nt_pick_${k}_hint`)}
                        {...press(() => setPickUnit(pick === k ? null : k))}>{tr(`nt_pick_${k}`)}</button>
                    ))}
                    <button type="button" className="rl-btn" title={tr("nt_pick_clear_hint")}
                      {...press(() => { const v = cm.current; if (v) v.dispatch({ selection: { anchor: v.state.selection.main.head } }) })}>{tr("nt_pick_clear")}</button>
                  </span>
                ) : null}
              </>
            )}
            {/* Find in this note, in the right end of this row (the pane's ⌥F
                comes here too, racklist service.jsx), then expand. */}
            {finding ? <PaneFind className="nt-tfind" again={finding} scope={() => root.current} onClose={() => setFinding(0)} /> : null}
            <RowIcon icon="search" on={!!finding} title={tr("nt_find_hint")} {...press(() => setFinding(finding ? 0 : 1))} />
            {wide ? (
              <RowIcon icon={shut ? 'lock-simple' : 'lock-simple-open'} on={shut} title={tr(shut ? "nt_shut_off" : "nt_shut_on")}
                {...press(() => setShut((s) => !s))} />
            ) : null}
            <RowIcon icon={wide ? 'corners-in' : 'corners-out'} on={wide}
              title={tr(wide ? "nt_wide_off_hint" : "nt_wide_hint")} label={tr(wide ? "nt_wide_off" : "nt_wide_btn")}
              {...press(() => setWide((w) => !w))} />
          </div>
          {/* Reading, in place of the text — the same sheet the print page
              draws. Everything else about the tab stays where it was, tools
              and all, so it is one press back. */}
          {kept ? (
            <OrigPane orig={kept} body={f.body} onBack={() => setKept(null)} />
          ) : code ? (
            <div className="nt-code-pane">
              <CodeArea key={String(vimKeys)} keys={vimKeys ? noteVim() : null} text={f.body} lang={f.fields?.lang} readOnly={held}
                onChange={(v) => setF((s) => ({ ...s, body: v }))} />
            </div>
          ) : read && !tex && view !== 'slide' ? (
            <div className="nt-read" ref={(el) => { if (el) el.scrollTop = placeBack(`${id}:read`) || 0 }}
              onScroll={(e) => placeSave(`${id}:read`, e.currentTarget.scrollTop)}>
              <article className="nt-sheet">
                <h1>{f.title}</h1>
                <p className="nt-meta">{f.date}</p>
                <NoteFiles.Provider value={id}><Rendered>{headed(f)}</Rendered></NoteFiles.Provider>
              </article>
            </div>
          ) : (<>
          {/* The file as it is on disk: nothing is written back. `원문` shows
              the text with its line numbers; `MD` paints the markdown over it
              and keeps the marks on the line the caret is in. Either way what
              is saved is what is typed, character for character. */}
          {deckAsk && (
            <div className="nt-ask">
              <span>{tr("nt_deck_ask", deckAsk.name)}</span>
              <button type="button" className="rl-btn rl-go" onClick={() => deckAsk.resolve(true)}>{tr("nt_deck_yes")}</button>
              <button type="button" className="rl-btn" onClick={() => deckAsk.resolve(false)}>{tr("nt_deck_no")}</button>
            </div>
          )}
          <SourceArea key={`${view}${tex}${isNumbered(f)}${held}${vimKeys}`} live={view !== 'raw'} tex={tex} readOnly={held} pickable={!!round}
            reviewMarks={rmarks} pickUnit={round ? pick : null} vimKeys={vimKeys} at={id}
            // What the editor's own boxes do in a round (pick.js): add under
            // what is picked, list what was said on a line, decide it.
            review={round ? {
              round: true,
              can: ctx.review.can,
              reviews: (f.fields?.reviews || []).filter((r) => r.anchor?.level === 'range').map((r) => ({
                id: r.id, kind: r.kind || 'comment', text: r.text, why: r.why, by: r.by, state: r.state, quote: r.anchor.quote,
                original: r.original, replies: r.replies, at: whereOf(f.body, r), gone: r.state === 'open' && !locateRange(f.body, r.anchor),
              })),
              async add({ kind, text, why, from, to, doc }) {
                const ok = await ctx.review.call('/reviews', doc ? { kind: 'comment', level: 'doc', text } : { kind, text, why, start: from, end: to })
                if (ok) ctx.review.reload()
                return !!ok
              },
              async decide(rid, accept) { if (await ctx.review.call(`/reviews/${rid}/decide`, { accept })) ctx.review.reload() },
              async undo(rid) { if (await ctx.review.call(`/reviews/${rid}/undo`, {})) ctx.review.reload() },
              async reply(rid, text) {
                const ok = await ctx.review.call(`/reviews/${rid}/replies`, { text })
                if (ok) ctx.review.reload()
                return !!ok
              },
            } : null}
            numbered={isNumbered(f)}
            deck={isDeck ? { pages, title: f.title, h: deckH, cover: coverOf(f.fields), pdf: pdfDeck, bare } : null}
            onSlide={isPdf ? (i) => toSlide(i) : undefined}
            pins={gutter} goto={go} openAt={openAt}
            onGutter={setGut}
            // A number pressed means whichever the ribbon says it means.
            onPin={(ln) => {
              // A slide's number: bookmark the slide (its first line) in bookmark
              // mode, else go to it. The title slide and a PDF's pages have no line.
              if (isDeck) {
                const i = slideOf(ln), p = pages[bare ? i + 1 : i]
                if (marking && p && (bare || i)) setPins(togglePin(id, p.from))
                else toSlide(i)
              } else if (marking) setPins(togglePin(id, ln))
              else setGo({ line: ln, n: Date.now() })
            }}
            onEdit={(ln) => { sawEdit(id, ln); setLast(ln) }}
            onCaretLine={isDeck ? setCaretLn : undefined}
            fileSrc={(name) => fileSrc(name, id)} onOpenNote={onOpenNote}
            onFiles={(file) => (
              // A zip dropped on an empty tex note is a manuscript arriving,
              // not an attachment: the same import the button does. Anywhere
              // else it is just a file, stored and linked like any other.
              tex && empty && /\.zip$/i.test(file.name)
                ? importZip(file).then(() => null)
                : !tex && SLIDE_FILE.test(file.name) ? slideDrop(file)
                : putFile(file, id)
                  .then((name) => { seeFiles(); return name })
                  .catch((e) => { say(String(e.message || e)); return null }))}
            value={f.body} onChange={(v) => setF((s) => ({ ...s, body: v }))} hold={cm} fold={tex && fold} />
          </>)}
        </div>
      </div>
      {/* Hanging off the side of this tab, drawn over whatever is beside it —
          nothing is resized to make room (racklist/toolbox.jsx). */}
      {tab ? (
        <Toolbox anchor={root} kit={kit} at={Tool} ctx={ctx}
          onPick={setTab} onShut={() => setTab('')} onPush={setPush} />
      ) : null}
    </div>
  )
}

// ─── Reading ────────────────────────────────────────────────────────────────
// ─── Printing ───────────────────────────────────────────────────────────────
/** The notes, rendered as a document and handed to the browser's printer —
 *  which is also its PDF writer, with the system's fonts, which is the whole
 *  reason not to carry a PDF library and a 10MB Korean font. */
export function PrintView({ ids }) {
  const [notes, setNotes] = useState(null)
  // No dialog of its own: this is the note as it reads, and printing is one of
  // the things you may then do with it.
  useEffect(() => {
    Promise.all(ids.map((id) => ask(`/notes/${encodeURIComponent(id)}`).then((r) => r.body)))
      .then(setNotes)
      .catch(() => setNotes([]))
  }, [])   // eslint-disable-line react-hooks/exhaustive-deps
  const [busy, setBusy] = useState('')
  if (!notes) return <p className="nt-print-msg">{tr("nt_loading")}</p>
  if (!notes.length) return <p className="nt-print-msg">{tr("nt_read_failed")}</p>
  // A deck alone has a second way out: a PDF the server's Chrome makes, on
  // paper the slides' size — which Safari's own printer will not do.
  const deck = notes.length === 1 && isSlides(notes[0]) ? notes[0] : null
  const download = async () => {
    setBusy(tr("nt_slides_pdf_busy"))
    try {
      const r = await api(`/slides/${encodeURIComponent(deck.id)}?lang=${currentLang()}`)
      if (!r.ok) throw new Error((await r.json().catch(() => ({}))).detail || r.status)
      // A backend from before this route answers with the app's own page.
      if (!(r.headers.get('content-type') || '').includes('pdf')) throw new Error(tr("nt_slides_pdf_old"))
      const a = document.createElement('a')
      a.href = URL.createObjectURL(await r.blob())
      a.download = `${deck.title || deck.id}.pdf`
      a.click()
      setTimeout(() => URL.revokeObjectURL(a.href), 60000)
      setBusy('')
    } catch (e) { setBusy(String(e.message || e)) }
  }
  return (
    <div className="nt-print">
      <div className="nt-print-bar">
        <button type="button" onClick={() => window.print()}>{tr("nt_print_save_pdf")}</button>
        {deck ? <button type="button" disabled={busy === tr("nt_slides_pdf_busy")} title={tr("nt_slides_pdf_hint")}
          onClick={download}>{tr("nt_slides_pdf")}</button> : null}
        <span>{busy || (deck ? tr("nt_slides_pdf_hint") : tr("nt_print_hint"))}</span>
      </div>
      {notes.map((n) => isSlides(n) ? (
        <NoteFiles.Provider key={n.id} value={n.id}><SlidePrint title={n.title} cover={coverOf(n.fields)} body={headed(n)} ratio={n.fields.ratio} bare={n.fields?.cover === false}
          pdf={pdfOf(n.fields) ? fileSrc(pdfOf(n.fields), n.id) : null}
          only={notes.every((m) => isSlides(m) && slideH(m.fields.ratio) === slideH(n.fields.ratio))} /></NoteFiles.Provider>
      ) : (
        <article key={n.id} className="nt-sheet">
          <h1>{n.title}</h1>
          {/* The tags are in the body, drawn as tags — repeating them here
              would be the same words twice. */}
          <p className="nt-meta">
            {n.date}
            {Object.entries(n.fields || {}).filter(([k]) => k !== 'linked').map(([k, v]) => ` · ${k}: ${v}`)}
          </p>
          <NoteFiles.Provider value={n.id}><Rendered>{headed(n)}</Rendered></NoteFiles.Provider>
        </article>
      ))}
    </div>
  )
}
