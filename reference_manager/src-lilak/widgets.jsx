/**
 * reference_manager's own field types — the widgets a paper needs that no
 * other list does. Each is registered by name and used in def.js like any of
 * the kit's types; the components are the ones the old App.jsx drew by hand.
 *
 *   authors    a paper's authors, in order: a name, or a link to an author record
 *   citekey    the cite key, written by the rule until you type one
 *   maintags   tags, one of which is MAIN (what the key is filed under)
 *   cites      the paper's reference list: links, or a line of text
 *   citedby    who cites it — counted, never stored
 *   parts      the places kept of it (figures, tables, theorems) — counted
 *   paste      a BibTeX/RIS box that fills the form (a draft's helper)
 *   rolecount  an author's papers in one role, a count you can press
 *   authorpapers  the same, in the author's own form
 *   webfetch   a web page read now: its title, hash and when; read again, whether it changed
 *   webimages  a web page's figures, kept in the project (shrunk past 2MB)
 */
import './strings.js'
import { useEffect, useMemo, useRef, useState } from 'react'
import { registerType, newId, useSharedTags, spellTag, tagKey, uniqueTags, PORTAL_BASE, authHeaders } from 'racklist'
import {
  authorRows, spellings, autRoles, handleFor, refLabel, linkedCites, citesOf, mainTag, tagsOf,
  ruleFor, citeKeyFor, parseCitation, splitAuthors, authorList, ROLE_LABEL,
  partsOf,
} from './paper.js'
import { Combo } from 'lilak-ui/components/Select.jsx'
import { tr } from 'lilak-ui/i18n.jsx'
import { RackX, Ico } from 'racklist/iconbutton.jsx'
import { meClass } from 'racklist/me.jsx'

const D = '·'
const list = (v) => (Array.isArray(v) ? v : (v ? [v] : []))

// ─── Authors ────────────────────────────────────────────────────────────────
/** A paper's authors, in order. A row is a name; if it is someone the list
 *  knows, it is their handle instead, and the name comes from their record.
 *  Type a name or a #handle to link one, press 등록 to make a record out of a
 *  name nobody has registered yet. */
const SHOWN = 3   // an author list is long; the first three say whose paper it is

function AuthorRows({ value = [], doc, onChange, onRegister, onOpenAuthor }) {
  // 291 authors is a real paper (LIGO), and a form that shows all of them is a
  // form you cannot read past. The rest are one press away.
  const [open, setOpen] = useState(false)
  const recs = doc.authors || []
  const byKey = useMemo(() => {
    const m = new Map()
    for (const a of recs) {
      for (const k of [a.name, a.fullName, a.bibName, a.tag, `#${a.tag}`, ...(a.aliases || [])]) {
        if (k) m.set(String(k).toLowerCase(), a.id)
      }
    }
    return m
  }, [recs])
  const options = useMemo(() => recs.flatMap((a) => [`#${a.tag}`, a.name,
    ...(a.fullName ? [a.fullName] : [])]), [recs])
  const row = (i, patch) => onChange(value.map((a, j) => (j === i ? { ...a, ...patch } : a)))
  const move = (i, d) => {
    const next = [...value]
    const j = i + d
    if (j < 0 || j >= next.length) return
    ;[next[i], next[j]] = [next[j], next[i]]
    onChange(next)
  }
  const linked = value.filter((a) => a.ref).length

  return (
    <div className="rl-rows">
      {value.length === 0 && <span className="rl-hint">{tr("rm_none")}</span>}
      {(open ? value : value.slice(0, SHOWN)).map((a, i) => {
        const rec = a.ref ? recs.find((x) => x.id === a.ref) : null
        return (
          <div key={i} className="rl-rrow">
            <span className="rl-hint rl-mono" style={{ width: 22, textAlign: 'right' }}>{i + 1}</span>
            {rec ? (
              <span className={`rl-tag${meClass(spellings(rec))}`}>
                {/* The handle is the way IN to that person; unlinking is its
                    own button, and it says so rather than wearing an ×. */}
                <button type="button" className="rl-tagpick" title={tr("rm_edit_x", rec.fullName || rec.name)}
                  onClick={() => onOpenAuthor?.(rec.id)}>#{rec.tag}</button>
              </span>
            ) : (
              <>
                <Combo className={`rl-in${meClass(a.name)}`} style={{ width: 210 }} value={a.name || ''} options={options}
                  placeholder={tr("rm_name_or_handle")}
                  onChange={(v) => {
                    // Two letters at least: a record whose whole name is 'J'
                    // (import debris) would otherwise claim the first keystroke.
                    const id = v.trim().length >= 2 ? byKey.get(v.trim().toLowerCase()) : null
                    row(i, id ? { ref: id, name: '' } : { name: v })
                  }} />
                <button type="button" className="rl-btn" disabled={!String(a.name || '').trim()}
                  title={tr("rm_register_author_hint")}
                  onClick={() => onRegister?.(a.name)}>{tr("rm_register")}</button>
              </>
            )}
            <span className={`rl-hint${rec ? meClass(spellings(rec)) : ''}`}>{rec ? (rec.fullName || rec.name) : ''}</span>
            <label className="rl-hint" title="corresponding author">
              <input type="checkbox" checked={!!a.corr}
                onChange={(e) => row(i, { corr: e.target.checked })} /> corr.
            </label>
            {rec && (
              <button type="button" className="rl-x" title={tr("rm_unlink_keep_name")}
                onClick={() => row(i, { ref: '', name: rec.name })}><Ico name="link-break" /></button>
            )}
            <button type="button" className="rl-btn rl-key" title={tr("rm_up")} onClick={() => move(i, -1)}><Ico name="arrow-up" /></button>
            <button type="button" className="rl-btn rl-key" title={tr("rm_down")} onClick={() => move(i, 1)}><Ico name="arrow-down" /></button>
            <RackX title={tr("rm_delete_row")}
              onClick={() => onChange(value.filter((_, j) => j !== i))} />
          </div>
        )
      })}
      <div className="rl-rrow">
        {value.length > SHOWN && (
          <button type="button" className="rl-btn" onClick={() => setOpen(!open)}>
            {open ? tr("rm_fold") : tr("rm_unfold_more", value.length - SHOWN)}
          </button>
        )}
        <button type="button" className="rl-btn"
          onClick={() => { setOpen(true); onChange([...value, { name: '', ref: '', corr: false }]) }}>{tr("rm_add_author")}</button>
        <span className="rl-hint">{tr("rm_authors_linked", value.length, linked)}</span>
      </div>
    </div>
  )
}

