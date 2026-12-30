import './strings.js'
import { useEffect, useMemo, useRef, useState } from 'react'
import { RackActions } from './actions.jsx'
import { RackField } from './fields.jsx'
import { typeOf } from './types.jsx'
import { ctxFor, labelOf, wornBy, valueOf, favField, isFav, withFav } from './schema.js'
import { useRackKeys } from './hooks.js'
import { newId, PORTAL_SERVICE, PORTAL_BASE, load, save as keep, whileLeaving } from './portal.js'
import { useProjects, projectWears } from './tags.js'
import { tr } from 'lilak-ui/i18n.jsx'
import KitIcon from 'lilak-ui/icons.jsx'
import { IC } from './iconsize.js'
import { chainKey, flowFor, flowSteps, withFlow } from './chain.js'
import { Ico } from './iconbutton.jsx'
import { RackLinks, isLinkField } from './links.jsx'
import { keepsLinks } from './linked.js'

/**
 * The editor for one [항목] — or one stored [클래스] record — built from its
 * declared fields. Each field is its type's widget under its label, and the
 * kit's bar sits at the top.
 *
 *   fields       what to show; the item's by default
 *   cls          the class, when the record is one of a stored class's
 *   rec          the record, or null for a draft
 *   onSave(patch, said) → Promise<boolean>   the service's whole-document save
 *
 * A widget is handed the value and, besides, the whole record (`rec`), a way
 * to change several fields at once (`patch`) and whether it is a draft — what
 * a cite key worked out from the other fields, or a paste box that fills them,
 * needs.
 *
 * A field with `edit: false` is shown in the table but not here; `edit:
 * (props) => node` replaces the widget for that one field. A computed field
 * (`get`) is left out unless its type can Show it (a folder, a cited-by list).
 * `when(rec, { draft })` shows a field only then; `disabled(rec)` greys it out
 * (shown, not to be changed — a trip, for a meeting joined online); `store: false` is a helper
 * that is never saved; `default` is what a new record starts with; `bar: true` puts the field
 * first on the button row instead of in the form — only for the one that says what the record is.
 *
 * Deleting a record also unhooks every link in this document that pointed at
 * it, so a ref never points at nothing.
 */
/** Fields in a row with the same `group` share one line of the form. */
function segments(fields) {
  const out = []
  for (const fl of fields) {
    const last = out[out.length - 1]
    if (fl.group && last?.group === fl.group) last.fields.push(fl)
    else out.push({ group: fl.group || '', fields: [fl] })
  }
  return out
}

/** Taking items out of the document, and every trace of them with them: links
 *  from other items (refs to this list, and any type that can let go of an id
 *  — a citation row keeps its text), and their places in lists. */
export function dropItems(def, doc, recs) {
  const key = def.item.key
  // The records themselves are what go — not "whatever has this id", which is
  // every record when they have none (assets are known by their 자산번호).
  const drop = new Set(recs)
  const gone = new Set(recs.map((r) => r.id).filter(Boolean))     // what links point at
  let items = (doc[key] || []).filter((x) => !drop.has(x))
  const hooked = def.item.fields.filter((fl) => typeOf(fl).unlink
    || ((fl.type === 'ref' || fl.type === 'refs') && (!fl.to || fl.to === 'self' || fl.to === key)))
  if (hooked.length) {
    items = items.map((it) => {
      let out = it
      for (const fl of hooked) {
        const T = typeOf(fl)
        for (const id of gone) {
          const v = out[fl.k]
          if (T.unlink) { const next = T.unlink(v, id); if (next !== v) out = { ...out, [fl.k]: next } }
          else if (Array.isArray(v) && v.some((l) => l?.id === id)) out = { ...out, [fl.k]: v.filter((l) => l?.id !== id) }
          else if (v?.id === id) out = { ...out, [fl.k]: null }
        }
      }
      return out
    })
  }
  const patch = { [key]: items }
  const idk = def.item.id || 'id'
  const goneKeys = new Set(recs.map((r) => r[idk]))
  for (const c of def.classes.filter((x) => x.list)) {
    patch[c.k] = (doc[c.k] || []).map((l) => (
      (l[c.list.ids] || []).some((id) => goneKeys.has(id))
        ? { ...l, [c.list.ids]: l[c.list.ids].filter((id) => !goneKeys.has(id)) } : l))
  }
  return patch
}

