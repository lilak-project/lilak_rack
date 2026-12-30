import './strings.js'
import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { tr } from 'lilak-ui/i18n.jsx'
import KitIcon from 'lilak-ui/icons.jsx'
import { List } from 'lilak-ui/components/Select.jsx'
import { IC, IC_ROW } from './iconsize.js'
import { press } from './press.js'
import { Ico, RackX } from './iconbutton.jsx'
import { linkProject, openInService, PORTAL_PROJECT, PORTAL_SERVICE, SHARE } from './portal.js'
import { backlinksOf, openLink, refLabelOf, refTarget, useNote, useService } from './types.jsx'
import { asksFor, linkable, linkBack, linkRecords, linkServices, sameLink } from './linked.js'

/** Does this field stand behind the bar's links button, not in the form? */
export const isLinkField = (fl) => fl.type === 'note' || fl.type === 'backlinks'

/** One of them in the list: its service's icon and colour, its name, what it is to this record; pressed it opens
 *  beside, and the button at its end goes to its own service.
 *  `onDrop`: a link made here by hand, to be taken off again. */
function LinkRow({ link, what, ctx, shut, onDrop }) {
  const { color, icon } = useService(link.svc)
  const here = link.svc === PORTAL_SERVICE.name && link.proj === PORTAL_PROJECT && ctx.openItem
  const row = (
    <button type="button" data-keep style={color ? { '--c': color } : undefined} title={`${link.label}\n${tr('rk_open_beside', link.svc)}`}
      onClick={(e) => { shut(); if (here && !e.metaKey && !e.ctrlKey) ctx.openItem(link.id); else openLink(ctx, link, e) }}>
      <KitIcon name={icon || 'link'} size={IC_ROW} /><span>{link.label}</span><small>{what}</small></button>
  )
  if (here && !onDrop) return row
  return (
    <span className="rl-links-own">{row}
      {!here && <button type="button" data-keep className="rl-links-go" title={tr('rk_open_there', link.svc)} aria-label={tr('rk_open_there', link.svc)}
        onClick={() => { shut(); openInService(link.svc, link.proj, link.id) }}><Ico name="arrow-square-out" /></button>}
      {onDrop && <RackX title={tr('rk_unlink')} onClick={onDrop} />}</span>
  )
}
function ServiceRow({ svc, onClick }) {
  const { color, icon } = useService(svc)
  return (
    <button type="button" data-keep style={color ? { '--c': color } : undefined} onClick={onClick}>
      <KitIcon name={icon || 'link'} size={IC_ROW} /><span>{svc}</span><Ico name="caret-right" /></button>
  )
}

const SHOWN = 40
/** Picking what to link: a service of the share set, then one of its records — the last changed first, found
 *  by any words of its name or date. `only`: that service, asked for by the row pressed. */
function LinkPick({ only, skip, box, onPick, onBack, sized }) {
  const [at, setAt] = useState(only || null)
  const [rows, setRows] = useState(null)       // null: being read, false: not allowed
  const [q, setQ] = useState('')
  const [i, setI] = useState(0)
  const server = !!at && asksFor(at.svc), asked = server ? q.trim() : ''
  useEffect(() => {
    if (!at) return undefined
    let on = true
    // asked again a moment after the typing stops, what is there staying until the answer
    const t = setTimeout(() => linkRecords(at.svc, at.proj, asked).then((r) => { if (on) setRows(r) }).catch(() => { if (on) setRows(false) }), asked ? 250 : 0)
    return () => { on = false; clearTimeout(t) }
  }, [at, asked])
  useEffect(() => { setRows(null); if (at) box.current?.focus() }, [at])   // eslint-disable-line react-hooks/exhaustive-deps
  const words = (server ? '' : q).toLowerCase().split(/\s+/).filter(Boolean)
  const found = at && rows ? rows.filter((r) => !skip(r) && words.every((w) => `${r.label} ${r.date}`.toLowerCase().includes(w))).slice(0, SHOWN) : []
  useEffect(() => { sized(`${at?.svc || ''}:${rows === null ? '…' : found.length}`) })
  const back = () => { if (only || !at) onBack(); else { setAt(null); setQ('') } }
  const keys = (e) => {
    const step = { ArrowDown: 1, ArrowUp: -1 }[e.key]
    if (step) { e.preventDefault(); setI((n) => Math.max(0, Math.min(found.length - 1, n + step))) }
    if (e.key === 'Enter' && !e.nativeEvent.isComposing && found[i]) { e.preventDefault(); onPick(found[i]) }
  }
  return (
    <>
      <span className="lk-select-top">
        <button type="button" className="rl-links-back" title={tr('rk_link_back')} aria-label={tr('rk_link_back')} onClick={back}><Ico name="caret-left" /></button>
        {at ? <input ref={box} className="lk-select-find" value={q} placeholder={tr('rk_link_find', at.svc)} aria-label={tr('rk_link_find', at.svc)}
          onChange={(e) => { setQ(e.target.value); setI(0) }} onKeyDown={keys} /> : <span className="rl-links-ask">{tr('rk_link_where')}</span>}
      </span>
      {!at && linkServices().map((s) => <ServiceRow key={s.svc} svc={s.svc} onClick={() => setAt(s)} />)}
      {at && !found.length && <span className="rl-links-said">{rows === null ? tr('rk_loading') : rows === false ? tr('rk_ref_denied', at.svc, at.proj) : tr('rk_none')}</span>}
      {found.map((r, n) => (
        <button key={r.id} type="button" data-keep className={n === i ? 'at' : ''} title={r.label} onClick={() => onPick(r)}
          ref={n === i ? (el) => el?.scrollIntoView?.({ block: 'nearest' }) : undefined}><span>{r.label}</span><small>{r.date}</small></button>
      ))}
    </>
  )
}