// ─── Citations ──────────────────────────────────────────────────────────────
function CitePick({ value, options, onChange }) {
  // What is typed until it is a reference's: the row itself holds only the link.
  const [q, setQ] = useState(null)
  return <Combo className="rl-in" style={{ width: 240 }} value={q ?? value} options={options} placeholder={tr("rm_find_in_list")}
    onChange={(v) => setQ(onChange(v) ? null : v)} onLeave={() => setQ(null)} />
}

/** A paper's reference list. Entry 5 is either a paper in this list — press its
 *  number and you are reading it — or a line of text for one that is not here
 *  yet. Both are kept: a citation you cannot link is still a citation. */
function CiteRows({ value = [], refs, mine, onChange, onOpen, onGroup }) {
  // citeKey → id, so the picker can be typed into and pasted into.
  const byLabel = useMemo(() => {
    const m = new Map()
    for (const r of refs) if (r.id !== mine) m.set(refLabel(r), r.id)
    return m
  }, [refs, mine])
  const labels = useMemo(() => [...byLabel.keys()].sort(), [byLabel])
  const labelOf = (id) => refLabel(refs.find((r) => r.id === id))
  const row = (i, patch) => onChange(value.map((c, j) => (j === i ? { ...c, ...patch } : c)))

  return (
    <div className="rl-rows">
      {value.length === 0 && <span className="rl-hint">{tr("rm_none")}</span>}
      {value.map((c, i) => {
        const linked = c.ref && refs.some((r) => r.id === c.ref)
        return (
          <div key={i} className="rl-rrow">
            <input className="rl-in rl-mono" style={{ width: 44 }} value={c.n ?? ''} placeholder="#"
              onChange={(e) => row(i, { n: e.target.value })} title={tr("rm_cite_number")} />
            <CitePick value={linked ? labelOf(c.ref) : ''} options={labels} onChange={(v) => {
              const id = byLabel.get(v.trim())
              // Typing over a link clears it; a name that matches makes one.
              if (id || linked) row(i, id ? { ref: id, raw: '' } : { ref: '' })
              return !!id
            }} />
            {linked ? (
              <button type="button" className="rl-btn" onClick={() => onOpen?.(c.ref)}>{tr("rm_open")}</button>
            ) : (
              <input className="rl-in" style={{ width: 300 }} value={c.raw || ''}
                placeholder="J. Doe et al., PRC 99 (2019) 014601"
                onChange={(e) => row(i, { raw: e.target.value })} />
            )}
            <RackX title={tr("rm_delete_row")}
              onClick={() => onChange(value.filter((_, j) => j !== i))} />
          </div>
        )
      })}
      <div className="rl-rrow">
        <button type="button" className="rl-btn"
          onClick={() => onChange([...value, { n: String(value.length + 1), ref: '', raw: '' }])}>{tr("rm_add_cite")}</button>
        {/* The list beside the editor becomes this paper's reference list —
            the same tab the count in the table opens, reachable from in here
            where you are actually working on them. */}
        {value.some((c) => c.ref) && (
          <button type="button" className="rl-btn" title={tr("rm_open_group_hint")}
            onClick={onGroup}>{tr("rm_open_group", value.filter((c) => c.ref).length)}</button>
        )}
        <span className="rl-hint">{tr("rm_cites_linked", value.filter((c) => c.ref).length, value.filter((c) => !c.ref && c.raw).length)}</span>
      </div>
    </div>
  )
}

