import Select from 'lilak-ui/components/Select.jsx'
import './theme.js'
import './strings.js'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { RackTable, RackRow, RackTabs, RackSkeleton } from './table.jsx'
import { RackFrame } from './frame.jsx'
import { RackPaneStrip, RackPaneTools, RackReopen, paneLayout, paneStyles, useTabSpread, FULL, LEFT, colInUse, PaneTabs } from './panes.jsx'
import KitIcon from 'lilak-ui/icons.jsx'
import { IC, IC_ROW } from './iconsize.js'
import { RackBar, useReloadKey, FootFind, BarIcon } from './bar.jsx'
import { RackMenu, RackRail, MenuRow, useRackMenu, useMenuGroups } from './menu.jsx'
import { PaneFind } from './panefind.jsx'
import { RackCalendar } from './calendar.jsx'
import { RackTrash, TRASH_COLS } from './trash.jsx'
import { occurrences, parseRule, withUntil, withCount } from './rrule.js'
import { RackEditClass } from './classedit.jsx'
import { FilterBar, FilterIcons, FilteredRows, FacetRows, useFacetFilter } from './filter.jsx'
import { RackListing } from './listing.jsx'
import { RackStar, RackItemEditor, cloneOf } from './editor.jsx'
import { chainKey, flowFor, withFlow, isFlowTag } from './chain.js'
import { zoneView, useZone } from './zone.js'
import { useMe, named } from './me.jsx'
import { useMergeMode, RackMergeButtons, RackMerge, RackMoveTags } from './merge.jsx'
import { RackBulkEditor } from './bulk.jsx'
import { useRackList, SPLIT_MIN } from './list.js'
import { altKey, useRackKeys, useSelection, useToggleKey } from './hooks.js'
import { useAltKeys, useFrameKeys } from './altkeys.jsx'
import { typeOf, syncNoteFlows, FlowChip } from './types.jsx'
import { LinkButton } from './actions.jsx'
import { useFolders, RackFolder, RackFilePane, RackSettings, hasRoots } from './files.jsx'
import { ServiceInfo } from './settings.jsx'
import { RackBrowse, browseAsked } from './browse.jsx'
import { asSorts, bumpSort, bySome, byKeys } from './sort.js'
import {
  defineRack, isFav, withFav, caseFree, itemColumns, columnSetOf, classColumns, itemSorters, itemCells, itemSearch, itemTokens,
  classRows, wornBy, wears, isRef, fixedTabs, itemTabs, firstTabId, itemTabId, itemScope, labelOf, useRemoteDocs, valueOf,
  EMPTY_CELL as D,
} from './schema.js'
import { keepAlive, onShownAgain, PORTAL_PROJECT, PORTAL_SERVICE, PROJECT_LINKED, brandStyle, isManager, portalUser, fetchDoc, putDoc, newId, takeOpenRequest, showInCalendar, calAsk, calFilterAsk, load, save, storageFull, projectKey, serviceColor } from './portal.js'
import { tr } from 'lilak-ui/i18n.jsx'
import { tagKey, tagTree, tagWithin, tagRenames, useTagSources, sharedTagRows, useFavTags, renameTagEverywhere, renameTagHere, forgetTagSources, uniqueTags, useProjects, projectOfTag, saveProject, projectFolder, loadProjectFolders, openProjectFolder, forgetProjects, forgetReferences, forgetAuthors } from './tags.js'
import { RackTagKind, RackNewProject } from './tagproject.jsx'
import { RackTagged, RackTaggedTab, TAGGED_COLS, TAGGED_SORTERS, useTaggedRows } from './tagged.jsx'
import { Ico } from './iconbutton.jsx'

/**
 * <RackService def={…} /> — a whole rack-list service from its declaration.
 *
 *   타이틀 바     [메뉴 ▾] (what the tab can do) · the tabs · the editors' buttons · ↻ — in its own colour
 *                 the tabs: every item · one tab per class · the tabs you opened
 *                 at its right end: the editors' buttons · ⚙ (the settings tab, a manager's) · ↻
 *   [표]          the items (or a class's records), with [나열] under it
 *   [편집창]      beside it: an item, a class record, a tag, a file, a folder
 *   발 줄         what was just done · how many · the search · 휴지통
 *
 * Nothing here knows what the records are about; `def` (see defineRack) does.
 *
 * The ways out, for what a declaration cannot say:
 *   slots.commands(api)          more buttons in the menu, under making
 *   slots.pick(api)              more buttons in the menu, under the selection
 *   slots.show(api)              more buttons in the menu, under what is shown
 *   slots.barTools(api)          what it has to say at the foot's right (the data is old), or something that only keeps watch
 *   slots.keep(item)             which items the service's own filter lets through
 *   slots.keepOn                 that filter holds something back (the menu says so, shut)
 *   slots.keepTools(api)         its controls in the menu, instead of barTools
 *   slots.tabs                   [{ id, label, render(api) }] — tabs of the service's own
 *                                (`lead: true` puts one before the items and opens on it)
 *   slots.settings(api)          the service's own cards on the settings tab (settings.jsx; a manager's)
 *   slots.views                  { view: (tab, api) => node } — tabs of its own opened on
 *                                demand: api.openTab({ id, kind: 'view', view, label, who? });
 *                                kept like any opened tab (who: the item it is for)
 *   slots.editors                { kind: (tab, api) => node } — editor panes of its own;
 *                                open one with api.openEdit({ id, kind, label, … })
 *   registerType(name, type)     a field type of its own (types.jsx)
 *   field.cell / field.edit      one field drawn differently
 *
 * A service whose records are not rackstore's says where they are:
 *   def.source = { load() => doc, save(body, doc) => { doc } | { conflict, doc } }
 *   def.item.create() => { id, label, tab? }   a new record made at once, then opened (tab: a view tab opened too)
 *   def.item.find(q) => Map(id → text)   what the server finds inside the records;
 *                                        fields and item.search see it as ctx.hits
 *   def.trash: false                     no trash (it is not rackstore's either)
 *
 * `api` is what those get: doc, commit(patch, said), reload(), openTab, openEdit,
 * setNote, the selection (picked, chosen), the current tab and the search (query). A field's
 * widget and cell get much the same through `ctx`.
 */

/** An item editor's own buttons: the service's own (`item.buttons(rec, setF, ctx)` — conference's
 *  sensitive tab), then "show in calendar" (the calendar at the record's first day). What leads to
 *  another service's record is not here but in the row under the bar (links.jsx). */
const itemButtons = (def, ctx, doc) => {
  const show = def.calendar && ctx.showDate
  if (!show && !def.item.buttons) return undefined
  return (f, setF) => {
    const d = show && f[def.calendar.start || 'start']
    return (
      <>
        {def.item.buttons?.(f, setF, ctx)}
        {d && <LinkButton icon="calendar" title={tr("rk_show_in_calendar")} onClick={() => show(d)} />}
      </>
    )
  }
}

const NONE = []                       // one empty list, so a hook sees the same one each render

// ?solo=<id>: the page is one item's editor and nothing else — what another
// service shows it as, in a pane of its own (project_manager's tags, its inbox).
// `class:<k>:<id>` is a class record's editor (an authors group).
const SOLO = typeof window !== 'undefined' ? new URLSearchParams(window.location.search).get('solo') : null
// &locked=1 with it: the editor shown but not changed (its inputs and buttons off, still scrolls) —
// a framing service's view of a record it may also unlock (lilak_flow's logbook log).
const SOLO_LOCKED = typeof window !== 'undefined' && new URLSearchParams(window.location.search).get('locked') === '1'
// ?bare=1: the list without its bar and tab strip — one tab of it (#open=tab:…)
// shown inside another service's tab (a group's authors under a project).
// The menu's column, as wide as the calendar's head (rack.css .rl-mod-rail sets the
// width; this is the same sum on the window, for the columns the table gives up).
const menuWidth = () => (typeof window === 'undefined' ? 0 : 10 + Math.max(120, (window.innerWidth - 20) * 2 / 23))
// The width the calendar keeps beside an editor; narrower, the editor goes full width.
// 690: its menu (130px) and seven days of about 75px — the densest it is still read at.
const CAL_MIN = 690
const EDIT_MIN = 360   // an editor narrower than this is no use beside the month
const BARE = typeof window !== 'undefined' && new URLSearchParams(window.location.search).has('bare')
// A save anywhere on this page's service and project (a solo editor in another
// service's pane, the list itself) tells every open list of it to read again.
const savedHere = (key) => (typeof BroadcastChannel === 'undefined' ? null : new BroadcastChannel(projectKey(key, 'saved')))

export function RackService(props) {
  return SOLO ? <RackSolo {...props} id={SOLO} /> : <RackList {...props} />
}

/** &locked=1: everything in the editor read only or off — except the links to records (`.rl-lnk`),
 *  which still open what they name. Kept so as the editor redraws (a MutationObserver). */
function SoloLock({ on, children }) {
  const box = useRef(null)
  useEffect(() => {
    const el = box.current
    if (!on || !el) return undefined
    const lock = () => el.querySelectorAll('input, textarea, select, button').forEach((x) => {
      // links still open what they name; tool and close still work (data-keep)
      if (x.matches('.rl-lnk, [data-keep]')) return
      if ((x.tagName === 'INPUT' && !/^(checkbox|radio|file|button|submit)$/.test(x.type)) || x.tagName === 'TEXTAREA') x.readOnly = true
      else x.disabled = true
    })
    lock()
    const watch = new MutationObserver(lock)
    watch.observe(el, { childList: true, subtree: true })
    return () => watch.disconnect()
  }, [on])
  return on ? <div ref={box} className="rl-solo-lock">{children}</div> : children
}

/** One item's editor, alone, the same editor the list opens. Its cancel has no
 *  list to go back to; an item deleted here says so. */
/** The document: the rack store's /api/data, or the service's own `def.source` (note,
 *  lilak_flow, nptool_runner — behind their own APIs). The list and ?solo= read alike. */
export const loadDoc = (def) => (def.source?.load || fetchDoc)()
/** One save of `patch` over `doc`. The rack store takes only the keys this edit touched
 *  (it merges; a paper's save does not carry 2,000 authors); a source of the service's
 *  own gets the whole document. Answers { doc, conflict? } either way. */
export function saveDoc(def, doc, patch) {
  if (def.source?.save) return def.source.save(Object.fromEntries(def.docKeys.map((k) => [k, patch[k] ?? doc[k]])), doc)
  return putDoc(doc.version, Object.fromEntries(def.docKeys.filter((k) => patch[k] !== undefined).map((k) => [k, patch[k]])))
}

export function RackSolo({ def: declared, id }) {
  useMe()
  useReloadKey()
  useFrameKeys()
  const def = useMemo(() => (declared.docKeys ? declared : defineRack(declared)), [declared])
  const [stored, setDoc] = useState(null)
  // The times as the list's chosen zone reads them (zone.js); an edit goes back to the stored zone.
  const [zone] = useZone(def)
  const zv = useMemo(() => zoneView(def, stored, zone), [def, stored, zone])
  const doc = zv.doc
  const [note, setNote] = useState('')
  const [gone, setGone] = useState(false)
  const remote = useRemoteDocs(def)
  const [folders, reloadFolders] = useFolders(def)
  useEffect(() => { loadDoc(def).then(setDoc).catch((e) => setNote(String(e.message || e))) }, [])   // eslint-disable-line react-hooks/exhaustive-deps
  // One channel for this page, closed with it — not a new one left open per save.
  const told = useMemo(() => savedHere(def.key), [def.key])
  useEffect(() => () => told?.close(), [told])
  const commit = useCallback(async (patch, said) => {
    if (!doc) return false
    try {
      patch = zv.back(patch)
      const r = await saveDoc(def, doc, patch)
      if (r.conflict) { if (r.doc) setDoc(r.doc); setNote(tr("rk_changed_meanwhile")); return false }
      setDoc(r.doc)
      setNote(said || tr("rk_saved"))
      told?.postMessage({ version: r.doc.version, doc: r.doc })
      return true
    } catch (e) { setNote(String(e.message || e)); return false }
  }, [doc, def, told, zv])
  const [, of, who] = /^class:([^:]+):(.+)$/.exec(id) || []
  const c = of && def.classes.find((x) => x.k === of && x.stored)
  const rec = c ? (doc?.[of] || []).find((r) => String(r.id) === who)
    : (doc?.[def.item.key] || []).find((r) => String(r?.[def.item.id || 'id']) === String(id))
  // A day here is shown on this service's own calendar, in the portal's panel:
  // the date labels, and one button for the record's first day.
  const showDate = def.calendar ? (d) => d && showInCalendar(id, d) : undefined
  // Framed in another service's pane, what this editor opens goes in that
  // page's editors: it has none of its own.
  const inPane = window.parent !== window
  const toPage = (m) => window.parent.postMessage(m, window.location.origin)
  const ctx = { remote, folders, reloadFolders, say: setNote, commit, isAdmin: isManager(), showDate,
    ...(inPane ? { framed: true, openFrame: (rackFrame) => toPage({ rackFrame }), openRecord: (rackOpen) => toPage({ rackOpen }) } : {}) }
  return (
    <div className="rl rl-solo" style={brandStyle()}>
      {!doc ? <p className="rl-msg">{note || tr("rk_loading")}</p>
        : gone || !rec ? <p className="rl-msg">{tr("rk_open_target_missing")}</p>
          : <PaneTabs.Provider value={{ tabs: [{ id, label: c ? String(rec.name || id) : labelOf(def, rec) }], active: id, pick: () => {} }}>
            <SoloLock on={SOLO_LOCKED}>
            <RackItemEditor key={`${id}:${zone}`} def={def} doc={doc} rec={rec} ctx={ctx} onSave={commit} canDelete={isManager()}
            {...(c ? { fields: c.fields, listKey: c.k, noun: c.noun, cls: c } : {})}
            onCancel={() => { if (inPane) toPage({ rackClose: { was: id } }) }} onDeleted={() => setGone(true)}
            actions={c ? undefined : itemButtons(def, ctx, doc)} /></SoloLock></PaneTabs.Provider>}
      {doc && note && <div className="rl-hint rl-solo-note">{note}</div>}
    </div>
  )
}