/**
 * The links button on an editor's bar: every record of another service this one is linked with — its note,
 * what points at it from there (`backlinks`), what it points at (`ref`, `refs`: picked in the form, opened from
 * here too), the projects it is in — the same place in every service. The number on it is how many; pressed,
 * they are listed under it: first those its service recommends — the def's own links, and a + for each not there
 * yet (its note, a backlink with `make`, an empty `ref` to pick, a backlink with `pick`) — then those added by
 * hand (`rec.linked`, linked.js), and the button to add one, to any record of the share set. Always there; with
 * nothing in it, faint.
 *
 *   me        { id, label }: this record, as the other end will name it. Without it nothing can be added.
 *   fields    every field of the record (their number does not change while the editor is open)
 *   patch     sets fields of the record (a note made is kept in its field)
 *   projects  [{ svc, proj, id, name }]
 */
export function RackLinks({ fields, rec, patch, ctx, draft, projects = [], me }) {
  const [open, setOpen] = useState(false)
  const [busy, setBusy] = useState(false)
  const btn = useRef(null)
  const menu = useRef(null)
  const box = useRef(null)
  const [pick, setPick] = useState(null)       // being picked: { only?: { svc, proj }, put?: (record) → }
  const [size, sized] = useState('')
  const shut = () => { setOpen(false); setPick(null) }
  useEffect(() => {
    if (!open) return undefined
    const esc = (e) => { if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); shut() } }
    window.addEventListener('keydown', esc, true)
    return () => window.removeEventListener('keydown', esc, true)
  }, [open])
  const applies = (fl) => !fl.when || fl.when(rec, { draft, doc: ctx.doc })
  // A hook for each note field: which fields a record has is fixed in its def.
  const groups = fields.filter((fl) => fl.type === 'note').map((fl) => {
    const n = useNote({ field: fl, value: rec[fl.k], rec, ctx, onChange: (v) => patch({ [fl.k]: v }) })   // eslint-disable-line react-hooks/rules-of-hooks
    const at = (x) => ({ svc: n.svc, proj: n.proj, id: x.id, label: x.title })
    return applies(fl) && { k: fl.k, label: fl.label, svc: n.svc, links: n.found ? [at(n.found)] : [],
      gone: n.ready && !n.found && !!rec[fl.k]?.id,
      make: !n.found && { label: tr('rk_note_create'), title: n.title, off: !n.ready || !n.title, run: async () => at(await n.make()) } }
  }).concat(fields.filter((fl) => fl.type === 'backlinks' && applies(fl)).map((fl) => ({
    k: fl.k, label: fl.label, svc: fl.from.svc, links: backlinksOf(rec, fl, ctx),
    pick: fl.pick && me && { label: fl.label, only: { svc: fl.from.svc, proj: linkProject(fl.from.svc) } },
    make: fl.make?.when(rec, ctx) && { label: fl.make.label, title: fl.make.title, run: () => fl.make.run(rec, ctx) },
  })), fields.filter((fl) => (fl.type === 'ref' || fl.type === 'refs') && applies(fl)).map((fl) => {
    const t = refTarget(fl, ctx.def)
    // An empty one is picked from here as well — unless its own editor does more than set it.
    const empty = ![rec[fl.k]].flat().some((l) => l?.id || l?.label)
    const free = patch && fl.edit === undefined && !fl.disabled?.(rec, { doc: ctx.doc })
    return !t.local && { k: fl.k, label: fl.label, svc: t.svc,
      pick: empty && free && linkable(t.svc) && (SHARE ? SHARE[t.svc] : t.proj) && { label: fl.label, only: { svc: t.svc, proj: t.proj },
        put: (l) => patch({ [fl.k]: fl.type === 'refs' ? [l] : l }) },
      links: [rec[fl.k]].flat().filter((l) => l?.id)
      .map((l) => ({ svc: l.svc || t.svc, proj: l.proj || t.proj, id: l.id, label: refLabelOf(l, fl, ctx) })) }
  }), { k: '+project', label: tr('rk_projects'), svc: 'project_manager', links: projects.map((p) => ({ ...p, label: p.name })) }).filter(Boolean)
  // Once each: a project picked in a field is among those its tags put it in.
  const seen = new Set()
  groups.forEach((g) => { g.links = g.links.filter((l) => { const k = `${l.svc}:${l.id}`; return !seen.has(k) && seen.add(k) }) })
  const makes = groups.map((g) => g.make).filter(Boolean)
  const picks = groups.filter((g) => !g.links.length && !g.make).map((g) => g.pick).filter(Boolean)
  const added = (rec.linked || []).filter((l) => l?.id && !seen.has(`${l.svc}:${l.id}`))
  const own = me && { svc: PORTAL_SERVICE.name, proj: PORTAL_PROJECT, ...me }
  const n = groups.reduce((sum, g) => sum + g.links.length, 0) + added.length
  const gone = groups.some((g) => g.gone)
  const make = async (m) => {
    setBusy(true)
    try {
      const made = await m.run()
      shut()
      if (made) ctx.openRecord?.(made)
    } catch (e) { ctx.say?.(String(e.message || e)) } finally { setBusy(false) }
  }
  // Written here with the record's own save, and on the other end at once; one that cannot be written there
  // (a locked note, no permission) is still linked from here, and said.
  const link = (to, on) => {
    const rest = (rec.linked || []).filter((l) => !sameLink(l, to))
    patch({ linked: on ? [...rest, to] : rest })
    linkBack(to, own, on).then(() => { if (to.svc === own.svc) ctx.reload?.() })
      .catch((e) => ctx.say?.(tr('rk_link_one_end', to.svc, String(e.message || e))))
  }
  const picked = ({ svc, proj, id, label }) => {
    const l = { svc, proj, id, label }
    if (pick.put) pick.put(l); else link(l, true)
    setPick(null)
  }
  const taken = (r) => seen.has(`${r.svc}:${r.id}`) || added.some((l) => sameLink(l, r)) || (own && sameLink(r, own))
  const none = !n && !gone && !makes.length && !picks.length && !me
  const title = tr(none ? 'rk_links_none' : n || gone ? 'rk_links' : 'rk_links_add')
  return (
    <>
      <button ref={btn} type="button" data-keep className={`rl-btn rl-to rl-links${n > 0 ? ' rl-linked' : ''}${open ? ' on' : ''}`} title={title} aria-label={title}
        aria-expanded={open} disabled={none} {...press(() => setOpen(!open && !none))}>
        <KitIcon name="link-simple" size={IC} />{n > 0 && <span>{n}</span>}{gone ? <span className="rl-warn">!</span> : !n && !none && <i aria-hidden="true">+</i>}</button>
      {/* In the bar but at its end: beside the button it would part it from the next one. */}
      {open && createPortal(
        <List role="group" className="rl-links-list" anchor={btn} menu={menu} shut={shut} box={box} min={pick ? 340 : 0} n={pick ? size : `${n} ${makes.length} ${picks.length}`} max={420}>
          {pick ? <LinkPick only={pick.only} skip={taken} box={box} onPick={picked} onBack={() => setPick(null)} sized={sized} /> : <>
          {groups.map((g) => g.links.map((l) => <LinkRow key={`${g.k}:${l.svc}:${l.id}`} link={l} what={g.label} ctx={ctx} shut={shut} />))}
          {gone && <span className="rl-warn">{tr('rk_note_gone')}</span>}
          {makes.map((m) => (
            <button key={m.label} type="button" className="rl-links-make" disabled={busy || m.off} title={m.title} onClick={() => make(m)}>
              <Ico name="plus" /><span>{m.label}</span></button>
          ))}
          {picks.map((p) => (
            <button key={p.label} type="button" className="rl-links-make" onClick={() => setPick(p)}>
              <Ico name="plus" /><span>{tr('rk_link_pick', p.label)}</span></button>
          ))}
          {added.length > 0 && <span className="rl-links-head">{tr('rk_links_added')}</span>}
          {added.map((l) => <LinkRow key={`+${l.svc}:${l.id}`} link={l} what={l.svc} ctx={ctx} shut={shut} onDrop={me && (() => link(l, false))} />)}
          {me && (
            <button type="button" className="rl-links-make rl-links-add" onClick={() => setPick({})}>
              <Ico name="plus" /><span>{tr('rk_link_add')}</span></button>
          )}
          </>}
        </List>, btn.current.closest('.rl-acts') || btn.current.parentElement)}
    </>
  )
}