/** Which papers cite this one. Counted, never stored: one fact in one place. */
function CitedBy({ refs, mine, onOpen }) {
  const users = refs.filter((r) => (r.cites || []).some((c) => c.ref === mine))
  if (!users.length) return <span className="rl-hint">{tr("rm_none")}</span>
  return (
    <div className="rl-rows">
      {users.map((r) => {
        const n = (r.cites || []).find((c) => c.ref === mine)?.n
        return (
          <div key={r.id} className="rl-rrow">
            <button type="button" className="rl-lnk" onClick={() => onOpen?.(r.id)}>{refLabel(r)}</button>
            {n ? <span className="rl-hint">[{n}]</span> : null}
          </div>
        )
      })}
    </div>
  )
}

/** Tags: the ones already in use are offered, a new one is just typed. A tag
 *  is a word, so the list of them is the list of words in use — there is
 *  nothing to create first. */
function TagRows({ value = [], onChange, options, main, onMain }) {
  const [add, setAdd] = useState('')
  // A tag typed takes the spelling already in use, whatever its case.
  const put = () => {
    const t = spellTag(add, options)
    if (!t) return
    if (!value.some((x) => tagKey(x) === tagKey(t))) onChange([...value, t])
    setAdd('')
  }
  return (
    <div className="rl-rows">
      <div className="rl-rrow">
        {value.map((t) => (
          /* One tag is the MAIN one: it is what the cite key is filed under, so
             which it is has to be visible and choosable, not just first. */
          <span key={t} className={`rl-tag${onMain && t === main ? ' rl-main' : ''}`}>
            {onMain ? (
              <button type="button" className="rl-tagpick"
                title={t === main ? tr("rm_main_tag") : tr("rm_make_main_tag")}
                onClick={() => onMain(t)}>{t}</button>
            ) : t}
            <RackX title={tr("rm_remove_tag")}
              onClick={() => onChange(value.filter((x) => x !== t))} />
          </span>
        ))}
        {value.length === 0 && <span className="rl-hint">{tr("rm_none")}</span>}
      </div>
      <div className="rl-rrow">
        {/* Leaving the box is as good as pressing the button: a tag typed and
            then saved used to vanish without a word, which is the worst way
            for a field to behave. */}
        <Combo className="rl-in" style={{ width: 220 }} value={add} options={options}
          placeholder={tr("rm_tags")} onChange={setAdd} onLeave={put} onEnter={put} />
        <button type="button" className="rl-btn" onClick={put} disabled={!add.trim()}>{tr("rm_add_tag")}</button>
        {add.trim() && <span className="rl-warn">{tr("rm_enter_to_add")}</span>}
      </div>
    </div>
  )
}