/** A copy of an item, its dates moved `days` later: what it says, not what it
 *  is — no id, nothing computed, and no field marked `clone: false` (a name
 *  made from the date, which the copy makes anew). */
const shiftDay = (d, n) => {
  const t = new Date(`${String(d).slice(0, 10)}T00:00:00Z`)
  if (Number.isNaN(t.getTime())) return d
  t.setUTCDate(t.getUTCDate() + n)
  return t.toISOString().slice(0, 10)
}
export function cloneOf(def, rec, days = 0, fields = def.item.fields) {
  const out = {}
  for (const fl of fields) {
    if (fl.get || fl.store === false || fl.clone === false || fl.k === def.item.id) continue
    const v = rec[fl.k]
    if (v === undefined) continue
    out[fl.k] = days && fl.type === 'date' && v ? shiftDay(v, days) : JSON.parse(JSON.stringify(v))
  }
  return out
}

/** The favourite star: filled when it is one. */
const Star = ({ on }) => <KitIcon name="star" size={IC} weight={on ? 'fill' : 'bold'} />
/** The star a row wears: an item's, a tag's. Pressing it does not press the row. */
export const RackStar = ({ on, onToggle }) => (
  <button type="button" className={`rl-fav${on ? ' on' : ''}`} title={on ? tr('rk_fav_remove') : tr('rk_fav_add')}
    onClick={(e) => { e.stopPropagation(); onToggle() }}><Star on={on} /></button>
)