function RackList({ def: declared, slots = {} }) {
  useMe()
  const def = useMemo(() => (declared.docKeys ? declared : defineRack(declared)), [declared])
  const [stored, setDoc] = useState(null)
  // The times as the chosen zone reads them (zone.js, set in the calendar's menu):
  // everything below sees these, and commit puts an edit back in the stored zone.
  const [zone, setZone, zones, setZones] = useZone(def)
  const zv = useMemo(() => zoneView(def, stored, zone), [def, stored, zone])
  const doc = zv.doc
  const [outOpen, setOutOpen] = useState(false)
  // A record's flow carries its note along (types.jsx): checked as the records change.
  useEffect(() => { if (doc && !BARE) syncNoteFlows(def, doc) }, [doc, def])
  const remote = useRemoteDocs(def)
  const [folders, reloadFolders] = useFolders(def)
  const folderField = useMemo(() => def.item.fields.find((f) => f.type === 'folder'), [def])
  const IS_ADMIN = useMemo(() => isManager(), [])
  // slots.locked: this person only reads here (a service's own roles, conference): every
  // editor read only, no +new and no delete. The server refuses the writes anyway.
  const LOCKED = !!slots.locked
  const ME = useMemo(() => portalUser()?.email || '', [])
  // The tab a page opens on (schema.js firstTabId): a class, a tab of the service's own or the calendar that leads, else the items'.
  const FIRST = firstTabId(def, slots.tabs)

  const TABS = useMemo(() => itemTabs(def, doc), [def, doc])      // the items' own tabs (item.tabs), as the document has them
  const tabsAre = JSON.stringify(TABS?.map((t) => [t.id, t.label]))
  const FIXED = useMemo(() => {
    const fixed = fixedTabs(def, doc)
    const all = fixed.filter((t) => t.kind === 'items')
    const classTabs = fixed.filter((t) => t.kind !== 'items')
    const slot = (t) => ({ id: t.id, kind: 'slot', label: t.label })
    const calTab = { id: 'calendar', kind: 'calendar', label: tr("rk_tab_calendar") }
    // A class that says `lead: true` stands first of all (conference's tasks).
    const leadCls = classTabs.filter((t) => def.classes.find((c) => c.k === t.of)?.lead)
    return [
      ...leadCls,
      ...(slots.tabs || []).filter((t) => t.lead).map(slot),
      // A month of the items, when they have dates (def.calendar) — the items again, so beside
      // them: after them, or before when the calendar leads (`calendar.lead`).
      ...(def.calendar?.lead ? [calTab] : []),
      // `item.listTab: false`: no every-item tab (a service whose own tab lists them, lilak_flow's folders).
      ...(def.item.listTab === false ? [] : all),
      ...(def.calendar && !def.calendar.lead ? [calTab] : []),
      ...classTabs.filter((t) => !leadCls.includes(t)),
      ...(slots.tabs || []).filter((t) => !t.lead).map(slot),
      // What was deleted, and the way back — a manager's, as deleting is.
      // Where the service may read the disk is a manager's to say.
      ...(IS_ADMIN ? [{ id: 'settings', kind: 'settings', label: tr("rk_tab_settings") }] : []),
    ]
  }, [def, tabsAre, slots.tabs, IS_ADMIN])   // eslint-disable-line react-hooks/exhaustive-deps

  // What the server found INSIDE the records for the search (def.item.find:
  // note's bodies), id → the line it matched; fields and item.search see it.
  const [hits, setHits] = useState(null)
  const openRec = useRef(null)                          // openRecord, made further down: a link in a cell opens beside too
  const calendarUp = useRef(false)                     // the calendar is the tab in sight (followFlow)
  const extra = useMemo(() => ({ remote, folders, hits, openRecord: (t) => openRec.current?.(t) }), [remote, folders, hits])
  const itemSort = useMemo(() => itemSorters(def, doc, extra), [def, doc, extra])
  // A sorter may depend on the tab (a group's own core on that group's tab).
  const sortersFor = useCallback((t) => (t?.kind !== 'items' ? {}
    : def.item.tabbed ? itemSorters(def, doc, { ...extra, tab: t }) : itemSort), [def, doc, extra, itemSort])
  // Quick filters (def.item.quick: [{ id, label, title, drop: (rec) => hide it }]):
  // a button each beside the filter on the items tab, on or off, kept per project.
  const quickKey = projectKey(def.key, 'quick')
  const [quick, setQuick] = useState(() => load(quickKey, []))
  useEffect(() => { save(quickKey, quick) }, [quickKey, quick])
  const drops = useMemo(() => (def.item.quick || []).filter((q) => quick.includes(q.id)), [def, quick])
  const scopeOf = useCallback((t, sort) => {
    const s = itemScope(def, doc, t, sort, sortersFor(t), def.item.tie?.(t, { def, doc, ...extra, tab: t }))
    if (t?.kind !== 'items') return s
    // Embedded (`bare`) there is no title bar to change `keep` from, so it does not apply.
    const own = TABS?.find((x) => x.id === t.id)          // a tab of only some items (item.tabs)
    return s.filter((r) => (!own || own.keep(r)) && !drops.some((q) => q.drop(r)) && (BARE || !slots.keep || slots.keep(r)))
  }, [def, doc, TABS, extra, sortersFor, drops, slots.keep])
  const search = useMemo(() => itemSearch(def, doc, extra), [def, doc, extra])
  const tokens = useMemo(() => itemTokens(def, doc, extra), [def, doc, extra])
  const allClassCols = useMemo(() => def.classes.flatMap((c) => classColumns(def, c)), [def])
  // Which of the item's column sets the table shows (item.columnSets), kept per project.
  const [colSet, setColSetNow] = useState(() => load(projectKey(def.key, 'colset'), def.item.columnSets?.[0]?.id || ''))
  const setColSet = (id) => { setColSetNow(id); save(projectKey(def.key, 'colset'), id) }
  const colSets = useMemo(() => ({ '': itemColumns(def, colSet), 'c:': allClassCols }), [def, allClassCols, colSet])
  const tone = useMemo(() => Object.fromEntries([...def.item.fields, ...def.classes.flatMap((c) => c.fields)]
    .filter((f) => f.tone).map((f) => [f.k, f.tone])), [def])

  // What an item is known by: `id`, or the key a service already had (an
  // asset's 자산번호). Lists hold these; the selection and the editors use them.
  const IDK = def.item.id || 'id'
  const idOf = useCallback((r) => r?.[IDK], [IDK])
  const menuState = useRackMenu(BARE)
  const menuGroups = useMenuGroups()
  const L = useRackList({ idOf, spare: !BARE && menuState.open ? menuWidth() : 0,
    key: BARE ? `${def.key}.bare` : def.key, fixed: FIXED, firstTab: FIRST, scopeOf, search, splitMin: def.splitMin ?? SPLIT_MIN,
    sorters: sortersFor, cols: colSets, clsSort: def.classSort || { k: 'count', dir: -1 },
  })
  const { tab, tabs, openTab, closeTab, rows, scope, filter, panes, split, findRef, drag } = L
  const { sort, setSort, clsSort, setClsSort, query, setQuery, note, setNote, err, setErr } = L
  useEffect(() => {
    const say = () => setNote(tr("rk_storage_full"))
    if (storageFull()) say()
    window.addEventListener('rack:storage-full', say)
    return () => window.removeEventListener('rack:storage-full', say)
  }, [setNote])
  const { picked, setPicked, hit, all: allPicked, some: somePicked, toggleAll, clear: clearPicked, chosen } = L
  useEffect(() => {
    if (!def.item.find) return undefined
    const q = query.trim()
    if (q.length < 2) { setHits(null); return undefined }
    const t = setTimeout(() => def.item.find(q).then(setHits).catch(() => setHits(null)), 250)
    return () => clearTimeout(t)
  }, [query, def])
  // ⌥A, ⌘Enter: whatever the search has left on screen, take it all — or put it
  // all back — and say which.
  useToggleKey(() => {
    if (!rows.length || filter.mode) return
    toggleAll()
    setNote(allPicked ? tr("rk_deselect_n", rows.length, def.unit) : tr("rk_select_n", rows.length, def.unit))
  })

  const items = doc?.[def.item.key] || []
  const cls = tab?.kind === 'classes' ? def.classes.find((c) => c.k === tab.of) : null
  // Names worn through a plain field (tags) can be folded into one another.
  const clsField = cls ? wornBy(def, cls) : null
  // A tags tab reads this service (its own tags), or the whole share set — every
  // service's tags, renamed and deleted in all of them, as project_manager's was.
  const [setWide, setSetWide] = useState(() => !!load(projectKey(def.key, 'tagwide'), false))
  useEffect(() => { save(projectKey(def.key, 'tagwide'), setWide) }, [def.key, setWide])
  // A tags tab shows every kind, or only the projects, or only the flows.
  const [tagKind, setTagKind] = useState('all')
  const sharedOf = (c) => !!c?.shared || (setWide && PROJECT_LINKED && !!c && !c.stored && caseFree(wornBy(def, c)))
  const mergeable = !!cls && ((!cls.stored && !!clsField && !isRef(clsField) && !typeOf(clsField).keys)
    || (cls.stored && !!cls.merge))
  const merge = useMergeMode(mergeable)

  // The document comes from rackstore's /api/data — or from the service's own
  // `def.source` (loadDoc).
  const reload = useCallback(() => loadDoc(def).then(setDoc).catch((e) => setErr(String(e.message || e))), [def])
  useEffect(() => {
    if (!PORTAL_PROJECT) { setErr(tr("rk_open_via_portal")); return }
    reload()
    keepAlive()
    // Back in sight: the document again, and what was asked of other services once is asked anew.
    return onShownAgain(() => { forgetTagSources(); forgetProjects(); forgetReferences(); forgetAuthors(); reload() })
  }, [])   // eslint-disable-line react-hooks/exhaustive-deps
  const said = useMemo(() => savedHere(def.key), [def.key])
  useEffect(() => {
    if (!said) return undefined
    // The saver sends the document it got back; a message from before that
    // (a version alone) means read again.
    said.onmessage = (e) => { if (e.data?.doc) setDoc(e.data.doc); else loadDoc(def).then(setDoc).catch(() => {}) }
    return () => said.close()
  }, [said])
  // Sent here from another service (#open=<id>): open that record once the
  // document is in.
  const [asked] = useState(() => takeOpenRequest())
  const [answered, setAnswered] = useState(false)
  // A tab for a class record that is gone goes with it; so does an editor for
  // a record that is gone.
  const alive = {
    list: (t) => {
      if (t.of && (t.key || t.name)) {
        const c = def.classes.find((x) => x.k === t.of) || {}
        const f = wornBy(def, c)
        return (f && items.some((r) => wears(r, f, t.key || t.name)))
          || (doc[t.of] || []).some((r) => r[c.keyBy || 'name'] === (t.key || t.name))
      }
      if (t.kind === 'tagged') return !t.item || items.some((r) => idOf(r) === t.item)
      if (t.kind === 'view') return !!slots.views?.[t.view] && (!t.who || items.some((r) => idOf(r) === t.who))
      if (t.ids || t.src) return true
      return false
    },
    edit: (t) => {
      if (!t.who) return true
      if (t.kind === 'browse') return browseAsked(t.who)   // back from before a reload: no one waits for its pick
      if (t.kind === 'item' || t.kind === 'file') return items.some((r) => idOf(r) === t.who)
      if (t.kind === 'class') {
        const c = def.classes.find((x) => x.k === t.of)
        return t.stored ? !!(c && (doc[t.of] || []).some((r) => (r.id ? r.id === t.who : r[c.keyBy] === t.who))) : true
      }
      return true
    },
  }
  useEffect(() => {
    if (!doc) return
    L.keepTabs(alive.list)
    panes.keep(alive.edit)
  }, [doc])   // eslint-disable-line react-hooks/exhaustive-deps
  // The tabs closed that can be opened again: not open now, and still there.
  const reopen = doc ? panes.closed.filter(({ at, tab: t }) => !(at === 'list' ? tabs : panes.tabs).some((x) => x.id === t.id)
    && (alive[at](t) || t.kind === 'trash')) : []

  /** Whole-document save, version-guarded: 409 means someone else got there
   *  first. Take what won and keep the edit — the form still holds it, and the
   *  next save is built from the document that is now current. */
  const commit = useCallback(async (patch, saidAs) => {
    if (!doc) return false
    try {
      patch = zv.back(patch)
      const r = await saveDoc(def, doc, patch)
      if (r.conflict) {
        if (r.doc) setDoc(r.doc)
        setNote(tr("rk_changed_meanwhile"))
        return false
      }
      setDoc(r.doc)
      setNote(saidAs || tr("rk_saved"))
      said?.postMessage({ version: r.doc.version, doc: r.doc })
      // A number on this service's icon may have changed: the portal asks again.
      if (window.top !== window) window.top.postMessage({ type: 'lilak:saved' }, window.location.origin)
      return true
    } catch (e) { setNote(String(e.message || e)); return false }
  }, [doc, def, setNote, said, zv])

  // A framed page keeps its frame while it walks on (stepFrame): the frame is known by a name of its own, not by what it shows.
  const openEdit = useCallback((t) => panes.open(t.kind === 'frame' ? { mount: newId(), ...t } : t), [panes])
  // ☆ / ★ in a row: the favorite tag on or off, saved at once — the star turns
  // as it is pressed, and back again only if the save does not go through.
  const [favNow, setFavNow] = useState({})
  const starred = (r) => (idOf(r) in favNow ? favNow[idOf(r)] : isFav(def, r))
  const toggleFav = (r) => {
    const id = idOf(r), on = !starred(r)
    setFavNow((m) => ({ ...m, [id]: on }))
    commit({ [def.item.key]: items.map((x) => (idOf(x) === id ? withFav(def, x, on) : x)) },
      tr(on ? 'rk_fav_on' : 'rk_fav_off', labelOf(def, r)))
      .finally(() => setFavNow((m) => { const { [id]: _, ...rest } = m; return rest }))
  }
  // `rec` when the caller already has the record — right after creating one,
  // the document this closure sees does not have it yet, and the tab would be
  // named "새 …" for a record that has a name.
  // `seed` fills a new one in (a day picked on the calendar); a draft already
  // open gives way to it.
  // occ: the sitting of a record that repeats it is opened on (its flow steps from there).
  // from: the tab whose link opens it (panes.jsx open).
  const openItem = useCallback((id, rec, seed, occ, from) => {
    const r = rec || (doc?.[def.item.key] || []).find((x) => idOf(x) === id)
    // Bare inside another service's tab: a record opens in THAT page's editors
    // (its openRecord), not in a second row of panes in here.
    if (BARE && id && window.parent !== window) {
      window.parent.postMessage({ rackOpen: { svc: PORTAL_SERVICE.name, proj: PORTAL_PROJECT, id, stay: true,
        label: r ? labelOf(def, r) : id } }, window.location.origin)
      return
    }
    // A record the service makes itself (note: a file, made by its API) opens
    // made, its name first — not as a blank form.
    if (!id && !seed && def.item.create) {
      def.item.create().then(async (made) => {
        if (!made) return
        setDoc(await loadDoc(def))
        openEdit({ id: `item:${made.id}`, kind: 'item', who: made.id, label: made.label || made.id, fresh: true })
        if (made.tab) openTab(made.tab)   // and a tab of its own the service names (lilak_flow: the new file's flow board)
      }).catch((e) => setNote(String(e.message || e)))
      return
    }
    if (!id && seed) panes.close('item:new')
    const open = () => openEdit({ id: `item:${id || 'new'}`, kind: 'item', who: id || null, seed, ...(occ ? { occ } : {}), ...(from ? { from } : {}),
      label: r ? labelOf(def, r) : tr("rk_new_x", def.item.noun) })
    if (!id && seed) setTimeout(open, 0); else open()
  }, [doc, def, openEdit, panes])   // eslint-disable-line react-hooks/exhaustive-deps
  // Opened from the calendar: the focus goes to the editor it opens in (the pane, no field), so a key
  // for "this tab" (⌥W) closes it at once — a press on a bar would leave the focus on the calendar.
  // So does a link pressed: the editor it stood in may be gone from under the focus. Once the tab is drawn.
  const going = useRef(null)
  const toEditor = (tabId) => { going.current = tabId }
  useEffect(() => {
    const c = going.current && panes.cols.find((x) => panes.current(x)?.id === going.current)
    if (c === undefined || c === null) return
    going.current = null
    document.querySelector(`.rl-epane[data-col="${c}"]`)?.focus({ preventScroll: true })
  })
  const openAt = (id, ...rest) => { openItem(id, ...rest); toEditor(`item:${id}`) }
  // The editor a link is pressed in: what it opens goes back there when it is closed.
  const here = () => (panes.showing ? panes.current(colInUse(panes))?.id : undefined)
  const openLinked = useCallback((id, rec, seed, occ) => { openItem(id, rec, seed, occ, here()); if (id) toEditor(`item:${id}`) }, [openItem])   // eslint-disable-line react-hooks/exhaustive-deps
  const rowLabel = (c, rec) => (c.rowLabel ? c.rowLabel(rec) : rec?.name) || ''
  // A stored record is found by its id, or — one from before ids — by its key.
  const whoOf = (c, rec) => (rec ? rec.id || rec[c.keyBy] : null)
  const findStored = (c, who) => (doc?.[c.k] || []).find((r) => (r.id ? r.id === who : r[c.keyBy] === who))
  // `seed`: a new record started from another (a clone); an open draft gives way to it, as an item's does.
  const openClass = useCallback((c, rec, seed) => {
    if (seed) { panes.close(`class:${c.k}:new`); setTimeout(() => openEdit({ id: `class:${c.k}:new`, kind: 'class', of: c.k, stored: true, who: null, seed, label: tr("rk_new_x", c.noun) }), 0); return }
    openEdit(c.stored
    ? { id: `class:${c.k}:${whoOf(c, rec) || 'new'}`, kind: 'class', of: c.k, stored: true, who: whoOf(c, rec),
      label: rec ? rowLabel(c, rec) : tr("rk_new_x", c.noun) }
    : { id: `class:${c.k}:${rec.name}`, kind: 'class', of: c.k, stored: false, who: rec.name, label: rec.name })
  }, [openEdit, panes])

  // +new on a tab of only some items (item.tabs) starts from its seed; a draft that is open already is gone back to
  // (unless drafts make themselves, item.autoCreate: an open one is then empty, and may be the other tab's form).
  const newItem = () => openItem(null, null, !def.item.autoCreate && panes.tabs.some((t) => t.id === 'item:new') ? null : TABS?.find((t) => t.id === tab?.id)?.seed)
  useRackKeys({
    onNew: () => { if (newButton) makeNew() },
    onClose: () => { const cur = panes.showing && panes.current(colInUse(panes)); if (cur) panes.leave(cur.id) },
  })

  /** A record of ANOTHER service, in a pane here: that service's page for it
   *  alone (?solo=), its tab in that service's colour. The one way every
   *  service opens another's records (a note's to-do on the calendar, what
   *  wears a shared tag, an approved candidate). The focus goes with it, but from a row of a list (`stay`),
   *  whose keys go on down the list. */
  const openRecord = useCallback(({ svc, proj, id, label, stay }) => {
    // Bare inside another service's tab: in that page's editors, as openItem does.
    if (BARE && window.parent !== window) { window.parent.postMessage({ rackOpen: { svc, proj, id, label, stay } }, window.location.origin); return undefined }
    const from = stay ? undefined : here()
    return serviceColor(svc).then((color) => {
      openEdit({ id: `rec:${svc}:${id}`, kind: 'frame', label, color, src: `/pp/${svc}/${proj}/?solo=${encodeURIComponent(id)}`, ...(from ? { from } : {}) })
      if (!stay) toEditor(`rec:${svc}:${id}`)
    })
  }, [openEdit])   // eslint-disable-line react-hooks/exhaustive-deps
  openRec.current = openRecord
  /** A solo editor framed here walked to another record of its own service (a
   *  note's flow, stepped inside the frame): the TAB follows it. Without this
   *  the tab still holds the src it was opened with, and the next draw of the
   *  frame — a refresh, or coming back to this tab — goes back to the record
   *  that was open the day the tab was made.
   *
   *  The tab is found by what it is SHOWING, not by its name: a frame is
   *  opened as `rec:<svc>:<id>` here and as `note:<id>` by a field, and only
   *  the src is sure. */
  const frameShowing = useCallback((was) => panes.tabs.find((x) => x.kind === 'frame'
    && new URLSearchParams(String(x.src || '').split('?')[1] || '').get('solo') === String(was)), [panes])
  // A step along a flow, the calendar in sight: it goes to that day.
  const followFlow = (day) => { if (day && calendarUp.current) setCalAt({ d: String(day).slice(0, 10), n: Date.now() }) }
  const stepFrame = useCallback(({ was, id, label, src, day }) => {
    followFlow(day)
    const t = frameShowing(was)
    if (t) panes.step(t.id, { ...t, id: t.id.split(was).join(id), label: label || t.label, src, mount: t.mount || t.src })
  }, [panes, frameShowing])
  // …and its close is this tab's (it has saved what it had first).
  const closeFrame = useCallback(({ was }) => { const t = frameShowing(was); if (t) panes.close(t.id) }, [panes, frameShowing])
  useEffect(() => {                                     // …and what a bare list or a solo editor framed here asks for
    const take = (e) => {
      if (e.origin !== window.location.origin) return
      if (e.data?.rackOpen) openRecord(e.data.rackOpen)
      if (e.data?.rackFrame) openEdit({ ...e.data.rackFrame, kind: 'frame', from: here() })
      if (e.data?.rackStep) stepFrame(e.data.rackStep)
      if (e.data?.rackClose) closeFrame(e.data.rackClose)
    }
    window.addEventListener('message', take)
    return () => window.removeEventListener('message', take)
  }, [openRecord, openEdit, stepFrame, closeFrame])

  /** Open a stored class record by what items call it — what a chip in the
   *  editor does, so a class without a tab of its own (tab: false) is still
   *  one press away. */
  const openClassByName = useCallback((of, name) => {
    const c = def.classes.find((x) => x.k === of)
    const rec = c?.stored && (doc?.[of] || []).find((r) => r[c.keyBy] === name || r.name === name)
    if (rec) openClass(c, rec)
  }, [def, doc, openClass])
  /** A record's folder, in a pane of its own — the ✓ in the table, 열기 in
   *  the editor. Named after the record it belongs to, when one does. */
  const openFolder = useCallback((name) => {
    const r = folderField && items.find((x) => valueOf(folderField, x) === name)
    openEdit({ id: `folder:${name}`, kind: 'folder', who: name, label: `📁 ${r ? labelOf(def, r) : name}` })
  }, [def, folderField, items, openEdit])
  /** A record's file, read in a pane. */
  const openFile = useCallback((rec, field) => openEdit({ id: `file:${idOf(rec)}:${field.k}`, kind: 'file',
    who: idOf(rec), field: field.k, label: `📄 ${labelOf(def, rec)}` }), [def, openEdit, idOf])
  useEffect(() => {
    if (!doc || !asked || answered) return
    setAnswered(true)
    const keys = calFilterAsk(asked)                       // `calf:<keys>`: the calendar, filtered
    const [, of, who] = /^tab:([^:]+):(.+)$/.exec(asked) || []   // `tab:<class>:<id>`: that class row's items
    if (of) {
      const c = def.classes.find((x) => x.k === of)
      const r = c && classRows(def, doc, c, extra).find((x) => String(x.id ?? x.key) === who)
      if (r) openTab({ id: `${c.k}:${r.key || r.name}`, kind: 'items', of: c.k, key: r.key || r.name, name: r.name, label: rowLabel(c, r) || r.name })
      else setNote(tr("rk_open_target_missing"))
      return
    }
    if (keys) { showDate(new Date().toLocaleDateString('sv'), keys); return }
    // `rec:<list>:<id>`: the page was opened at a record's address — an item, or
    // a record of a stored class (an author group).
    const [, list, rid] = /^rec:([^:]+):(.+)$/.exec(asked) || []
    const c = list && list !== def.item.key && def.classes.find((x) => x.k === list && x.stored)
    if (c) {
      const r = findStored(c, rid)
      if (r) openClass(c, r)
      else setNote(tr("rk_open_target_missing"))
      return
    }
    const [day, id] = calAsk(asked) || ['', list ? rid : asked]   // `cal:<day>:<id>`: on the calendar, at that day
    if (items.some((r) => idOf(r) === id)) openItem(id)
    else setNote(tr("rk_open_target_missing"))
    if (day) showDate(day)
  }, [doc, asked, answered])   // eslint-disable-line react-hooks/exhaustive-deps
  // A day to show on the calendar (a date's label pressed in an editor). The
  // calendar must be in sight: a full-width editor gives the list its width
  // back, and where the two cannot stand side by side the editors close
  // (each saves what it holds as it goes).
  const [calAt, setCalAt] = useState(null)
  calendarUp.current = tab?.kind === 'calendar'
  const [calMode, setCalMode] = useState(() => load(projectKey(def.key, 'calmode'), 'month'))   // the calendar's, told by it
  const showDate = useCallback((d, tags) => {
    if (!d) return
    panes.setFull(false)
    if (L.vw < (def.splitMin ?? SPLIT_MIN) || panes.cols.length > 1) panes.closeAll()     // as useRackList's showList
    openTab({ id: 'calendar', kind: 'calendar', label: tr("rk_tab_calendar") })
    setCalAt({ d: String(d).slice(0, 10), n: Date.now(), ...(tags ? { tags } : {}) })
  }, [openTab, panes, L.vw])
  const ctx = useMemo(() => ({
    remote, folders, hits, reloadFolders, openFolder, openFile, say: setNote, reload, openItem: openLinked,
    openClass: openClassByName, openTab, openEdit, commit, isAdmin: IS_ADMIN, tab,
    showDate: def.calendar ? showDate : undefined,
    // Another service's page as an editor tab: { id, label, src }.
    openFrame: (t) => openEdit({ ...t, kind: 'frame', from: here() }),
    openRecord,
    // The document again, after a change made on the server (the inbox's decide).
    reload,
  }), [remote, folders, hits, reloadFolders, openFolder, openFile, setNote, openLinked, openClassByName,
    openTab, openEdit, openRecord, commit, IS_ADMIN, tab, def.calendar, showDate, reload])
  const api = { def, doc, commit, reload, openTab, openEdit, closeEdit: (id) => panes.close(id), openItem, setNote,
    picked, setPicked, clearPicked, chosen, tab, rows, scope, query,
    // Where the editors stand (cols, full, dock) and where the border between
    // the list and them is. An editor of a service's own may open something
    // beside itself and has to know what room there is — note's tools widen
    // the pane by their own width rather than squeezing the text.
    panes, split, openRecord,
    // A tab of the service's own draws its own table; hand it the columns
    // machinery the kit's tables use so its columns drag and are remembered
    // too. Its own width prefix keeps it apart from the records' table.
    colsOf: L.colsOf, drag: L.drag, vw: L.vw }

  // A column may belong to some tabs only (a group's core on that group's tab).
  const cols = useMemo(() => L.colsOf('', colSets[''].map((c) => (c.id ? { ...c, id: c.id({ doc }) } : c))).filter((c) => !c.when || c.when(tab, { doc }))
    .map((c) => (typeof c.label === 'function' || typeof c.w === 'function'
      ? { ...c, label: typeof c.label === 'function' ? c.label({ doc }) : c.label, w: typeof c.w === 'function' ? c.w({ doc }) : c.w } : c)), [L.colsOf, colSets, tab, doc])   // eslint-disable-line react-hooks/exhaustive-deps
  const [tagAgain, setTagAgain] = useState(0)
  // The other services' tags are for the tags tab (its columns, its rows, a
  // merge's names); an editor's suggestions ask on their own (useSharedTags).
  // Asked when that tab is open, not five requests on every opening of a page.
  const tagSources = useTagSources(tagAgain, !!cls)
  const { isFavTag, toggleFavTag } = useFavTags()
  // Projects are tags marked as one (kept in project_manager): every tags tab
  // lists them, draws them as nameplates, and makes or changes them (tagproject.jsx).
  const [projAgain, setProjAgain] = useState(0)
  const projects = useProjects(projAgain)
  const projOf = useCallback((name) => projectOfTag(projects, name), [projects])
  const projChanged = () => {
    setProjAgain((n) => n + 1)
    forgetTagSources()
    setTagAgain((n) => n + 1)
    if (PORTAL_SERVICE.name === 'project_manager') reload()
  }
  // Their folders, as project_manager keeps them (its folder roots), for the folder column.
  const [projFolders, setProjFolders] = useState(null)
  const projProj = projects[0]?.proj
  useEffect(() => { if (cls && projProj) loadProjectFolders(projProj).then(setProjFolders) }, [!!cls, projProj, projAgain])   // eslint-disable-line react-hooks/exhaustive-deps
  const projFolderOf = (p) => { const n = projectFolder(p.name, projFolders); return projFolders?.dirs?.[n.normalize('NFC')] ? n : '' }
  const projCell = (name) => (isFlowTag(name) ? <FlowChip t={name} /> : projOf(name) ? <span className="rl-proj">{name}</span> : name)
  // A tags tab: after this service's count, a column per other service that
  // shares tags (and per record kind here that wears them too: an author
  // group), each saying how many wear the tag there.
  const perCols = useMemo(() => {
    if (!cls || cls.stored || !caseFree(clsField)) return []
    const own = PORTAL_SERVICE.name
    return [
      ...def.classes.filter((c) => c.stored && (doc?.[c.k] || []).some((r) => Array.isArray(r?.tags) && r.tags.length))
        .map((c) => ({ k: `cls:${c.k}`, w: 80, min: 46, label: c.label, num: true })),
      // Not the projects (a project is drawn in the name) nor the inbox's candidates: nothing wears those yet.
      ...tagSources.filter((s) => s.svc !== own && s.svc !== 'project_manager' && s.svc !== 'inbox').map((s) => ({ k: `svc:${s.svc}`, w: 96, min: 46, label: s.label, num: true })),
      // A project's tags and folder, as its tab in project_manager had them; empty on a plain tag.
      ...(projects.length ? [{ k: 'pj:tags', w: 220, min: 60, label: tr('rk_proj_tags') }, { k: 'pj:folder', w: 50, min: 40, label: tr('rk_proj_folder') }] : []),
    ]
  }, [cls, clsField, def, doc, tagSources, projects.length])
  const clsCols = useMemo(() => (cls ? L.colsOf('c:', [...classColumns(def, cls), ...perCols]).filter((c) => !c.when || c.when(tab, { doc })) : []), [L.colsOf, cls, def, tab, perCols, doc])   // eslint-disable-line react-hooks/exhaustive-deps
  const clsPick = !!cls?.stored && !!cls.pick       // a class that says `pick`: its rows are picked, and edited at once, as items are
  const mergeCols = useMemo(() => [{ k: 'chk', w: 26, min: 26, fix: true }, ...clsCols], [clsCols])
  // A tags tab lists the tags worn here — by its items, or by its other
  // records (an author group) — each with where else it is worn (tags.js),
  // and the ones this account starred on top. A class that says `shared`
  // lists every service's tags (project_manager).
  const classes = useMemo(() => {
    if (!cls) return []
    const q = query.trim().toLowerCase()
    let all = classRows(def, doc, cls, extra)
    if (!cls.stored && caseFree(clsField)) {
      const here = new Map(all.map((r) => [r.key, r]))
      const own = PORTAL_SERVICE.name
      // What this service wears now: its items' tags, and its other records'
      // (an author group's) — the same as its /api/tags says.
      const worn = Object.fromEntries(all.map((r) => [r.name, r.count]))
      const besides = new Map()           // tag → { 'cls:groups': 1 }, the records here that are not items
      for (const c of def.classes.filter((x) => x.stored)) {
        const n = new Map()
        for (const r of doc?.[c.k] || []) for (const t of Array.isArray(r?.tags) ? r.tags : []) {
          worn[t] = (worn[t] || 0) + 1
          n.set(tagKey(t), (n.get(tagKey(t)) || 0) + 1)
        }
        for (const [k, v] of n) besides.set(k, { ...(besides.get(k) || {}), [`cls:${c.k}`]: v })
      }
      // A project's tag is listed wherever the tab is, worn here or not.
      all = sharedTagRows(tagSources, { svc: own, tags: worn })
        .filter((t) => sharedOf(cls) || here.has(t.key) || besides.has(t.key) || !!projOf(t.name))
        .map((t) => ({ ...(here.get(t.key) || { key: t.key, name: t.name, count: 0 }),
          per: { ...besides.get(t.key), ...Object.fromEntries(t.by.filter((b) => b.svc !== own).map((b) => [`svc:${b.svc}`, b.n])),
            ...(projOf(t.name) ? { 'pj:tags': projOf(t.name).tags.join(' '), 'pj:folder': projFolderOf(projOf(t.name)) } : {}) } }))
    }
    // Every spelling the record holds is searched — an alias, a handle.
    all = all.filter((r) => !q || Object.values(r).flat().some((v) => typeof v === 'string' && v.toLowerCase().includes(q)))
    const f = cls.fields.find((x) => x.k === clsSort.k)
    const c = { def, doc, ...extra }
    const get = clsSort.k === 'count' ? (r) => r.count
      : clsSort.k.includes(':') ? (r) => r.per?.[clsSort.k] ?? null
        : f?.get ? (r) => f.get(r, c) : (r) => r[clsSort.k]
    // The one sort is shared by the class tabs: one this tab has no column for
    // (the tags tab's name, in the inbox) leaves it in the order it is kept.
    if (clsSort.k === 'count' || clsCols.some((x) => x.k === clsSort.k)) all.sort(bySome(get, clsSort.dir))
    return !cls.stored && caseFree(clsField) ? [...all.filter((r) => isFavTag(r.name)), ...all.filter((r) => !isFavTag(r.name))] : all
  }, [cls, clsCols, clsField, def, doc, query, clsSort, extra, tagSources, isFavTag, projOf, projFolders, setWide])   // eslint-disable-line react-hooks/exhaustive-deps
  // A class tab (the tags) filters as the items tab does: by its columns' values.
  const clsSorters = useMemo(() => {
    if (!cls) return {}
    const c = { def, doc, ...extra }
    return Object.fromEntries(clsCols.map(({ k }) => {
      const f = cls.fields.find((x) => x.k === k)
      const get = k === 'count' ? (r) => r.count : k.includes(':') ? (r) => r.per?.[k] ?? null
        : f?.get ? (r) => f.get(r, c) : (r) => (Array.isArray(r[k]) ? r[k].join(', ') : r[k])
      // Filtering a tags tab by a parent keeps what is inside it.
      if (k === 'name' && !cls.stored && caseFree(clsField)) get.many = (r) => [r.name]
      return [k, get]
    }))
  }, [cls, clsCols, clsField, def, doc, extra])
  const clsFilter = useFacetFilter(classes, clsSorters)
  const kindOf = (name) => (isFlowTag(name) ? 'flow' : projOf(name) ? 'project' : 'tag')
  const clsKinded = !cls || cls.stored || tagKind === 'all' ? classes : classes.filter((r) => kindOf(r.name) === tagKind)
  const clsShown = clsFilter.live ? clsKinded.filter(clsFilter.passes) : clsKinded
  // A tags tab is an outline: `agent/rack` under `agent`, which opens and shuts.
  // Looking for something opens everything, or the match would stay hidden.
  const [tagOpen, setTagOpen] = useState(() => new Set(load(projectKey(def.key, 'tagopen'), [])))
  useEffect(() => { save(projectKey(def.key, 'tagopen'), [...tagOpen]) }, [def.key, tagOpen])
  const tagFold = useCallback((k) => setTagOpen((s) => {
    const n = new Set(s)
    if (!n.delete(k)) n.add(k)
    return n
  }), [])
  const outline = !!cls && !cls.stored && caseFree(clsField)
  const clsLooking = !!query.trim() || clsFilter.live
  const clsRowsNow = useMemo(() => (!outline ? clsShown : tagTree(clsShown, (k) => clsLooking || tagOpen.has(k),
    (a, b) => (isFavTag(b.name) - isFavTag(a.name)) || byKeys(clsSort, clsSorters)(a, b))),
  [outline, clsShown, clsLooking, tagOpen, isFavTag, clsSort, clsSorters])
  const clsSel = useSelection(clsRowsNow)
  const nPicked = cls ? (clsPick ? clsSel.picked.size : 0) : tab?.kind === 'frame' ? 0 : picked.size      // said at the foot
  useEffect(() => { clsSel.clear() }, [cls?.k])   // eslint-disable-line react-hooks/exhaustive-deps
  const clsNested = outline && clsRowsNow.some((r) => r.kids)
  // A tagged tab (a shared tag's, or a project's — which reads its tags now,
  // so editing them changes what it shows): its rows, sorted and filtered here.
  const tgRec = tab?.kind === 'tagged' && tab.item ? items.find((x) => idOf(x) === tab.item) : null
  const tg = def.item.tagged || {}
  const tgRows = useTaggedRows(tab?.kind !== 'tagged' ? NONE : tgRec ? (tgRec[tg.tags || 'tags'] || NONE) : (tab.names || NONE),
    tgRec ? (tgRec[tg.match || 'match'] || 'or') : (tab.match || 'or'),
    // Every service's records but the projects themselves — this one's too, now any tags tab opens a project.
    'project_manager', tgRec ? labelOf(def, tgRec) : '')
  const [tgSort, setTgSort] = useState([{ k: 'date', dir: -1 }])
  const tgFilter = useFacetFilter(tgRows || NONE, TAGGED_SORTERS)
  const tgShown = useMemo(() => {
    if (!tgRows) return null
    const q = query.trim().toLowerCase()
    return tgRows.filter((r) => (!tgFilter.live || tgFilter.passes(r))
      && (!q || [r.svc, r.kind, r.date, r.what, r.sub].some((v) => String(v || '').toLowerCase().includes(q))))
      .sort(byKeys(tgSort, TAGGED_SORTERS))
  }, [tgRows, tgFilter.live, tgFilter.passes, query, tgSort])
  // A filter is the tab's own: another tab starts without it.
  useEffect(() => { clsFilter.clear(); tgFilter.clear() }, [tab?.id])   // eslint-disable-line react-hooks/exhaustive-deps
  const fNow = tab?.kind === 'items' ? filter : tab?.kind === 'tagged' ? tgFilter : cls && !merge.mode ? clsFilter : null

  const showEdit = L.showEdit && !!doc
  const showList = !showEdit || L.showList
  // The calendar keeps CAL_MIN for itself: an editor dragged wider stops there,
  // and a button at the edge offers the whole width instead (calFull). (A window
  // too narrow for both has no list beside an editor at all: useRackList.)
  const docked = paneLayout(panes, showList, showEdit).handle
  const calRoom = L.vw - (!BARE && menuState.open ? menuWidth() : 0)
  const calSide = tab?.kind === 'calendar' && showEdit && showList && !panes.full && (docked === 'left' || docked === 'right') && calRoom > 0
  const calNeed = Math.ceil(CAL_MIN / calRoom * 1000) / 10          // the calendar's least share, %
  // The timeline is not squeezed by an editor beside it: it keeps the whole
  // width and its place, and the editor lies over that side of it. So does the
  // month where the calendar and a readable editor (EDIT_MIN) cannot both fit.
  const calCover = calSide && (calMode === 'timeline' || calRoom < CAL_MIN + EDIT_MIN)
    && !(panes.cols.includes(LEFT) && panes.cols.some((c) => c !== LEFT))
  const calLimit = !calSide || calCover ? null : docked === 'left' ? { max: 100 - calNeed } : { min: calNeed }
  split.setLimit(calLimit)
  // The button shows while the drag presses against the edge, and goes 3s after the last press.
  const [calPush, setCalPush] = useState(false)
  useEffect(() => {
    if (!split.pushed) return undefined
    setCalPush(true)
    const t = setTimeout(() => setCalPush(false), 3000)
    return () => clearTimeout(t)
  }, [split.pushed])
  useEffect(() => {
    if (!calLimit) return
    const share = docked === 'left' ? 100 - split.pct : split.pct
    if (share < calNeed) split.setPct(docked === 'left' ? 100 - calNeed : calNeed)   // the window narrowed
  })
  const calFull = !!calLimit && calPush && (
    <button type="button" className="rl-btn rl-split-full" title={tr('rk_full_width')}
      onPointerDown={(e) => e.stopPropagation()} onClick={() => panes.setFull(true)}><Ico name="corners-out" /></button>
  )
  const order = asSorts(sort).length ? asSorts(sort) : asSorts(def.item.order)

  // Today, when the table is in date order: what is on now is lit, and a line
  // runs where today falls — between what has begun and what has not.
  const nowAt = useMemo(() => {
    const n = def.item.now
    if (!n || order[0]?.k !== n.start) return null
    const today = new Date().toLocaleDateString('sv-SE')      // YYYY-MM-DD, local
    const day = (r, k) => String(r?.[k] || '').slice(0, 10)
    const on = new Set()
    let line = -1, prev = null
    rows.forEach((r, i) => {
      const s = day(r, n.start)
      if (!s) return
      if (s <= today && today <= (day(r, n.end) || s)) on.add(idOf(r))
      const begun = s <= today
      if (prev !== null && prev !== begun && line < 0) line = i
      prev = begun
    })
    return { on, line }
  }, [def, order, rows])

  // ── a wearable class (tags): rename, merge or take it off every item ──────
  // A field may say how a record changes beyond the field itself (`fold`): a
  // main tag that was one of the names going.
  // A tag is the same tag in any case: every spelling of one goes with it.
  const goneHas = (field, gone) => (caseFree(field)
    ? ((s) => new Set(gone.map(tagKey)).has(tagKey(s))) : (x) => gone.includes(x))
  const foldNames = (field, gone, to) => items.map((r) => {
    if (field.fold) return field.fold(r, gone, to)
    const v = r[field.k], has = goneHas(field, gone)
    if (Array.isArray(v)) {
      if (!v.some(has)) return r
      const next = []
      for (const x of v) { const y = has(x) ? to : x; if (y && !next.includes(y)) next.push(y) }
      return { ...r, [field.k]: next }
    }
    return has(v) ? { ...r, [field.k]: to || '' } : r
  })
  const wearing = (field, gone) => items.filter((r) => {
    const v = r[field.k], has = goneHas(field, gone)
    return Array.isArray(v) ? v.some(has) : has(v)
  })
  // Every tag in use, wherever this tab reaches.
  const tagNames = (c) => uniqueTags([...classRows(def, doc, c, extra).map((r) => r.name),
    ...tagSources.filter((s) => sharedOf(c) || s.svc === PORTAL_SERVICE.name).flatMap((s) => Object.keys(s.tags || {}))])
  /** Several renames in turn, through the same door a rename from elsewhere
   *  comes in by: each service's own /api/tags/rename, this one's included. */
  const renameTags = async (c, moves) => {
    const bad = []
    forgetTagSources()
    for (const { from, to } of moves) {
      const here = await renameTagHere([from], to)
      if (here) bad.push(`${PORTAL_SERVICE.name} (${here})`)
      if (sharedOf(c) && PROJECT_LINKED) {
        const res = await renameTagEverywhere([from], to, { skip: PORTAL_SERVICE.name, wearing: true })
        bad.push(...res.filter((r) => r.error).map((r) => `${r.label} (${r.error})`))
      }
    }
    forgetTagSources()
    setTagAgain((n) => n + 1)
    await reload()
    setNote(bad.length ? tr('rk_rename_failed_in', bad.join(' · ')) : tr('rk_moved_n', moves.length))
    return !bad.length
  }

  // ── the selection: edit it all at once, or put it in a list ──────────────
  const listClasses = def.classes.filter((c) => c.list)
  // The list whose tab this is, when it is one.
  const inList = tab?.of ? listClasses.find((c) => c.k === tab.of) : null
  const openMany = () => {
    const ids = items.filter((r) => picked.has(idOf(r))).map(idOf)
    if (!ids.length) return
    panes.close('many')
    setTimeout(() => openEdit({ id: 'many', kind: 'many', ids, label: tr("rk_n_at_once", ids.length, def.unit) }), 0)
  }
  const openManyOf = (c) => {
    const ids = (doc[c.k] || []).filter((r) => clsSel.picked.has(r.id)).map((r) => r.id)
    if (!ids.length) return
    panes.close('many')
    setTimeout(() => openEdit({ id: 'many', kind: 'many', of: c.k, ids, label: tr("rk_n_at_once", ids.length, unitOf(c)) }), 0)
  }
  const unitOf = (c) => c.unit || ` ${c.noun}`
  const pickedKeys = () => {
    const idk = def.item.id || 'id'
    return items.filter((r) => picked.has(idOf(r))).map((r) => r[idk])
  }
  async function putInList(c, listId) {
    const add = pickedKeys()
    if (!add.length) return
    const ik = c.list.ids
    const now = new Date().toISOString()
    const recs = doc[c.k] || []
    let next, name
    if (listId === '+new') {
      // Named for the day it was made — and -2, -3 when that day has one.
      const used = new Set(recs.map((r) => r.name))
      name = now.slice(0, 10)
      for (let n = 2; used.has(name); n += 1) name = `${now.slice(0, 10)}-${n}`
      // A new list starts with its fields' defaults, as one made in its editor does.
      const blank = Object.fromEntries(c.fields.filter((f) => !f.get && f.store !== false && f.k !== ik)
        .map((f) => [f.k, f.default ?? typeOf(f).empty()]))
      next = [{ ...blank, id: newId(), name, [ik]: add, ...(c.list.owner ? { [c.list.owner]: ME } : {}), createdAt: now, updatedAt: now }, ...recs]
    } else {
      const l = recs.find((x) => x.id === listId)
      name = l?.name || ''
      next = recs.map((x) => (x.id === listId
        ? { ...x, [ik]: [...(x[ik] || []), ...add.filter((id) => !(x[ik] || []).includes(id))], updatedAt: now } : x))
    }
    if (await commit({ [c.k]: next }, tr("rk_put_in_list", add.length, def.unit, name, c.noun))) {
      clearPicked()
      // A list just made is opened: its items, beside what to do with them.
      if (listId === '+new') {
        const id = next[0].id
        openTab({ id: `${c.k}:${id}`, kind: 'items', of: c.k, key: id, name, label: name })
      }
    }
  }
  async function takeOutOfList(c, listId) {
    const out = new Set(pickedKeys())
    const ik = c.list.ids
    const next = (doc[c.k] || []).map((x) => (x.id === listId
      ? { ...x, [ik]: (x[ik] || []).filter((id) => !out.has(id)), updatedAt: new Date().toISOString() } : x))
    if (await commit({ [c.k]: next }, tr("rk_took_out_of", out.size, def.unit, c.noun))) clearPicked()
  }
  // My lists first: they are the ones I am filling.
  const listsFor = (c) => [...(doc?.[c.k] || [])].sort((a, b) => (
    (c.list.owner ? (b[c.list.owner] === ME) - (a[c.list.owner] === ME) : 0)
    || String(b.updatedAt || b.createdAt || '').localeCompare(String(a.updatedAt || a.createdAt || ''))))

  function editorFor(etab) {
    if (slots.editors?.[etab.kind]) return slots.editors[etab.kind](etab, api)
    if (etab.kind === 'folder') return <RackFolder key={etab.who} name={etab.who} say={setNote} />
    // The browsing tab (browse.jsx openBrowse): a folder on the host to pick from.
    if (etab.kind === 'browse') return <RackBrowse key={etab.who} etab={etab} api={api} />
    if (etab.kind === 'frame') return <RackFrame key={etab.mount || etab.src} src={etab.src} label={etab.label} />
    if (etab.kind === 'many' && etab.of) {
      const c = def.classes.find((x) => x.k === etab.of)
      if (!c) return null
      // The class's records in the items' place. Deleting stays one at a time, in the record's own editor.
      const as = { ...def, unit: unitOf(c), item: { key: c.k, noun: c.noun, fields: c.fields, fill: c.fill, label: (r) => rowLabel(c, r) } }
      return (
        <RackBulkEditor def={as} doc={doc} ids={etab.ids || []} onSave={commit} onCancel={() => panes.close(etab.id)}
          ctx={{ ...ctx, openItem: (id) => openClass(c, findStored(c, id)) }} />
      )
    }
    if (etab.kind === 'many') {
      return (
        <RackBulkEditor def={def} doc={doc} ids={etab.ids || []} ctx={ctx} onSave={commit}
          canDelete={IS_ADMIN && !LOCKED} onCancel={() => panes.close(etab.id)}
          onDeleted={() => { panes.close(etab.id); clearPicked() }} />
      )
    }
    if (etab.kind === 'file') {
      const rec = items.find((r) => idOf(r) === etab.who)
      return <RackFilePane value={rec?.[etab.field]} say={setNote} />
    }
    if (etab.kind === 'item') {
      const rec = etab.who ? items.find((r) => idOf(r) === etab.who) : null
      return (
        <RackItemEditor key={`${etab.mount || etab.id}:${zone}`} def={def} doc={doc} rec={rec} seed={etab.seed} ctx={ctx} onSave={commit}
          canDelete={IS_ADMIN && !LOCKED} onCancel={() => panes.close(etab.id)} guard={(fn) => panes.guard(etab.id, fn)}
          onClone={(seed) => openItem(null, null, seed)} occ={etab.occ}
          onStep={(id, occ, day) => {
            const r = items.find((x) => idOf(x) === id)
            followFlow(day)
            if (r) panes.step(etab.id, { id: `item:${id}`, kind: 'item', who: id, occ, label: labelOf(def, r) })
          }}
          // As a class editor's (below): the document, the record, and a close that may show another editor instead.
          actions={def.item.actions ? (f, setF) => def.item.actions(f, setF, { ...ctx, doc, rec, close: (then) => {
            panes.close(etab.id)
            const t = panes.tabs.find((x) => x.id === then)
            if (t) panes.open(t)
          } }) : itemButtons(def, ctx, doc)}
          // A draft that made itself (item.autoCreate) becomes the record's tab in place,
          // the same editor kept mounted (`mount`), so what is being typed is not lost.
          onCreated={(r, stay) => (stay
            ? panes.step(etab.id, { id: `item:${idOf(r)}`, kind: 'item', who: idOf(r), label: labelOf(def, r), mount: etab.mount || etab.id })
            : (panes.close(etab.id), openItem(idOf(r), r)))}
          onDeleted={(r) => {
            panes.close(etab.id)
            setPicked((s) => { if (!s.has(idOf(r))) return s; const n = new Set(s); n.delete(idOf(r)); return n })
          }} />
      )
    }
    if (etab.kind === 'merge') {
      const c = def.classes.find((x) => x.k === etab.of)
      const field = c && wornBy(def, c)
      if (!field) return null
      if (c.stored && c.merge) {
        // Records folded into one: the class says how (the items follow).
        const rowsNow = classRows(def, doc, c, extra)
        const live = rowsNow.filter((r) => (etab.names || []).includes(r.name)).map((r) => r.key)
        const users = items.filter((r) => live.some((k) => wears(r, field, k)))
        return (
          <RackMerge names={etab.names || []} noun={c.noun} exists={rowsNow.map((r) => r.name)}
            count={(t) => rowsNow.find((r) => r.name === t)?.count || 0}
            users={users.map((r) => labelOf(def, r))}
            onMerge={async (gone, to) => {
              if (await commit(c.merge(doc, gone, to),
                tr("rk_merged_into_one_n", c.noun, gone.length + 1, to, users.length, def.unit))) {
                panes.close(etab.id); merge.off()
              }
            }}
            onCancel={() => panes.close(etab.id)} />
        )
      }
      const exists = classRows(def, doc, c, extra).map((r) => r.name)
      const users = wearing(field, etab.names || [])
      return (
        <RackMerge names={etab.names || []} noun={field.label || c.noun} exists={exists}
          count={(t) => wearing(field, [t]).length}
          users={users.map((r) => labelOf(def, r))}
          moved={field.moved ? (to) => field.moved(users, etab.names || [], to) : []}
          movedWhy={field.movedWhy}
          onMerge={async (gone, to) => {
            // A shared tag is merged in every other service too.
            if (sharedOf(c) && PROJECT_LINKED) {
              const res = await renameTagEverywhere(gone, to, { skip: PORTAL_SERVICE.name })
              const bad = res.filter((r) => r.error).map((r) => `${r.label} (${r.error})`)
              if (bad.length) setNote(tr('rk_rename_failed_in', bad.join(' · ')))
              setTagAgain((n) => n + 1)
            }
            if (await commit({ [def.item.key]: foldNames(field, gone, to) },
              tr("rk_merged_into_one_n", field.label || c.noun, gone.length + 1, to, users.length, def.unit))) {
              panes.close(etab.id); merge.off()
            }
          }}
          onCancel={() => panes.close(etab.id)} />
      )
    }
    if (etab.kind === 'move') {
      const c = def.classes.find((x) => x.k === etab.of)
      if (!c) return null
      return (
        <RackMoveTags names={etab.names || []} all={tagNames(c)}
          scope={tr(sharedOf(c) && PROJECT_LINKED ? 'rk_move_everywhere' : 'rk_move_here')}
          onMove={async (moves) => { if (await renameTags(c, moves)) { panes.close(etab.id); merge.off() } }}
          onCancel={() => panes.close(etab.id)} />
      )
    }
    if (etab.kind === 'class') {
      const c = def.classes.find((x) => x.k === etab.of)
      if (!c) return null
      if (c.stored) {
        const rec = etab.who ? findStored(c, etab.who) : null
        return (
          <RackItemEditor key={`${etab.id}:${zone}`} def={def} doc={doc} rec={rec} fields={c.fields} listKey={c.k} noun={c.noun} cls={c}
            // A name worn with no record behind it opens as a new one, already named.
            seed={!rec && etab.who && c.keyBy === 'name' ? { name: etab.who } : etab.seed}
            onClone={c.clone && !LOCKED ? (seed) => openClass(c, null, seed) : undefined}
            ctx={ctx} onSave={commit} onCancel={() => panes.close(etab.id)} guard={(fn) => panes.guard(etab.id, fn)}
            actions={c.actions ? (f, setF) => c.actions(f, setF, { ...ctx, doc, rec, close: (then) => {
              // `then`: the editor to show instead, if it is open too.
              panes.close(etab.id)
              const t = panes.tabs.find((x) => x.id === then)
              if (t) panes.open(t)
            } }) : undefined}
            // A list is its maker's to delete, or a manager's.
            canDelete={IS_ADMIN || (!!c.list?.owner && !!rec && rec[c.list.owner] === ME)}
            onCreated={(r) => { panes.close(etab.id); openClass(c, r) }}
            onDeleted={() => panes.close(etab.id)} />
        )
      }
      const field = wornBy(def, c)
      const names = classRows(def, doc, c, extra).map((r) => r.name)
      // A tag with others inside it: they follow a rename, and it is not deleted.
      const hasKids = (g) => caseFree(field) && tagNames(c).some((n) => tagKey(n) !== tagKey(g) && tagWithin(n, g))
      // A project's own tag renamed everywhere: its name (`+name`) follows, the
      // tag's last part; deleted everywhere, the project goes with it.
      const pj = sharedOf(c) && caseFree(field) ? projOf(etab.who) : null
      const projFollows = async (to) => {
        if (!pj) return
        const name = to ? to.slice(to.lastIndexOf('/') + 1) : ''
        if (name === pj.name) return
        await saveProject(pj, name ? { name } : null).catch((e) => setNote(tr('rk_proj_failed', e.message)))
        projChanged()
      }
      return (
        <RackEditClass name={etab.who} noun={c.noun} wears={tr("rk_x_using", def.item.noun)} unit={def.unit}
          exists={names} wearing={(gone) => (caseFree(field) ? items.filter((r) => gone.some((g) => wears(r, field, g))) : wearing(field, gone))
            .map((r) => ({ id: idOf(r), label: labelOf(def, r) }))}
          onOpen={openItem}
          onSave={async (gone, to, said) => {
            if (gone.some(hasKids)) {
              if (gone.some((g) => tagKey(g) !== tagKey(to) && tagWithin(to, g))) { setNote(tr('rk_move_inside')); return }
              const ok = await renameTags(c, tagRenames(tagNames(c), gone, to))
              await projFollows(to)
              if (ok) panes.close(etab.id)
              return
            }
            // A shared tag is renamed (or merged) in every other service too.
            if (sharedOf(c) && PROJECT_LINKED) {
              const res = await renameTagEverywhere(gone, to, { skip: PORTAL_SERVICE.name })
              const bad = res.filter((r) => r.error).map((r) => `${r.label} (${r.error})`)
              if (bad.length) setNote(tr('rk_rename_failed_in', bad.join(' · ')))
              setTagAgain((n) => n + 1)
            }
            const ok = await commit({ [def.item.key]: foldNames(field, gone, to) }, said)
            await projFollows(to)
            if (ok) panes.close(etab.id)
          }}
          onCancel={() => panes.close(etab.id)}
          onDelete={IS_ADMIN && !hasKids(etab.who) ? async () => {
            // A shared tag goes from every other service too (an empty new name).
            if (sharedOf(c) && PROJECT_LINKED) {
              const res = await renameTagEverywhere([etab.who], '', { skip: PORTAL_SERVICE.name })
              const bad = res.filter((r) => r.error).map((r) => `${r.label} (${r.error})`)
              if (bad.length) setNote(tr('rk_rename_failed_in', bad.join(' · ')))
              setTagAgain((n) => n + 1)
            }
            const ok = await commit({ [def.item.key]: foldNames(field, [etab.who], '') }, tr("rk_removed_name", etab.who))
            await projFollows('')
            if (ok || sharedOf(c)) panes.close(etab.id)
          } : null}
          deleteWarn={pj ? tr('rk_proj_delete_warn', pj.name) : undefined}>
          {/* A tag may be a project: its description, period and what else it gathers. */}
          {caseFree(field) && <RackTagKind tag={etab.who} projects={projects} onChanged={projChanged} say={setNote}
            // A tag made a flow (`>name`) or back: renamed through the whole set, whatever this tab reads.
            onRename={async (to) => {
              const all = { ...c, shared: true }
              if (await renameTags(all, tagRenames(tagNames(all), [etab.who], to))) panes.close(etab.id)
            }} />}
          {/* A shared tag: what wears it in the other services, each opening in a pane here. */}
          {sharedOf(c) && <RackTagged names={[etab.who]} skip={PORTAL_SERVICE.name} onOpen={openRecord} />}
        </RackEditClass>
      )
    }
    return <p className="rl-msg">{tr("rk_cannot_draw_editor")}</p>
  }

  const slotTab = tab?.kind === 'slot' ? (slots.tabs || []).find((t) => t.id === tab.id) : null
  // A class row's cells are drawn by its fields' types, as an item's are —
  // and a field may draw its own (a count you press to get the papers).
  const clsPeople = isRef(clsField) && clsField.to?.svc === 'authors'     // its rows are people of authors
  const classCells = (r, i) => {
    const c = { def, doc, ...ctx, rec: r }
    return {
      num: i + 1,
      ...Object.fromEntries(cls.fields.filter((f) => f.col).map((f) => {
        const fc = { ...c, field: f }
        return [f.k, f.cell ? f.cell(r, fc) : typeOf(f).cell(valueOf(f, r, fc), fc)]
      })),
      ...(cls.stored ? {} : { name: !r.name ? D : clsPeople ? named(r.name, r.linked ? { id: r.key.slice(3) } : r.name) : projCell(r.name) }),
      count: r.count || D,
      ...Object.fromEntries(perCols.map((p) => [p.k, r.per?.[p.k] || D])),
      ...(projOf(r.name) ? {
        'pj:tags': <span className="rl-projs">{projOf(r.name).tags.map((t) => <span key={t} className="rl-tag">{t}</span>)}</span>,
        'pj:folder': r.per?.['pj:folder'] ? (
          <button type="button" className="rl-ok rl-lnk" title={r.per['pj:folder']}
            onClick={(e) => { e.stopPropagation(); openProjectFolder(projOf(r.name).proj, r.per['pj:folder']).catch((x) => setNote(x.message)) }}><Ico name="check" /></button>
        ) : D,
      } : {}),
      fav: <RackStar on={isFavTag(r.name)} onToggle={() => toggleFavTag(r.name)} />,
    }
  }

  const beforeSettings = useRef(null)
  const setMenu = menuState.setOpen
  const frameRef = useRef(null)
  // A frame tab (another service's list) has that page's own ⋯ and find: this
  // bar's open its menu and search its list, by message.
  const toFrame = (msg) => frameRef.current?.contentWindow?.postMessage(msg, window.location.origin)
  const [frameFind, setFrameFind] = useState('')
  useEffect(() => { if (BARE) setMenu(false); setFrameFind('') }, [L.active])
  // …and closes it as this page's own would: Esc.
  useEffect(() => {
    if (tab?.kind !== 'frame') return undefined
    const off = (e) => { if (e.key === 'Escape') toFrame({ rackMenu: 'close' }) }
    document.addEventListener('keydown', off)
    return () => document.removeEventListener('keydown', off)
  }, [tab?.kind])
  useEffect(() => {
    if (!BARE) return undefined
    const take = (e) => {
      if (e.origin !== window.location.origin) return
      if (e.data?.rackMenu) setMenu((m) => (e.data.rackMenu === 'close' ? false : !m))
      if (typeof e.data?.rackFind === 'string') setQuery(e.data.rackFind)
    }
    window.addEventListener('message', take)
    return () => window.removeEventListener('message', take)
  }, [])

  const barBox = useRef(null)
  // Settings: a tab on the bar while it is open, with a × of its own, over the whole page. The editors step
  // aside and are back when it closes; one asked for meanwhile (⌥3, a folder's record) closes it.
  const inSettings = L.active === 'settings'
  const barTabs = tabs.filter((t) => t.id !== 'settings' || inSettings)
  const spread = useTabSpread(barBox, barTabs.length, L.active, !BARE)
  const hasSettings = FIXED.some((t) => t.id === 'settings')
  const leaveSettings = () => L.setActive(beforeSettings.current?.tab || FIRST)
  const toggleSettings = () => {
    if (inSettings) { leaveSettings(); return }
    beforeSettings.current = { tab: L.active, hid: panes.showing }
    L.setActive('settings')
    panes.setHidden(true)
  }
  useEffect(() => {
    if (inSettings || !beforeSettings.current?.hid) return
    beforeSettings.current.hid = false
    panes.setHidden(false)
  }, [inSettings])   // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (inSettings && panes.showing) leaveSettings() }, [panes.showing])   // eslint-disable-line react-hooks/exhaustive-deps
  // A frame tab's menu is the page inside it, so this column stays out of the way;
  // the calendar has a column of its own, which this one covers (rl-mod-over): shut there until it is
  // asked for, whatever it is on the other tabs.
  const onCal = tab?.kind === 'calendar'
  const [calMenu, setCalMenu] = useState(false)
  useEffect(() => { if (!onCal) setCalMenu(false) }, [onCal])
  const railOpen = onCal ? calMenu : menuState.open && tab?.kind !== 'frame'

  // What this tab can do, in the column the menu opens: a section per kind of
  // thing — making, the selection, merging, what is shown. +new stands on the
  // title bar, right of the menu, whether the column is open or not, and first
  // in the menu too. What makes something new says so with a + (+new, +daily).
  // `item.canAdd(doc)` false: no +new for items here (a service setting says so).
  const newTitle = tr("rk_add_new_x", cls?.stored ? cls.noun : def.item.noun)
  const makeNew = () => (cls?.stored ? openClass(cls, null) : newItem())
  const newButton = LOCKED || (!cls?.stored && def.item.canAdd && !def.item.canAdd(doc)) ? null : (
    <button type="button" className="rl-btn rl-new" title={newTitle} onClick={makeNew}>+New</button>
  )
  /** What a tab is called NOW: a record's own label, read from the list each
   *  time rather than kept from when the tab opened (RackPaneStrip). A record
   *  the list has not got — one not loaded, or a frame, a file, a folder —
   *  keeps the label it was opened with. */
  const tabName = useCallback((t) => {
    if (t.kind === 'item' && t.who) {
      const r = (doc?.[def.item.key] || []).find((x) => idOf(x) === t.who)
      if (r) return labelOf(def, r)
    }
    if (t.kind === 'class' && t.stored && t.who) {
      const c = (def.classes || []).find((x) => x.k === t.of)
      const r = c && findStored(c, t.who)
      if (r) return rowLabel(c, r)
    }
    return ''
  }, [doc, def, idOf])   // eslint-disable-line react-hooks/exhaustive-deps

  const menuRows = (
    <>
      {/* The service: making in it, and the service itself (reload, settings) — one section. */}
      <MenuRow icon="gear-six" title={tr("rk_menu_service")}>
        {newButton}
        {slots.commands?.(api)}
        {!BARE && <button type="button" className="rl-btn" title={tr("rk_reload_service")} onClick={() => window.location.reload()}>{tr("rk_reload")}</button>}
        {!BARE && hasSettings && (
          <button type="button" className={`rl-btn${inSettings ? ' on' : ''}`} aria-pressed={inSettings}
            onClick={toggleSettings}>{tr("rk_tab_settings")}</button>
        )}
        {/* What was deleted, and the way back — a manager's, as deleting is.
            A tab of its own when opened, not one always in the strip. */}
        {IS_ADMIN && def.trash !== false && (
          <button type="button" className={`rl-btn${tab?.kind === 'trash' ? ' on' : ''}`} title={tr("rk_trash_hint")}
            onClick={() => openTab({ id: 'trash', kind: 'trash', label: tr("rk_trash") })}>{tr("rk_trash")}</button>
        )}
      </MenuRow>
      {/* The table's column sets (item.columnSets): one pressed. */}
      {def.item.columnSets?.length > 1 && (
        <MenuRow icon="table" title={tr("rk_menu_columns")}>
          {def.item.columnSets.map((c) => (
            <button key={c.id} type="button" className={`rl-btn${columnSetOf(def, colSet)?.id === c.id ? ' on' : ''}`}
              aria-pressed={columnSetOf(def, colSet)?.id === c.id} onClick={() => setColSet(c.id)}>{c.label}</button>
          ))}
        </MenuRow>
      )}
      {BARE ? (
        <MenuRow>
          {panes.tabs.length > 0 && (
            <button type="button" className="rl-btn" title={tr("rk_close_editors_hint")} onClick={() => panes.leaveAll()}>{tr("rk_close_editors_n", panes.tabs.length)}</button>
          )}
        </MenuRow>
      ) : (
        <>
          <MenuRow icon="tabs" title={tr("rk_menu_tabs")}>
            <RackReopen panes={panes} closed={reopen} name={tabName} openList={openTab} />
            <button type="button" data-spread className={`rl-btn${spread.all ? ' on' : ''}`} disabled={!spread.all && !spread.over}
              aria-expanded={spread.all} title={tr(spread.all ? "rk_tabs_one_row" : "rk_tabs_all")} onClick={() => spread.setAll((a) => !a)}>{tr(spread.all ? "rk_menu_tabs_one" : "rk_menu_tabs_all")}</button>
            <button type="button" className="rl-btn" disabled={!L.opened} title={tr("rk_close_tabs_hint")} onClick={L.closeOpened}>{tr("rk_close_tabs")}</button>
            {panes.count > 0 && panes.hidden && (
              <RackPaneTools panes={panes} />
            )}
          </MenuRow>
        </>
      )}
      {/* What is always there stands first; what this tab or this moment adds
          comes after it, in a colour of its own (rack.css `.rl-menu-extra`) —
          what is shown first, as most tabs have it, then picking and merging. */}
      <MenuRow extra icon="eye" title={tr("rk_menu_show")}>
        {fNow && <span data-keep className="rl-menu-keep"><FilterBar f={fNow} /></span>}
        {tab?.kind === 'items' && (def.item.quick || []).map((q) => (
          <button key={q.id} type="button" data-keep className={`rl-btn${quick.includes(q.id) ? ' on' : ''}`} title={q.title}
            onClick={() => setQuick((xs) => (xs.includes(q.id) ? xs.filter((x) => x !== q.id) : [...xs, q.id]))}>{q.label}</button>
        ))}
        {!BARE && slots.keepTools?.(api)}
        {slots.show?.(api)}
      </MenuRow>
      {/* Faint with nothing picked, not gone: what is below them stays put as rows are picked. */}
      <MenuRow extra icon="check-circle" title={tr("rk_menu_pick")}>
        {tab?.kind === 'items' && (
          <button type="button" className="rl-btn" title={tr("rk_bulk_edit_hint")} disabled={picked.size < 2}
            onClick={openMany}>{tr("rk_bulk_edit_n", picked.size)}</button>
        )}
        {clsPick && (
          <button type="button" className="rl-btn" title={tr("rk_bulk_edit_hint")} disabled={clsSel.picked.size < 2}
            onClick={() => openManyOf(cls)}>{tr("rk_bulk_edit_n", clsSel.picked.size)}</button>
        )}
        {/* The other reading of "open what I picked": not one form over all of
            them (above) but each in a tab of its own, to go through one by one.
            ponytail: no ceiling — 40 picked rows is 40 editors, and the tab
            strip is what says so. Put one in if anyone ever does it twice. */}
        {tab?.kind === 'items' && (
          <button type="button" className="rl-btn" title={tr("rk_open_each_hint")} disabled={!picked.size}
            onClick={() => chosen.forEach((r) => openItem(idOf(r), r))}>{tr("rk_open_each_n", picked.size)}</button>
        )}
        {tab?.kind === 'items' && listClasses.map((c) => (
          <Select key={c.k} className="rl-btn rl-pick" value="" disabled={!picked.size}
            onChange={(e) => e.target.value && putInList(c, e.target.value)}>
            <option value="">{tr("rk_put_in_x", c.noun)}</option>
            <option value="+new">{tr("rk_add_new_x", c.noun)}</option>
            {listsFor(c).map((l) => (
              <option key={l.id} value={l.id}>
                {l.name || l.id.slice(0, 8)} ({(l[c.list.ids] || []).length}){c.list.owner && l[c.list.owner] && l[c.list.owner] !== ME ? ` · ${l[c.list.owner]}` : ''}
              </option>
            ))}
          </Select>
        ))}
        {inList && (
          <button type="button" className="rl-btn rl-tabonly"
            onClick={() => { const l = findStored(inList, tab.key); if (l) openClass(inList, l) }}>{tr("rk_edit_x", inList.noun)}</button>
        )}
        {inList && (
          <button type="button" className="rl-btn" disabled={!picked.size} title={tr("rk_remove_from_this_hint", inList.label)}
            onClick={() => takeOutOfList(inList, tab.key)}>{tr("rk_remove_from_x_n", inList.label, picked.size)}</button>
        )}
        {slots.pick?.(api)}
      </MenuRow>
      {/* A tags tab: this service's tags, or the set's (every service in it). */}
      {outline && (
        <MenuRow extra icon="shapes" title={tr('rk_kind')}>
          <div className="rl-seg">
            {['all', 'project', 'flow'].map((k) => (
              <button key={k} type="button" className={`rl-btn${tagKind === k ? ' on' : ''}`} onClick={() => setTagKind(k)}>{tr(`rk_kind_${k}`)}</button>
            ))}
          </div>
        </MenuRow>
      )}
      {/* A tags tab makes projects: a name, and it is a project's tag (tagproject.jsx). */}
      {outline && PROJECT_LINKED && (
        <MenuRow extra icon="folder" title={tr('rk_menu_project')}>
          <RackNewProject projects={projects} say={setNote} picked={merge.mode ? merge.names : undefined}
            onMade={(tag) => { projChanged(); openClass(cls, { name: tag }) }} />
        </MenuRow>
      )}
      {outline && !cls.shared && PROJECT_LINKED && (
        <MenuRow extra icon="crosshair" title={tr('rk_tag_scope')}>
          <div className="rl-seg">
            <button type="button" className={`rl-btn${!setWide ? ' on' : ''}`} onClick={() => setSetWide(false)}>{tr('rk_tag_scope_here')}</button>
            <button type="button" className={`rl-btn${setWide ? ' on' : ''}`} onClick={() => setSetWide(true)}>{tr('rk_tag_scope_set')}</button>
          </div>
        </MenuRow>
      )}
      <MenuRow extra icon="stack" title={tr("rk_menu_merge")}>
        {mergeable && (
          <RackMergeButtons merge={merge} noun={cls.stored ? cls.noun : (clsField.label || cls.noun)}
            onOpen={(names) => openEdit({ id: `merge:${cls.k}`, kind: 'merge', of: cls.k, names,
              label: tr("rk_merge_n_x", cls.stored ? cls.noun : (clsField.label || cls.noun), names.length) })} />
        )}
        {mergeable && merge.mode && outline && (
          <button type="button" className="rl-btn" disabled={!merge.size}
            onClick={() => openEdit({ id: `move:${cls.k}`, kind: 'move', of: cls.k, names: merge.names, label: tr('rk_move_n_x', merge.size) })}>
            {tr('rk_move_n', merge.size)}</button>
        )}
        {/* `bundle`: the names picked, as a new item wearing them (a project of
            tags) — matching any of them, or (`bundle.match`, the item's field
            for it) all of them. */}
        {mergeable && merge.mode && cls.bundle && ['or', 'and'].map((m) => (
          <button key={m} type="button" className={`rl-btn${m === 'or' ? ' rl-go' : ''}`} disabled={!merge.size}
            onClick={() => {
              openItem(null, null, { [clsField.k]: merge.names,
                ...(cls.bundle.match ? { [cls.bundle.match]: m } : {}),
                ...(def.item.label === 'name' || !def.item.label ? { name: merge.names.join('_') } : {}) })
              merge.off()
            }}>
            {tr(m === 'or' ? 'rk_bundle_any_n' : 'rk_bundle_all_n', def.item.noun, merge.size)}</button>
        ))}
      </MenuRow>
    </>
  )
  const menuButton = (
    <RackMenu m={{ ...menuState, open: railOpen }} label={tr("rk_menu")}
      lit={!!(quick.length || slots.keepOn || (panes.count > 0 && panes.hidden))}
      onToggle={tab?.kind === 'frame' ? () => toFrame({ rackMenu: 'toggle' }) : onCal ? () => setCalMenu((m) => !m) : undefined}
      beside={tab?.kind !== 'frame' && <>{newButton && <BarIcon icon="plus" title={newTitle} onClick={makeNew} />}<FilterIcons f={fNow} /></>}>{menuRows}</RackMenu>
  )
  // The search, at the foot's left (bar.jsx, FootFind).
  const [findText, setFind, findHint] = tab?.kind === 'frame'
    ? [frameFind, (v) => { setFrameFind(v); toFrame({ rackFind: v }) }, tr("rk_find_in_list")]
    : fNow?.mode && fNow.col ? [fNow.find, fNow.setFind, tr("rk_find_value")]
      : [query, setQuery, cls ? tr("rk_find_in_list") : (def.item.findHint || tr("rk_find_x", def.item.noun))]
  const findField = <FootFind inputRef={findRef} value={findText} onChange={setFind} hint={findHint} />

  // ⌥F while looking at an editor (the last press or focus was in it) finds in
  // THAT pane (panefind.jsx); anywhere else it is the list's search, at the foot.
  const [pfind, setPfind] = useState(null)        // { col, n }
  useEffect(() => {
    let at = null
    const mark = (e) => { at = e.target?.closest?.('.rl-epane') || null }
    const key = (e) => {
      if (!altKey(e, 'KeyF')) return
      const pane = e.target?.closest?.('.rl-epane') || at
      if (!pane?.isConnected) return
      e.preventDefault()
      e.stopImmediatePropagation()
      // An editor that finds in a row of its own (note's title row) is told
      // to open it, rather than a bar laid over the pane.
      const own = pane.querySelector('[data-rack-find]')
      if (own) { own.dispatchEvent(new CustomEvent('rack-find')); return }
      const col = pane.dataset.col
      setPfind((f) => ({ col, n: (f?.n || 0) + 1 }))
    }
    window.addEventListener('mousedown', mark, true)
    window.addEventListener('focusin', mark, true)
    window.addEventListener('keydown', key, true)
    return () => {
      window.removeEventListener('mousedown', mark, true)
      window.removeEventListener('focusin', mark, true)
      window.removeEventListener('keydown', key, true)
    }
  }, [])

  // The ⌥ keys that move about the page (altkeys.jsx).
  useFrameKeys(BARE)
  const keySheet = useAltKeys({
    panes, split, showList, bare: BARE, say: setNote, calendar: !!def.calendar, picks: true,
    tabs: [barTabs.map((t) => t.id), L.active, L.setActive],
    frame: tab?.kind === 'frame' ? () => frameRef.current?.contentWindow : undefined,
    onMenu: tab?.kind === 'frame' ? () => toFrame({ rackMenu: 'toggle' }) : () => (onCal ? setCalMenu : setMenu)((m) => !m),
    onFilter: fNow ? (fNow.mode ? fNow.apply : fNow.start) : () => {},
    onFilterClear: fNow ? fNow.clear : () => {},
  })

  // The editors: docked left of the list, right of it, or FULL (panes.jsx).
  const lay = paneLayout(panes, showList, showEdit)
  const ps = paneStyles(lay, split)
  if (calCover) {
    const over = { position: 'absolute', top: 0, bottom: 0, zIndex: 6 }
    const grip = { ...split.handleProps, style: { ...split.handleProps.style, position: 'absolute', top: 0, bottom: 0, left: `${split.pct}%`, width: 5, zIndex: 7 } }
    ps.list = { flex: '1 1 100%', minWidth: 0 }
    if (docked === 'left') { ps.left = { ...over, left: 0, width: `${split.pct}%` }; ps.before = grip }
    else { ps.right = { ...over, right: 0, width: `${100 - split.pct}%` }; ps.after = grip }
  }
  const editorPane = (c, style) => {
    const etab = panes.current(c)
    return (
      <div key={c} className="rl-pane rl-epane" data-col={c} tabIndex={-1} onMouseDown={() => { if (c !== FULL) panes.setCol(c) }} style={showEdit ? style : { display: 'none' }}>
        <RackPaneStrip panes={panes} col={c} name={tabName} />
        {pfind?.col === String(c) && <PaneFind again={pfind.n} onClose={() => setPfind(null)} />}
        {etab && (
          <PaneTabs.Provider value={{ tabs: panes.inCol(c).map((t) => ({ ...t, label: tabName?.(t) || t.label })),
            active: etab.id, pick: (id) => panes.pick(c, id), leave: panes.leave }}>
            <SoloLock on={LOCKED}>{editorFor(etab)}</SoloLock>
          </PaneTabs.Provider>
        )}
      </div>
    )
  }

  return (
    <div className="rl" style={brandStyle()}>
      <section className={`rl-mod${BARE ? '' : ' rl-mod-rail'}${onCal ? ' rl-mod-over' : ''}`}>
        {!BARE && <RackBar box={barBox} spread={spread} menu={menuButton} open={railOpen}
          tabs={<RackTabs tabs={barTabs} active={L.active} fixed={FIXED.filter((t) => t.id !== 'settings')} onPick={L.setActive}
            onClose={(id) => (id === 'settings' ? leaveSettings() : closeTab(id))} />} />}
        {BARE ? <RackMenu m={menuState} bare>{menuRows}</RackMenu> : <RackRail open={railOpen} groups={menuGroups}>{menuRows}</RackRail>}

        <div className={`rl-body${calCover ? ' cover' : ''}`}>
          {doc && lay.left.map((c) => editorPane(c, ps.left))}
          {ps.before && <div {...ps.before}>{calFull}</div>}
          {showList && (<div className="rl-pane" style={ps.list}>

            {err && <p className="rl-msg">{err}</p>}
            {!err && !doc && tab?.kind !== 'calendar' && (cols.length ? <RackSkeleton cols={cols} /> : <p className="rl-msg">{tr("rk_loading")}</p>)}

            {doc && tab?.kind === 'items' && (
              <>
                <RackTable cols={cols} onDrag={drag('')} facet={filter.tableFacet} lit={filter.lit}
                  sort={order}
                  onSort={(k) => setSort((s2) => bumpSort(asSorts(s2).length ? s2 : def.item.order, k))}
                  head={filter.mode ? null : { all: allPicked, some: somePicked, onAll: toggleAll, doc, reload, commit,
                    say: setNote, picked: () => items.filter((r) => picked.has(idOf(r))) }}>
                  <FacetRows f={filter} labels={{ empty: tr("rk_column_empty") }} />
                  <FilteredRows f={filter}>
                  {rows.map((r, i) => {
                    const rid = idOf(r)
                    const on = picked.has(rid)
                    const edited = panes.tabs.some((t) => (t.kind === 'item' && t.who === rid) || t.ids?.includes(rid))
                    const now = nowAt ? `${nowAt.on.has(rid) ? ' rl-now' : ''}${nowAt.line === i ? ' rl-nowline' : ''}` : ''
                    return (
                      <RackRow key={rid || i} cols={cols} tone={tone} mark={query.trim()}
                        className={`rl-hit${on ? ' on' : ''}${edited ? ' rl-edited' : ''}${now}`}
                        // `item.tagged`: a row opens what wears its tags (a project's
                        // own tab); the checkbox still picks it.
                        onClick={(e) => (def.item.tagged && !e.target.closest('.rl-chk') && !e.shiftKey
                          ? openTab({ id: `item-tagged:${rid}`, kind: 'tagged', item: rid, label: `+${labelOf(def, r)}` })
                          : hit(i, e.shiftKey))}
                        onContextMenu={(e) => {
                          e.preventDefault()
                          // Right-clicking INSIDE a selection means the selection:
                          // the row is one of the many you picked.
                          if (picked.size > 1 && picked.has(rid)) openMany()
                          else openItem(rid)
                        }}
                        cell={{
                          chk: <input type="checkbox" checked={on} tabIndex={-1} readOnly
                            aria-label={tr("rk_select_x", labelOf(def, r))} />,
                          num: i + 1,
                          fav: <RackStar on={starred(r)} onToggle={() => toggleFav(r)} />,
                          ...itemCells(def, doc, r, ctx),
                        }} />
                    )
                  })}
                  {rows.length === 0 && (
                    <p className="rl-msg">{items.length ? tr("rk_no_matching_x", def.item.noun) : tr("rk_no_x_yet", def.item.noun, def.item.noun)}</p>
                  )}
                  </FilteredRows>
                </RackTable>
                {def.listing?.render && def.listing.render({
                  list: chosen.length ? chosen : scope, picked: chosen.length > 0, doc, tab,
                  say: setNote, open: outOpen, setOpen: setOutOpen,
                })}
                {def.listing && !def.listing.render && (
                  <RackListing list={chosen.length ? chosen : scope} picked={chosen.length > 0}
                    tokens={tokens} presets={def.listing.presets} unit={def.unit}
                    say={setNote} open={outOpen} setOpen={setOutOpen} />
                )}
              </>
            )}

            {doc && cls && (
              <RackTable cols={merge.mode || clsPick ? mergeCols : clsCols} onDrag={drag('c:')} sort={clsSort}
                onSort={(k) => setClsSort((s2) => (s2.k === k ? { k, dir: -s2.dir } : { k, dir: 1 }))}
                facet={merge.mode ? null : clsFilter.tableFacet} lit={merge.mode ? null : clsFilter.lit}
                head={merge.mode ? merge.head(clsShown.map((r) => r.name))
                  : clsPick && !clsFilter.mode ? { all: clsSel.all, some: clsSel.some, onAll: clsSel.toggleAll } : null}>
                <FacetRows f={clsFilter} labels={{ empty: tr("rk_column_empty") }} />
                <FilteredRows f={clsFilter}>
                {clsRowsNow.map((r, i) => {
                  const on = merge.mode ? merge.has(r.name) : clsPick && clsSel.picked.has(r.id)
                  return (
                    <RackRow key={r.id || r.key || r.name} cols={merge.mode || clsPick ? mergeCols : clsCols} tone={tone} mark={query.trim()}
                      className={`rl-hit${on ? ' on' : ''}`}
                      // A class nothing wears (`count: false`: an inbox) has no list of
                      // items to open; its row is opened by the right click alone.
                      onClick={(e) => (merge.mode ? merge.toggle(r.name)
                        : clsPick ? clsSel.hit(i, e.shiftKey)
                        : cls.count === false ? undefined
                          // A project: everything it gathers, in every service.
                          : outline && projOf(r.name) ? openTab({ id: `tagged:+${tagKey(projOf(r.name).name)}`, kind: 'tagged',
                            names: projOf(r.name).tags, match: projOf(r.name).match, label: `+${projOf(r.name).name}` })
                          // A shared tag: everything wearing it, in every service.
                          : sharedOf(cls) ? openTab({ id: `tagged:${r.key || r.name}`, kind: 'tagged', names: [r.name], label: `#${r.name}` })
                          : openTab({ id: `${cls.k}:${r.key || r.name}`, kind: 'items', of: cls.k,
                            key: r.key || r.name, name: r.name, label: rowLabel(cls, r) || r.name }))}
                      onContextMenu={(e) => {
                        e.preventDefault()
                        // A class of links names people who live in another
                        // service: there is nothing here to rename them in.
                        if (clsPick && clsSel.picked.size > 1 && clsSel.picked.has(r.id)) openManyOf(cls)
                        else if (!isRef(clsField)) openClass(cls, r)
                      }}
                      cell={{
                        ...(merge.mode || clsPick ? { chk: <input type="checkbox" checked={on} tabIndex={-1} readOnly
                          aria-label={tr("rk_select_x", r.name)} /> } : {}),
                        ...classCells(r, i),
                        ...(clsNested ? { name: (
                          <span className="rl-tree" style={{ paddingLeft: r.depth * 14 }}>
                            {r.kids > 0 ? (
                              <button type="button" className="rl-fold" title={tr('rk_fold')} aria-expanded={r.open}
                                onClick={(e) => { e.stopPropagation(); tagFold(r.key) }}>
                                <KitIcon name={r.open ? 'caret-down' : 'caret-right'} size={IC_ROW} weight="fill" />
                              </button>
                            ) : <span className="rl-fold" />}
                            {projCell(r.name)}
                          </span>
                        ) } : {}),
                      }} />
                  )
                })}
                {clsShown.length === 0 && <p className="rl-msg">{tr(classes.length ? "rk_none" : "rk_none_yet")}</p>}
                </FilteredRows>
              </RackTable>
            )}

            {/* Before the records have come the calendar is there already, its days alone, their numbers pulsing (`loading`). */}
            {!err && tab?.kind === 'calendar' && (
              <RackCalendar def={def} doc={doc} loading={!doc} ctx={ctx} picked={picked} at={calAt} onMode={setCalMode} zone={def.zone ? zone : ''} onZone={setZone} zones={zones} onZones={setZones}
                // The records an editor is showing now: their bars outlined.
                editing={new Set(panes.showing ? panes.cols.map((c) => panes.current(c)).filter((t) => t?.kind === 'item' && t.who).map((t) => t.who) : [])}
                // The search box narrows the calendar as it does the table.
                items={query.trim() ? items.filter((r) => search(r, query.trim().toLowerCase())) : items}
                query={query.trim()}
                // A press on a bar: with an editor tab of its own open, that tab comes forward; with none, the bar is picked.
                onPick={(id) => {
                  const t = panes.tabs.find((x) => x.id === `item:${id}`)
                  if (t) { openEdit(t); toEditor(t.id) }
                  else setPicked((s) => { const n = new Set(s); if (n.has(id)) n.delete(id); else n.add(id); return n })
                }}
                onOpen={(id) => openAt(id)}
                onNew={(seed) => openItem(null, null, seed)}
                onResize={(rec, patch) => commit({
                  [def.item.key]: items.map((x) => (x === rec ? { ...x, ...patch, updatedAt: new Date().toISOString() } : x)),
                }, tr("rk_date_changed", labelOf(def, rec)))}
                // One occurrence of a repeating record (calendar.repeat), and which
                // of them a change is for — as Google Calendar asks it.
                onOccurrence={(how, rec, occ) => {
                  const cal = def.calendar, R = cal.repeat, S = cal.series, O = cal.seriesDate
                  const rp = rec[R] || {}
                  const key = def.item.key, now = new Date().toISOString(), all = doc[key] || []
                  const first = String(rec[cal.start]).slice(0, 10)
                  const days = Math.round((Date.parse(occ) - Date.parse(first)) / 864e5)
                  const made = (o) => { let r = { ...cloneOf(def, rec, days), ...o, id: newId(), createdAt: now, updatedAt: now }; if (def.item.fill) r = def.item.fill(r, doc); return r }
                  if (how === 'all') { openAt(idOf(rec), rec, undefined, occ); return }
                  if (how === 'delete') {
                    commit({ [key]: all.map((x) => (x === rec ? { ...x, [R]: { ...rp, ex: [...new Set([...(rp.ex || []), occ])].sort() }, updatedAt: now } : x)) },
                      tr("rk_occurrence_deleted", labelOf(def, rec), occ))
                    return
                  }
                  if (how === 'one') {
                    // This day alone: a record of its own, tied to the series by the day it was.
                    const r = made({ [R]: null, [S]: { id: rec.id }, [O]: occ })
                    commit({ [key]: [r, ...all] }, tr("rk_occurrence_split", labelOf(def, rec), occ))
                      .then((ok) => { if (ok) openAt(idOf(r), r) })
                    return
                  }
                  // This day and after: the series ends the day before, and a new one
                  // starts here — with what was left of a COUNT, and the days left out
                  // and changed from here on.
                  const p = parseRule(rp.rule)
                  const before = new Date(Date.parse(occ) - 864e5).toISOString().slice(0, 10)
                  let oldRule = withUntil(rp.rule, before), newRule = rp.rule
                  if (p.count) {
                    const done = occurrences(first, rp.rule, first, before).length
                    oldRule = withCount(rp.rule, done)
                    newRule = withCount(rp.rule, Math.max(1, p.count - done))
                  }
                  // The rest of the series stays in the flow the first part is in.
                  const ck = chainKey(def), { flow } = flowFor(def, all, rec)
                  const r = made({ [R]: { rule: newRule, ex: (rp.ex || []).filter((d) => d >= occ) }, ...(ck ? withFlow(def, rec, flow) : {}) })
                  const next = all.map((x) => {
                    if (x === rec) return { ...x, [R]: { rule: oldRule, ex: (rp.ex || []).filter((d) => d < occ) }, ...(ck ? withFlow(def, x, flow) : {}), updatedAt: now }
                    const s2 = x[S]?.id ?? x[S]
                    return s2 === rec.id && String(x[O] || '') >= occ ? { ...x, [S]: { id: r.id }, updatedAt: now } : x
                  })
                  commit({ [key]: [r, ...next] }, tr("rk_series_split", labelOf(def, rec), occ))
                    .then((ok) => { if (ok) openAt(idOf(r), r) })
                }}
                // Dropped on another day: a copy there, made as 등록 would.
                onCopy={(rec, days) => {
                  const now = new Date().toISOString()
                  let r = { ...cloneOf(def, rec, days), id: newId(), createdAt: now, updatedAt: now }
                  if (def.item.fill) r = def.item.fill(r, doc)
                  // The copy goes in its source's flow — the source too, if it was in none.
                  const all = doc[def.item.key] || [], ck = chainKey(def), { flow, mark } = flowFor(def, all, rec)
                  if (ck) Object.assign(r, withFlow(def, r, flow))
                  const patch = { [def.item.key]: [r, ...(mark ? all.map((x) => (x === rec ? { ...x, ...withFlow(def, x, flow), updatedAt: now } : x)) : all)] }
                  Object.assign(patch, def.item.onSave?.(r, null, { ...doc, ...patch }) || {})
                  return commit(patch, tr("rk_copied_x", labelOf(def, r)))
                }} />
            )}

            {tab?.kind === 'frame' && <RackFrame key={tab.src} src={tab.src} label={tab.label} hold={frameRef} />}
            {doc && tab?.kind === 'trash' && <RackTrash def={def} reload={reload} say={setNote} cols={L.colsOf('x:', TRASH_COLS)} onDrag={drag('x:')} />}
            {doc && tab?.kind === 'tagged' && (
              <RackTaggedTab rows={tgShown} cols={L.colsOf('t:', TAGGED_COLS)} onDrag={drag('t:')} onOpen={(r) => openRecord({ ...r, stay: true })}
                // A group's authors: that service's own list of it, as a tab here.
                onList={({ svc, proj, tab: at, label }) => serviceColor(svc).then((color) => openTab({ id: `frame:${svc}:${at}`,
                  kind: 'frame', label, color, src: `/pp/${svc}/${proj}/?bare=1#open=${encodeURIComponent(`tab:${at}`)}` }))}
                sort={tgSort} onSort={(k) => setTgSort((s2) => bumpSort(s2, k))} filter={tgFilter} mark={query.trim()} />
            )}

            {doc && tab?.kind === 'settings' && (
              <div className="rl-settings">
                {hasRoots(def) && (
                  <RackSettings def={def} doc={doc} folders={folders} onSave={commit} say={setNote}
                    onReload={reloadFolders} onOpenFolder={openFolder} />
                )}
                {slots.settings?.(api)}
                <ServiceInfo def={def} doc={doc} />
              </div>
            )}

            {doc && slotTab && slotTab.render(api)}
            {doc && tab?.kind === 'view' && slots.views?.[tab.view]?.(tab, api)}
          </div>)}

          {ps.after && <div {...ps.after}>{calFull}</div>}
          {doc && lay.right.map((c) => editorPane(c, ps.right))}
        </div>

        <footer className="rl-foot">
          {!BARE && findField}
          {/* Nothing to say: which service and project this is (the card's name
              in the portal, else its own), and the share set it is in; how the
              rows are picked is in the tooltip. */}
          {note ? <span className="rl-foot-note">{note}</span> : (
            <span className="rl-foot-note rl-foot-who" title={tr("rk_status_hint")}>
              <span className="rl-foot-name">{PORTAL_SERVICE.label || def.title}</span>
              {PORTAL_PROJECT && <> · {PORTAL_PROJECT}</>}
              {PORTAL_SERVICE.shareName && <> · {tr("rk_foot_set", PORTAL_SERVICE.shareName)}</>}
            </span>
          )}
          <span className="rl-sp" />
          {!BARE && !slots.keepTools && slots.barTools?.(api)}
          {/* What this project does and does not reach of the other services. */}
          {!PROJECT_LINKED && <span className="rl-hint" title={tr("rk_not_linked_hint", PORTAL_SERVICE.links?.[PORTAL_SERVICE.name])}>{tr("rk_not_linked")}</span>}
          {tagSources.some((s) => s.denied) && <span className="rl-hint rl-warn" title={tr("rk_tags_denied_hint")}>{tr("rk_tags_denied", tagSources.filter((s) => s.denied).map((s) => s.label).join(', '))}</span>}
          <span className="rl-mono">
            {nPicked > 0 && <>{tr("rk_n_picked", nPicked)} · </>}
            {cls ? (classes.length ? tr("rk_n_rows", classes.length) : '') : (tab?.kind === 'items' && rows.length ? tr("rk_n_rows", rows.length) : '')}
          </span>
        </footer>
      </section>
      {keySheet}
    </div>
  )
}