/** Paste a citation, see what it read, take it or leave it. */
function PasteBox({ onTake, say }) {
  const [text, setText] = useState('')
  const got = useMemo(() => parseCitation(text), [text])
  const found = got ? Object.entries(got).filter(([, v]) => v) : []
  return (
    <div className="rl-rows">
      <textarea className="rl-in rl-mono" rows={4} style={{ width: '100%', minWidth: 260 }}
        placeholder={tr("rm_paste_hint")} value={text}
        onChange={(e) => setText(e.target.value)} />
      <div className="rl-rrow">
        <button type="button" className="rl-btn rl-go" disabled={found.length < 2}
          onClick={() => {
            onTake(got)
            say(tr("rm_read_n", found.length))
            setText('')
          }}>{tr("rm_read_and_fill")}</button>
        <button type="button" className="rl-btn" disabled={!text} onClick={() => setText('')}>{tr("rm_clear")}</button>
        <span className="rl-hint">
          {text ? (found.length ? found.map(([k]) => k).join(' · ') : tr("rm_nothing_readable")) : ''}
        </span>
      </div>
    </div>
  )
}

// ─── the types ──────────────────────────────────────────────────────────────

/** Registering the author on a row registers them everywhere: the record is
 *  created and every row in every paper that spells the name this way points
 *  at it — 44 rows saying 'W. G. Lynch' become 44 links in one press. The
 *  form's own rows are linked at once, so it does not wait for the save. */
async function registerAuthor(name, { doc, commit }, patch, rows) {
  const clean = String(name || '').trim()
  if (!clean) return
  const existing = (doc.authors || []).find((a) => a.name === clean || (a.aliases || []).includes(clean))
  const rec = existing || (() => {
    const taken = new Set((doc.authors || []).map((a) => a.tag))
    let tag = handleFor(clean), n = 2
    while (taken.has(tag)) tag = `${handleFor(clean)}${n++}`
    return { id: newId(), tag, name: clean, aliases: [], email: '', orcid: '', note: '' }
  })()
  const link = (xs) => (xs || []).map((a) => (!a.ref && (a.name === clean
    || (rec.aliases || []).includes(a.name)) ? { ...a, ref: rec.id } : a))
  patch({ authors: link(rows) })
  const hits = doc.references.reduce((n, r) => n + (r.authors || []).filter((a) => !a.ref && a.name === clean).length, 0)
  await commit({
    authors: existing ? doc.authors : [...(doc.authors || []), rec],
    references: doc.references.map((r) => ({ ...r, authors: link(r.authors) })),
  }, existing ? tr("rm_link_to_rows", rec.tag, hits) : tr("rm_register_link_rows", rec.tag, hits))
}

registerType('authors', {
  empty: () => [],
  // What a paper wears in the authors class: the people its rows point at.
  keys: (v) => list(v).filter((a) => a?.ref).map((a) => a.ref),
  text: (v, ctx) => authorList(ctx.doc, { authors: v }).join(' and '),
  Edit: ({ value, onChange, ctx, patch }) => (
    <AuthorRows value={value || []} doc={ctx.doc} onChange={onChange}
      onRegister={(name) => registerAuthor(name, ctx, patch, value)}
      onOpenAuthor={(id) => ctx.openClass?.('authors', id)} />
  ),
})

/** A key you typed is yours. One you never touched, on a NEW paper, writes
 *  itself as the fields that make it arrive — the papers already in the list
 *  keep the names their files are under. Two papers may share a key (same
 *  author, journal and year); that is said, not refused. */
function CiteKey({ value, onChange, ctx, rec, draft }) {
  const typed = useRef(false)
  const suggested = citeKeyFor(ctx.doc, rec)
  const rule = ruleFor(rec, ctx.doc?.settings)
  useEffect(() => { typed.current = false }, [rec.id])
  useEffect(() => {
    if (draft && !typed.current && suggested && value !== suggested) onChange(suggested)
  }, [draft, suggested])   // eslint-disable-line react-hooks/exhaustive-deps
  const taken = String(value || '').trim()
    && (ctx.doc?.references || []).some((r) => r.citeKey === String(value).trim() && r.id !== rec.id)
  return (
    <>
      <input className="rl-in rl-mono" style={{ width: 300 }} value={value || ''}
        onChange={(e) => { typed.current = true; onChange(e.target.value) }}
        placeholder={suggested || 'JAlmeid_ApJ_1983'} />
      <button type="button" className="rl-btn" disabled={!suggested || value === suggested}
        title={`${rule} → ${suggested || ''}`}
        onClick={() => { typed.current = true; onChange(suggested) }}>{tr("rm_auto")}</button>
      <span className="rl-hint rl-mono">{rule}</span>
      {taken && <span className="rl-warn">{tr("rm_key_taken")}</span>}
    </>
  )
}
registerType('citekey', {
  Edit: (p) => <CiteKey {...p} />,
  tidy: (v) => String(v || '').trim(),
})