export function RackItemEditor({
  def, doc, rec, fields: fieldsIn, listKey, noun, cls, ctx: extra = {},
  onSave, onCreated, onDeleted, onRenamed, onCancel, onClone, canDelete = true, actions, seed, guard, occ, onStep,
}) {
  const fields = fieldsIn || def.item.fields
  const key = listKey || def.item.key
  const isItem = key === def.item.key
  const own = isItem ? def.item : (cls || {})
  const blank = useMemo(() => Object.fromEntries(fields.filter((f) => !f.get && f.store !== false)
    .map((f) => [f.k, f.default ?? typeOf(f).empty()])), [fields])
  const draft = !rec
  // A draft may start with values already in it (a day picked on a calendar).
  const fresh = useMemo(() => ({ ...blank, ...(seed || {}) }), [blank, seed])
  const [f, setF] = useState(rec || fresh)
  // The form as the document last had it, and as it was when it was opened.
  const saved = useRef(rec || fresh)
  const opened = useRef(rec || fresh)
  const fRef = useRef(f)
  fRef.current = f
  const same_ = (a, b) => JSON.stringify(a) === JSON.stringify(b)
  // The record changed in the document (a save landed, someone else saved):
  // take it — unless you are in the middle of changing it, which wins.
  // Asked of the form as it will be, not as this render saw it: a field that fills itself in
  // as it mounts (reports' plan picked for the same trip) patches the form in its own effect,
  // which runs BEFORE this one — a plain setF(rec) here threw that patch away.
  useEffect(() => {
    const was = saved.current
    setF((st) => (same_(st, was) ? (rec || fresh) : st))
    saved.current = same_(fRef.current, was) ? (rec || fresh) : was
  }, [rec, fresh])   // eslint-disable-line react-hooks/exhaustive-deps

  const tidy = (r) => {
    const out = { ...r }
    for (const fl of fields) {
      if (fl.get || fl.store === false) { delete out[fl.k]; continue }   // computed or a helper: never stored
      out[fl.k] = typeOf(fl).tidy(r[fl.k], fl)
    }
    // What a record can work out for itself — a naming rule — fills in last.
    return own.fill ? own.fill(out, doc) : out
  }
  const label = isItem ? labelOf(def, f) : String((cls?.rowLabel ? cls.rowLabel(f) : f.name) || '')
  const missing = fields.filter((fl) => fl.required && !typeOf(fl).text(f[fl.k], ctxFor(def, doc, fl, extra)).trim())
  const why = missing.length ? tr("rk_required", missing.map((x) => x.label).join(', '))
    : (own.check ? own.check(tidy(f), doc, rec) || '' : '')
  const what = noun || def.item.noun
  // The record in the document this form edits. Records older than the kit
  // may have no id (a journal is known by its name), so it is the record
  // itself that is looked for, not an id every one of them would share.
  const same = (x) => (rec?.id ? x.id === rec.id : x === rec)

  // ⌘S saves and stays; leaving is ⌥W's.
  useRackKeys({ onSave: () => (draft ? create() : save(false)) })

  // `item.autoCreate`: no 등록 — a draft becomes a record by itself once anything
  // in it is typed (as a record saves itself), and stays in the same editor.
  const autoCreate = isItem && !!def.item.autoCreate
  // The creation in flight (a second ask waits for it, never makes another), and
  // what it made: { r, list } — the record and the list the document then held.
  const making = useRef(null)
  const made = useRef(null)
  function create() {
    if (made.current) return Promise.resolve(true)
    if (making.current) return making.current
    if (why) return Promise.resolve(false)
    making.current = (async () => {
      try {
        const snap = fRef.current
        const now = new Date().toISOString()
        const r = { ...tidy(snap), id: newId(), createdAt: now, updatedAt: now }
        const patch = { [key]: [r, ...(doc[key] || [])] }
        Object.assign(patch, own.onSave?.(r, null, { ...doc, ...patch }) || {})
        if (!(await onSave(patch, tr(autoCreate ? 'rk_autosaved' : 'rk_created_x', what, label)))) return false
        if (autoCreate) {
          made.current = { r, list: patch[key] }
          // This form is that record from now on: its id at once (what is typed
          // meanwhile saves onto it, never as a second one), and revert goes back
          // to the empty form AS this record.
          const ids = { id: r.id, createdAt: r.createdAt, updatedAt: r.updatedAt }
          opened.current = { ...opened.current, id: r.id, createdAt: r.createdAt }
          saved.current = { ...snap, ...ids }
          setF((st) => ({ ...st, ...ids }))
          // At once in the ref too: onCreated's step asks settle() before the next render, and a
          // form short of its id there read as changed — saved again over the old version, refused
          // (409), and the tab stayed a draft whose later typing was never saved.
          fRef.current = { ...fRef.current, ...ids }
        }
        onCreated?.(r, autoCreate)
        return true
      } finally {
        making.current = null
      }
    })()
    return making.current
  }
  // `base`, `list`: the record and the list it is in, when the document this
  // editor was handed does not hold it yet (a draft just made, closing at once).
  async function save(auto, base = rec, list = doc[key] || []) {
    if (why) return false
    const snap = fRef.current
    // The record keeps its own id and birth whatever the form holds (a revert
    // to the empty form, a field that never had them).
    const r = { ...tidy(snap), ...(base?.id ? { id: base.id } : {}), ...(base?.createdAt ? { createdAt: base.createdAt } : {}),
      updatedAt: new Date().toISOString() }
    const hit = (x) => (base?.id ? x.id === base.id : x === base)
    const patch = { [key]: list.map((x) => (hit(x) ? r : x)) }
    // A class record pointed at BY NAME: renaming it travels to every item
    // that wears it — or they would be wearing a name nobody has.
    if (!isItem && cls?.keyBy !== 'id' && rec?.name && r.name !== rec.name) {
      const field = cls && wornBy(def, cls)
      if (field) {
        patch[def.item.key] = (doc[def.item.key] || []).map((it) => {
          const v = it[field.k]
          if (Array.isArray(v)) return v.includes(rec.name) ? { ...it, [field.k]: v.map((x) => (x === rec.name ? r.name : x)) } : it
          return v === rec.name ? { ...it, [field.k]: r.name } : it
        })
      }
    }
    Object.assign(patch, own.onSave?.(r, base, { ...doc, ...patch }) || {})
    if (await onSave(patch, auto ? tr('rk_autosaved', what, label) : tr('rk_saved_one', what, label))) {
      saved.current = snap
      if (same_(fRef.current, snap)) dropDraft()
      onRenamed?.(r)
      return true
    }
    holdDraft.current?.()
    return false
  }

  // Saving is not a step you take: a record you change saves itself a moment
  // after you stop, and before its editor closes. A draft still waits for 등록
  // (a half-filled form is not yet a record), and a record that fails its
  // checks waits, saying why.
  const dirty = !draft && !same_(f, saved.current)
  // A row added and still empty is nothing to save yet: the save would drop it (tidy)
  // from under whoever is about to type in it.
  const worth = (x) => !same_(tidy(x), tidy(saved.current))
  useEffect(() => {
    if (!dirty || why || !worth(f)) return undefined
    const t = setTimeout(() => save(true), 800)
    return () => clearTimeout(t)
  }, [f, rec])   // eslint-disable-line react-hooks/exhaustive-deps
  const typed = autoCreate && draft && !same_(f, fresh)
  useEffect(() => {
    if (!typed || why) return undefined
    // Made, but its tab could not become the record's (typed on while it was being made): again.
    const t = setTimeout(() => (made.current ? onCreated?.(made.current.r, true) : create()), 800)
    return () => clearTimeout(t)
  }, [f, typed])   // eslint-disable-line react-hooks/exhaustive-deps
  const flush = useRef(null)
  flush.current = () => {
    if (!draft && !why && !same_(fRef.current, saved.current) && worth(fRef.current)) save(true)
    else if (typed && !made.current) create()
  }
  useEffect(() => () => flush.current?.(), [])
  // #36: the page can go without this editor ever being taken down — the portal drops a
  // service's frame when you open another, the browser tab is closed or hidden — and the
  // cleanup above never runs. So the page going away (or out of sight) saves too, its
  // request kept alive past the page (portal.js whileLeaving), and what is typed waits in
  // the browser as a draft until a save of it lands.
  useEffect(() => {
    const go = () => { holdDraft.current?.(); whileLeaving(() => flush.current?.()) }
    const hid = () => { if (document.visibilityState === 'hidden') go() }
    window.addEventListener('pagehide', go)
    document.addEventListener('visibilitychange', hid)
    return () => { window.removeEventListener('pagehide', go); document.removeEventListener('visibilitychange', hid) }
  }, [])
  // The draft: { f: the form, base: the record's updatedAt it was typed over }. Kept when
  // the page goes with changes unsaved and when a save fails; gone once nothing is unsaved.
  // Opened again, it comes back only over the same record it was typed on — a record saved
  // since (that save itself, landed after all, or someone else's) wins, and the draft goes.
  const draftKey = !draft && rec?.id ? `rk:draft:${PORTAL_BASE}:${key}:${rec.id}` : null
  const holdDraft = useRef(null)
  holdDraft.current = () => {
    if (draftKey && !same_(fRef.current, saved.current)) keep(draftKey, { f: fRef.current, base: rec?.updatedAt || '' })
  }
  const dropDraft = () => { try { if (draftKey) localStorage.removeItem(draftKey) } catch { /* no storage */ } }
  useEffect(() => {
    const d = draftKey && load(draftKey, null)
    if (!d?.f) return
    const bare = (x) => JSON.stringify({ ...x, updatedAt: 0 })
    if (d.base !== (rec.updatedAt || '') || bare(d.f) === bare(rec)) { dropDraft(); return }
    setF(d.f)
  }, [draftKey])   // eslint-disable-line react-hooks/exhaustive-deps
  // Back to what is stored (a save landed, a revert): no draft. Not on opening — a draft
  // just brought back is not yet in the form when this first runs.
  const wasDirty = useRef(false)
  useEffect(() => { if (wasDirty.current && !dirty) dropDraft(); wasDirty.current = dirty }, [dirty])   // eslint-disable-line react-hooks/exhaustive-deps
  // Closing saves first, by this button or the tab's ×. A save that fails, or
  // a record that fails its checks, keeps the form open: what was typed is not
  // lost, and the bar or the foot of the page says why.
  const settle = useRef(null)
  // A draft making itself: wait for it (a failed one keeps the tab open), then
  // save onto it what was typed while it was being made.
  settle.current = async () => {
    if (!(typed || making.current || (made.current && draft))) return !dirty || save(true)
    if (!(await create())) return false
    const m = made.current
    return !m || !draft || same_(fRef.current, saved.current) || save(true, m.r, (doc[key] || []).some((x) => x.id === m.r.id) ? doc[key] : m.list)
  }
  // Again when a made draft becomes its record (the tab took the record's id).
  useEffect(() => {
    guard?.(() => settle.current())
    return () => guard?.(null)
  }, [rec?.id])   // eslint-disable-line react-hooks/exhaustive-deps
  async function remove() {
    const patch = isItem ? dropItems(def, doc, [rec]) : { [key]: (doc[key] || []).filter((x) => !same(x)) }
    // Items pointing at it by id keep its name, as text — the way a name
    // typed before it had a record reads.
    const field = !isItem && cls?.keyBy === 'id' && rec?.id && wornBy(def, cls)
    if (field && (field.type === 'class' || field.type === 'classes')) {
      const as = (v) => (v === rec.id ? rec.name || '' : v)
      patch[def.item.key] = (doc[def.item.key] || []).map((it) => {
        const v = it[field.k]
        if (Array.isArray(v)) return v.includes(rec.id) ? { ...it, [field.k]: v.map(as) } : it
        return v === rec.id ? { ...it, [field.k]: as(v) } : it
      })
    }
    // A repeating record (calendar.repeat): its changed days go with it; one
    // changed day going leaves that day out of its series, as Google does.
    const cal = def.calendar
    if (isItem && cal?.series && rec) {
      const S = cal.series, O = cal.seriesDate, R = cal.repeat
      const list = patch[key] || doc[key] || []
      const of = rec[S]?.id ?? rec[S]
      if (rec[R]?.rule) patch[key] = list.filter((x) => (x[S]?.id ?? x[S]) !== rec.id)
      else if (of && rec[O]) {
        patch[key] = list.map((x) => (x.id === of && x[R]?.rule
          ? { ...x, [R]: { ...x[R], ex: [...new Set([...(x[R].ex || []), String(rec[O]).slice(0, 10)])].sort() } } : x))
      }
    }
    Object.assign(patch, own.onDelete?.(f, { ...doc, ...patch }) || {})
    if (await onSave(patch, tr("rk_deleted_x", what, label))) onDeleted?.(f)
  }

  const shown = fields.filter((fl) => fl.edit !== false && !isLinkField(fl) && (!fl.get || typeOf(fl).Show)
    && (!fl.when || fl.when(f, { draft, doc })))
  // `item.applies(rec) → { color, fields }`: the fields this kind of record
  // uses, lit in its colour (fields: null — all of them).
  const fit = own.applies?.(f)
  const lit = (seg) => (fit && seg.fields.some((fl) => !fit.fields || fit.fields.includes(fl.k)) ? fit.color : '')
  // A date's label, when the service has a calendar and the date is set:
  // pressed, the calendar shows that day.
  const dateLabel = (seg) => {
    const fl = seg.fields[0], v = f[fl.k]
    if (fl.type !== 'date' || !v || !extra.showDate) return null
    return <button type="button" className="rl-fl-go" title={tr("rk_show_in_calendar")} onClick={() => extra.showDate(v)}>{seg.group || fl.label}</button>
  }
  const patchF = (o) => setF((s) => ({ ...s, ...o }))
  // The projects this item belongs to by its tags, as it stands in the form
  // (project_manager's own items are the projects).
  const projects = useProjects()
  const inProjects = isItem && PORTAL_SERVICE.name !== 'project_manager' && Array.isArray(f.tags)
    ? projects.filter((p) => projectWears(p, f.tags)) : []

  // The record's flow (chain.js): the one before and after it, a sitting of a
  // record that repeats counting as one. Stepping shows it in this tab.
  const steps = useMemo(() => (isItem && rec && onStep && chainKey(def) ? flowSteps(def, doc[key] || [], rec, occ) : null),
    [doc, rec, occ])   // eslint-disable-line react-hooks/exhaustive-deps
  const md = (d) => `${Number(d.slice(5, 7))}/${Number(d.slice(8))}`
  const stepTo = (s, dir) => (
    <button type="button" className="rl-btn rl-key" disabled={!s} title={s ? tr(dir < 0 ? 'rk_flow_prev' : 'rk_flow_next', s.day) : ''}
      onClick={() => onStep(s.id, s.occ, s.day)}><Ico name={dir < 0 ? 'caret-left' : 'caret-right'} /></button>
  )
  const nav = steps && (
    <>
      {stepTo(steps.prev, -1)}
      <span className="rl-hint" title={tr('rk_flow')}>{steps.total ? `${steps.at}/${steps.total}` : ''}{steps.here.occ ? ` · ${md(steps.here.occ)}` : ''}</span>
      {stepTo(steps.next, 1)}
    </>
  )
  // A clone goes in its source's flow — the source too, if it was in none.
  const clone = () => {
    if (!isItem) { onClone(cls.clone(cloneOf(def, tidy(f), 0, fields))); return }
    const c = cloneOf(def, tidy(f)), k = chainKey(def)
    if (k && rec) {
      const { flow, mark } = flowFor(def, doc[key] || [], f)
      Object.assign(c, withFlow(def, c, flow))
      if (mark) setF((s) => ({ ...s, ...withFlow(def, s, flow) }))
    }
    onClone(c)
  }

  // item.tool: a hook (called every render — the def does not change under it) that answers
  // with the service's own toolbox, handed what it is to hold: revert and the star.
  const asked = def.item.tool ? def.item.tool(f, {
    onRevert: () => setF(opened.current),
    fav: favField(def) ? { on: isFav(def, f), toggle: () => setF((s) => withFav(def, s, !isFav(def, s))) } : null,
  }, extra) : undefined
  const ownTool = isItem && !draft ? asked : undefined

  // One labelled line per field — or per group of fields that say one
  // thing between them (성 · 이름), each widget then named by its own label.
  const widget = (fl, group) => {
    const T = typeOf(fl)
    const c = ctxFor(def, doc, fl, { ...extra, rec: f, draft })
    const set = (v) => setF((s) => ({ ...s, [fl.k]: v }))
    const field = group ? { placeholder: fl.label, ...fl } : fl
    const props = { value: fl.get ? valueOf(fl, f, c) : f[fl.k], onChange: set, field, ctx: c,
      rec: f, patch: patchF, draft }
    const w = fl.get ? <T.Show key={fl.k} {...props} />
      : typeof fl.edit === 'function' ? <span key={fl.k} style={{ display: 'contents' }}>{fl.edit(props)}</span>
        : <T.Edit key={fl.k} {...props} />
    return fl.disabled?.(f, { doc }) ? <fieldset key={fl.k} className="rl-off" disabled>{w}</fieldset> : w
  }

  return (
    <div className="rl-edit">
      {/* First, and stuck to the top of the pane: the record is as long as it
          is, and what you do to it is always in the same place. */}
      <RackActions key={f.id || 'draft'} draft={draft}
        onCreate={autoCreate ? undefined : create} createDisabled={!!why}
        hint={why} pending={dirty && !why}
        onClose={onCancel && (async () => { if (await settle.current()) onCancel() })} closeDisabled={dirty && !!why}
        onCancel={onCancel}
        // back to how it was when this tab opened (it saves itself like any change)
        onRevert={draft ? undefined : () => setF(opened.current)} revertTitle={tr('rk_revert_hint')}
        onClone={onClone && (isItem ? def.item.clone !== false && (!def.item.canAdd || def.item.canAdd(doc)) : cls?.clone) ? clone : undefined}
        onDelete={canDelete && !(isItem && def.item.lock?.(f)) ? remove : undefined}
        deleteWarn={own.deleteWarn ? own.deleteWarn(f, doc) : undefined}
        // The service's own toolbox behind the tool button (item.tool, a hook: { on, onPress, dot, title });
        // it is then given revert and the star to hold. Without one, the default toolbox holds them.
        tool={ownTool}
        // the record's address: in the toolbox (its own, or the default one), not above the fields
        path={!draft && f.id ? { kind: key, id: f.id } : undefined}
        box={isItem && !draft && favField(def) ? (
          // ☆ / ★ (#39): the favorite tag on the record, saved with it as anything typed is.
          <RackStar on={isFav(def, f)} onToggle={() => setF((s) => withFav(def, s, !isFav(def, s)))} />
        ) : null}
        // `bar: true`: the field that says what the record is, first on the bar, as a note's mode is.
        extra={<>{shown.filter((fl) => fl.bar).map((fl) => widget(fl))}
          <RackLinks fields={fields} rec={f} patch={patchF} draft={draft} projects={inProjects} ctx={{ ...extra, def, doc }}
            me={isItem && rec && keepsLinks(def.name, f) ? { id: String(f[def.item.id || 'id']), label } : undefined} />
          {actions?.(f, setF)}{nav}</>} />
      <div className="rl-rec">
        {segments(shown.filter((fl) => !fl.bar)).map((seg) => {
          const hints = seg.fields.filter((fl) => fl.hint && fl.type !== 'check').map((fl) => fl.hint)
          return (
            <RackField key={seg.fields[0].k} label={dateLabel(seg) || seg.group || seg.fields[0].label}
              {...(seg.fields.every((fl) => fl.disabled?.(f, { doc })) ? { off: true } : { tone: lit(seg) })}>
              {seg.fields.map((fl) => widget(fl, seg.group))}
              {hints.map((h) => <span key={h} className="rl-hint">{h}</span>)}
            </RackField>
          )
        })}
      </div>
    </div>
  )
}