registerType('maintags', {
  empty: () => [],
  text: (v) => list(v).filter(Boolean).join(' '),
  Edit: ({ value, onChange, ctx, rec, patch }) => {
    // This service's tags and every other's (note, activities, …), one per tag
    // whatever its case.
    const shared = useSharedTags()
    const options = uniqueTags([...[...new Set((ctx.doc?.references || []).flatMap(tagsOf))].sort(), ...shared])
    return (
      <TagRows value={value || []} options={options} main={mainTag(rec)}
        onMain={(t) => patch({ mainTag: t })} onChange={onChange} />
    )
  },
  tidy: (v) => [...new Set(list(v).map((x) => String(x).trim()).filter(Boolean))],
})

/** A tab of papers in a given order — what a count you press opens. */
const idsTab = (ctx, id, label, ids) => ctx.openTab?.({ id, kind: 'items', ids, label })

registerType('cites', {
  empty: () => [],
  text: () => '',
  sort: (v) => citesOf({ cites: v }).length || null,
  // A count you can press: the number is also the way to the papers it counts,
  // in the order the citation numbers give them.
  cell(v, ctx) {
    const r = ctx.rec
    const linked = linkedCites(r)
    if (!linked.length) return citesOf(r).length || D
    const ids = [...linked].sort((x, y) => (Number(x.n) || 999) - (Number(y.n) || 999)).map((c) => c.ref)
    return (
      <button type="button" className="rl-lnk" title={tr("rm_cited_by_this")}
        onClick={(e) => { e.stopPropagation(); idsTab(ctx, `cites:${r.id}`, `${refLabel(r)} →`, ids) }}>{linked.length}</button>
    )
  },
  Edit: ({ value, onChange, ctx, rec }) => (
    <CiteRows value={value || []} refs={ctx.doc?.references || []} mine={rec.id}
      onChange={onChange} onOpen={(id) => ctx.openItem?.(id)}
      // From what is in the form, not what was saved: a row you just linked
      // belongs in the group you open.
      onGroup={() => idsTab(ctx, `cites:${rec.id}`, `${refLabel(rec)} →`,
        [...linkedCites({ cites: value })]
          .sort((x, y) => (Number(x.n) || 999) - (Number(y.n) || 999)).map((c) => c.ref))} />
  ),
  // A paper other papers cite is taken out of their lists by keeping the line
  // and dropping the link — a citation you cannot link is still a citation.
  unlink: (v, id) => (list(v).some((c) => c.ref === id) ? list(v).map((c) => (c.ref === id ? { ...c, ref: '' } : c)) : v),
})

/** Who cites each paper, counted once per document rather than per row. */
const CITED = new WeakMap()
export function citedBy(doc) {
  if (!doc) return new Map()
  if (!CITED.has(doc)) {
    const m = new Map()
    for (const r of doc.references || []) {
      for (const c of linkedCites(r)) m.set(c.ref, [...(m.get(c.ref) || []), r])
    }
    CITED.set(doc, m)
  }
  return CITED.get(doc)
}
registerType('citedby', {
  text: (v) => (v ? String(v) : ''),
  sort: (v) => v || null,
  cell(v, ctx) {
    if (!v) return D
    const r = ctx.rec
    return (
      <button type="button" className="rl-lnk" title={tr("rm_citing_this")}
        onClick={(e) => {
          e.stopPropagation()
          const ids = [...(citedBy(ctx.doc).get(r.id) || [])]
            .sort((a, b) => String(a.citeKey || '').localeCompare(String(b.citeKey || ''))).map((x) => x.id)
          idsTab(ctx, `by:${r.id}`, `→ ${refLabel(r)}`, ids)
        }}>{v}</button>
    )
  },
  Show: ({ ctx, rec }) => <CitedBy refs={ctx.doc?.references || []} mine={rec.id} onOpen={(id) => ctx.openItem?.(id)} />,
})

/** The places kept of one source. A part is a reference of its own, so this
 *  is read off the list rather than stored — nothing to keep in step. */
registerType('parts', {
  text: (v) => (v ? String(v) : ''),
  sort: (v) => v || null,
  cell(v, ctx) {
    if (!v) return D
    const r = ctx.rec
    return (
      <button type="button" className="rl-lnk" title={tr("rm_parts_of_this")}
        onClick={(e) => {
          e.stopPropagation()
          idsTab(ctx, `parts:${r.id}`, `${refLabel(r)} ⊃`, partsOf(ctx.doc, r.id).map((x) => x.id))
        }}>{v}</button>
    )
  },
  Show: ({ ctx, rec }) => {
    const parts = partsOf(ctx.doc, rec.id)
    if (!parts.length) return <span className="rl-hint">{tr("rm_none")}</span>
    return (
      <div className="rl-rows">
        <div className="rl-rrow" style={{ flexWrap: 'wrap' }}>
          {parts.map((x) => (
            <span key={x.id} className="rl-tag">
              <button type="button" className="rl-lnk" onClick={() => ctx.openItem?.(x.id)}
                title={x.title || ''}>{x.locator || refLabel(x)}</button>
            </span>
          ))}
        </div>
        <div className="rl-rrow">
          <button type="button" className="rl-btn"
            onClick={() => idsTab(ctx, `parts:${rec.id}`, `${refLabel(rec)} ⊃`, parts.map((x) => x.id))}>
            {tr("rm_open_group", parts.length)}</button>
        </div>
      </div>
    )
  },
})

registerType('paste', {
  Edit: ({ ctx, patch, rec }) => {
    const jrns = ctx.doc?.journals || []
    return (
      <PasteBox say={ctx.say} onTake={(got) => {
        const { author, ...rest } = got
        patch({
          ...rest,
          // The parser reads ONE string; this form keeps rows.
          authors: splitAuthors(author).map((n) => ({ name: n, ref: '', corr: false })),
          // A journal we already know is linked to its record.
          journal: jrns.find((j) => String(j.name || '').toLowerCase() === (got.journal || '').toLowerCase())?.id
            || got.journal || rec.journal,
        })
      }} />
    )
  },
})

// ─── an author ──────────────────────────────────────────────────────────────
/** The papers an author is on, by where they stand. Not exclusive: a first
 *  author can be the corresponding one, and both lists say so. */
export function papersOf(doc, id) {
  return (doc?.references || []).filter((r) => authorRows(r).some((x) => x.ref === id))
}
export const inRoleOf = (doc, id, role) => papersOf(doc, id).filter((r) => autRoles(r, id).includes(role))
/** Every author's counts — papers, 1st, 2nd, corr., the rest — in one pass. */
const STATS = new WeakMap()
export function authorStats(doc) {
  if (!doc) return new Map()
  if (!STATS.has(doc)) {
    const m = new Map()
    for (const r of doc.references || []) {
      const seen = new Set()
      for (const a of authorRows(r)) {
        if (!a.ref || seen.has(a.ref)) continue
        seen.add(a.ref)
        const s = m.get(a.ref) || { count: 0, first: 0, second: 0, corr: 0, other: 0 }
        s.count += 1
        for (const role of autRoles(r, a.ref)) s[role] += 1
        m.set(a.ref, s)
      }
    }
    STATS.set(doc, m)
  }
  return STATS.get(doc)
}

registerType('rolecount', {
  text: (v) => (v ? String(v) : ''),
  sort: (v) => v || 0,
  // On an author's row every count is a way in: press 1st and you get the
  // papers they lead, not all of them.
  cell(v, ctx) {
    if (!v) return D
    const a = ctx.rec
    const role = ctx.field.role
    // The list is worked out when pressed: 1,971 rows drawn should not each
    // go through every paper.
    return (
      <button type="button" className="rl-lnk" title={`${a.fullName || a.name} · ${ROLE_LABEL[role]}`}
        onClick={(e) => {
          e.stopPropagation()
          const ids = inRoleOf(ctx.doc, a.id, role).sort((x, y) => (Number(y.year) || 0) - (Number(x.year) || 0)).map((r) => r.id)
          idsTab(ctx, `aut:${a.id}:${role}`, `${a.tag || a.name} ${ROLE_LABEL[role]}`, ids)
        }}>{v}</button>
    )
  },
})

const ROLES = [['first', tr("rm_role_first")], ['second', tr("rm_role_second")], ['corr', 'corresponding'], ['other', tr("rm_role_other")]]
registerType('authorpapers', {
  Show: ({ ctx, rec }) => {
    const mine = papersOf(ctx.doc, rec.id)
    const open = (role) => idsTab(ctx, `aut:${rec.id}:${role}`, `${rec.tag || rec.name} ${ROLE_LABEL[role]}`,
      inRoleOf(ctx.doc, rec.id, role).map((r) => r.id))
    return (
      <div className="rl-rows">
        <div className="rl-rrow">
          {ROLES.map(([role, label]) => {
            const n = inRoleOf(ctx.doc, rec.id, role).length
            return (
              <span key={role} className="rl-hint">
                {label}{' '}
                {n ? <button type="button" className="rl-lnk" onClick={() => open(role)}>{n}</button> : '0'}
              </span>
            )
          })}
          <span className="rl-hint">{tr("rm_all_n_papers", mine.length)}</span>
        </div>
        {mine.slice(0, 14).map((r) => (
          <div key={r.id} className="rl-rrow">
            <button type="button" className="rl-lnk" onClick={() => ctx.openItem?.(r.id)}>{refLabel(r)}</button>
            <span className="rl-hint">{autRoles(r, rec.id).map((x) => ROLE_LABEL[x]).filter(Boolean).join(' · ')}</span>
          </div>
        ))}
        {mine.length > 14 && <span className="rl-hint">{tr("rm_all_n_papers_more", mine.length)}</span>}
      </div>
    )
  },
})

/** A text field with a button beside it that writes ANOTHER field from it —
 *  the full name gives the short one, a BibTeX name gives either. */
export function NameWith({ value, onChange, rec, patch, width = 280, mono, placeholder, buttons = [] }) {
  return (
    <>
      <input className={`rl-in${mono ? ' rl-mono' : ''}`} style={{ width }} value={value || ''}
        placeholder={placeholder} onChange={(e) => onChange(e.target.value)} />
      {buttons.map(([label, title, make, enabled]) => (
        <button key={label} type="button" className="rl-btn" title={title}
          disabled={!(enabled ? enabled(rec) : String(value || '').trim())}
          onClick={() => patch(make(rec))}>{label}</button>
      ))}
    </>
  )
}

/** A web reference, read by the service (backend/webread.py). The first
 *  reading fills what is empty — the title, a start at the key information —
 *  and keeps the hash and the time. A later one only compares: a different
 *  hash marks the page changed, and nothing the person wrote is touched
 *  until they take the new reading. */
function WebFetch({ rec, patch }) {
  const [state, setState] = useState({ busy: false, msg: '' })
  const read = async () => {
    setState({ busy: true, msg: '' })
    try {
      const r = await fetch(`${PORTAL_BASE}/api/fetch`, { method: 'POST',
        headers: { 'Content-Type': 'application/json', ...authHeaders() }, body: JSON.stringify({ url: rec.url }) })
      const got = await r.json().catch(() => ({}))
      if (!r.ok) return setState({ busy: false, msg: got.detail || `${r.status}` })
      if (!rec.hash) {
        patch({ hash: got.hash, fetched: got.fetched, fetchedTime: got.fetchedTime,
          ...(String(rec.title || '').trim() ? {} : { title: got.title }),
          ...(String(rec.keyInfo || '').trim() ? {} : { keyInfo: got.keyInfo }) })
        return setState({ busy: false, msg: tr("rm_fetch_done") })
      }
      if (got.hash === rec.hash) {
        patch({ changedAt: '', newHash: '' })
        return setState({ busy: false, msg: tr("rm_fetch_same", `${got.fetched} ${got.fetchedTime}`) })
      }
      patch({ changedAt: `${got.fetched} ${got.fetchedTime}`, newHash: got.hash })
      setState({ busy: false, msg: '' })
    } catch (e) {
      setState({ busy: false, msg: String(e.message || e) })
    }
  }
  // Taking the new reading: it is now the one the evidence stands on.
  const take = () => {
    const [d, t] = String(rec.changedAt).split(' ')
    patch({ hash: rec.newHash, fetched: d, fetchedTime: t, changedAt: '', newHash: '' })
  }
  return (
    <>
      <button type="button" className="rl-btn" disabled={state.busy || !String(rec.url || '').trim()}
        title={tr("rm_fetch_hint")} onClick={read}>{tr(rec.hash ? "rm_fetch_again" : "rm_fetch")}</button>
      {rec.changedAt && (
        <>
          <span className="rl-hint" style={{ color: '#b91c1c' }}>{tr("rm_fetch_changed", rec.changedAt)}</span>
          <button type="button" className="rl-btn" title={tr("rm_fetch_take_hint")} onClick={take}>{tr("rm_fetch_take")}</button>
        </>
      )}
      {state.msg && <span className="rl-hint">{state.msg}</span>}
    </>
  )
}
registerType('webfetch', { text: () => '', Edit: WebFetch })

// ─── A web page's figures ───────────────────────────────────────────────────
const SHRINK_AT = 2_000_000
/** Over 2MB, a figure is kept at 2000px on its long side, JPEG at 85 — still
 *  readable, and what is kept stays small. SVG is never touched. */
async function shrink(blob) {
  const bm = await createImageBitmap(blob)
  const k = Math.min(1, 2000 / Math.max(bm.width, bm.height))
  const c = document.createElement('canvas')
  c.width = Math.round(bm.width * k); c.height = Math.round(bm.height * k)
  const g = c.getContext('2d')
  g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height)    // JPEG has no transparency
  g.drawImage(bm, 0, 0, c.width, c.height)
  return new Promise((ok) => c.toBlob(ok, 'image/jpeg', 0.85))
}
const imageSrc = (name) => `${PORTAL_BASE}/api/web-image?name=${encodeURIComponent(name)}`

function WebImages({ value, onChange }) {
  const list = Array.isArray(value) ? value : []
  const [url, setUrl] = useState('')
  const [state, setState] = useState({ busy: false, msg: '' })
  const add = async () => {
    setState({ busy: true, msg: '' })
    try {
      const r = await fetch(`${PORTAL_BASE}/api/web-image`, { method: 'POST',
        headers: { 'Content-Type': 'application/json', ...authHeaders() }, body: JSON.stringify({ url }) })
      if (!r.ok) return setState({ busy: false, msg: (await r.json().catch(() => ({}))).detail || `${r.status}` })
      const hash = r.headers.get('X-Hash')
      const orig = await r.blob()
      const small = orig.size > SHRINK_AT && orig.type !== 'image/svg+xml'
      const keep = small ? await shrink(orig) : orig
      const k = await fetch(`${PORTAL_BASE}/api/web-image?hash=${hash}`, { method: 'PUT', headers: authHeaders(), body: keep })
      const got = await k.json().catch(() => ({}))
      if (!k.ok) return setState({ busy: false, msg: got.detail || `${k.status}` })
      const now = new Date()
      onChange([...list.filter((x) => x.hash !== hash), { name: got.name, src: url, hash, size: orig.size,
        kept: got.size, shrunk: small, at: `${now.toISOString().slice(0, 10)} ${now.toTimeString().slice(0, 5)}` }])
      setUrl('')
      setState({ busy: false, msg: small ? tr("rm_img_shrunk", Math.round(orig.size / 1e5) / 10, Math.round(got.size / 1e5) / 10) : '' })
    } catch (e) {
      setState({ busy: false, msg: String(e.message || e) })
    }
  }
  return (
    <div className="rl-rows">
      {list.map((x) => (
        <div key={x.hash} className="rl-rrow" style={{ alignItems: 'flex-start', gap: 8 }}>
          <a href={imageSrc(x.name)} target="_blank" rel="noreferrer">
            <img src={imageSrc(x.name)} alt="" style={{ width: 96, height: 72, objectFit: 'contain', border: '1px solid var(--rk-line)', background: '#fff' }} />
          </a>
          <span className="rl-hint" style={{ flex: 1, minWidth: 0, overflowWrap: 'anywhere' }}>
            <a href={x.src} target="_blank" rel="noreferrer">{x.src}</a><br />
            {x.at} · {tr(x.shrunk ? "rm_img_kept_shrunk" : "rm_img_kept", Math.round((x.kept || 0) / 1e3))} · <span className="rl-mono" title={tr("rm_img_hash_hint")}>{String(x.hash).slice(0, 12)}</span>
          </span>
          <RackX title={tr("rm_img_remove")} onClick={() => onChange(list.filter((y) => y !== x))} />
        </div>
      ))}
      <div className="rl-rrow">
        <input className="rl-in" style={{ flex: 1 }} placeholder="https://…/figure.png" value={url}
          onChange={(e) => setUrl(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter' && url.trim()) { e.preventDefault(); add() } }} />
        <button type="button" className="rl-btn" disabled={state.busy || !url.trim()} onClick={add}>{tr("rm_img_add")}</button>
        {state.msg && <span className="rl-hint">{state.msg}</span>}
      </div>
    </div>
  )
}
registerType('webimages', { text: (v) => (Array.isArray(v) ? v.map((x) => x.src).join(' ') : ''), Edit: WebImages })
