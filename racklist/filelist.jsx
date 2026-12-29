import './strings.js'
import { useMemo, useRef, useState } from 'react'
import { tr } from 'lilak-ui/i18n.jsx'
import Icon from 'lilak-ui/icons.jsx'
import Select from 'lilak-ui/components/Select.jsx'
import { IC_ROW } from './iconsize.js'
import { IconButton, Ico } from './iconbutton.jsx'
import { FootFind } from './bar.jsx'
import { BrowseList } from './browse.jsx'
import { folderLevel } from './files.jsx'
import { openWindow } from './portal.js'

/**
 * A folder of files as a tab of its own: the tree of folders at the left, the level being looked at
 * beside it (browse.jsx BrowseList), and the file pressed shown under it — beside it where there is
 * room. A PDF opens in a window of its own; here only its bar stands, under the list. NEON's file window (neon_ui/src/files.tsx) in RACK's clothes.
 *
 * It does not know where the files come from; the caller has them all, by their path:
 *   files      [{ path: 'a/b.pdf', name, size, mtime (seconds), id? }] — id where a path may change hands
 *   view(f)    the address that shows the file, '' when a browser cannot
 *   get(f)     the address that downloads it
 *   top        what the folder itself is called; `where` its tooltip (the path on the disk)
 *   kinds      { order: [key], of: (f) => key, name: (key) => words } — a dropdown and a column
 *   tools(f, shut)   more on the bar of the file shown
 *   acts(folder)     more on the bar over the list
 *   more       there are files that did not come
 */
const IMAGE = /\.(png|jpe?g|gif|svg|webp)$/i
const APART = /\.(pdf|hwpx?)$/i          // an hwp is shown as a PDF
const idOf = (f) => f.id ?? f.path
const dirOf = (p) => p.slice(0, Math.max(0, p.lastIndexOf('/')))
const plain = (s) => String(s).normalize('NFC').toLowerCase()

/** Every folder the files stand in, each after the one it is in. */
export function foldersOf(files) {
  const all = new Set()
  for (const f of files) for (let d = dirOf(f.path); d && !all.has(d); d = dirOf(d)) all.add(d)
  const key = (p) => p.split('/')
  return [...all].map(key).sort((a, b) => {
    const i = a.findIndex((w, n) => w !== b[n])
    return i < 0 ? a.length - b.length : b[i] === undefined ? 1 : a[i].localeCompare(b[i], undefined, { numeric: true })
  }).map((k) => k.join('/'))
}

export function RackFileBrowser({ files, view, get, top, where, kinds, tools, acts, more }) {
  const [seen, setSeen] = useState({ list: [''], i: 0 })      // the folders gone through, for back and forward
  const [open, setOpen] = useState(() => new Set())           // the tree's unfolded folders
  const [at, setAt] = useState(null)                          // the file shown, by its id
  const [q, setQ] = useState('')
  const [kind, setKind] = useState('')
  const find = useRef(null)
  const folders = useMemo(() => foldersOf(files), [files])
  // a folder whose last file has gone is no place to stand
  const here = folders.includes(seen.list[seen.i]) ? seen.list[seen.i] : ''
  const unfold = (p) => { const up = []; for (let d = p; d; d = dirOf(d)) up.push(d); setOpen((o) => new Set([...o, ...up])) }
  const step = (d) => { const i = seen.i + d; setSeen({ ...seen, i }); unfold(seen.list[i]) }
  const go = (p) => {
    setQ(''); setKind('')                                     // a folder pressed is looked into, not searched
    if (p !== here) setSeen({ list: [...seen.list.slice(0, seen.i + 1), p], i: seen.i + 1 })
    unfold(p)
  }
  const fold = (p) => setOpen((o) => { const n = new Set(o); if (!n.delete(p)) n.add(p); return n })

  const words = plain(q).split(/\s+/).filter(Boolean)
  const flat = words.length > 0 || !!kind                     // found ones stand in one list, by their whole path
  const hits = files.filter((f) => (!kind || kinds.of(f) === kind) && words.every((w) => plain(f.path).includes(w)))
  const level = flat ? { path: '', up: null, dirs: [], files: hits.map((f) => ({ ...f, name: f.path })) } : folderLevel(files, here)
  const count = useMemo(() => files.reduce((m, f) => (kinds ? m.set(kinds.of(f), (m.get(kinds.of(f)) || 0) + 1) : m), new Map()), [files, kinds])
  const shown = files.find((f) => idOf(f) === at)
  const shut = () => setAt(null)

  return (
    <div className="rl-pdf rl-browse rl-fl-box">
      <div className="rl-acts rl-fl-bar">
        <IconButton icon="arrow-left" title={tr('rk_fl_back')} disabled={!seen.i} onClick={() => step(-1)} />
        <IconButton icon="arrow-right" title={tr('rk_fl_forward')} disabled={seen.i === seen.list.length - 1} onClick={() => step(1)} />
        <IconButton icon="arrow-up" title={tr('rk_browse_up')} disabled={flat || !here} onClick={() => go(dirOf(here))} />
        <span className="rl-fl-where">
          <button type="button" title={where} onClick={() => go('')}><Icon name="home" size={IC_ROW} /><span>{top || tr('rk_fl_top')}</span></button>
          {flat ? <span className="rl-dim">{tr('rk_fl_found', hits.length)}</span> : here.split('/').filter(Boolean).map((w, i, l) => (
            <button key={i} type="button" onClick={() => go(l.slice(0, i + 1).join('/'))}><Ico name="caret-right" /><span>{w}</span></button>))}
        </span>
        <span className="rl-acts-end">
          {count.size > 1 && (
            <Select className="rl-in" steady value={kind} title={tr('rk_fl_kind')} aria-label={tr('rk_fl_kind')} onChange={(e) => setKind(e.target.value)}>
              <option value="">{tr('rk_fl_kinds', files.length)}</option>
              {kinds.order.filter((k) => count.has(k)).map((k) => <option key={k} value={k}>{`${kinds.name(k)} ${count.get(k)}`}</option>)}
            </Select>)}
          <FootFind inputRef={find} value={q} onChange={setQ} hint={tr('rk_fl_find')} />
          {acts?.(here)}
        </span>
      </div>
      <div className="rl-fl-split">
        <div className="rl-browse-body">
          {folders.length > 0 && (
            <nav className="rl-browse-side rl-fl-tree" aria-label={tr('rk_fl_folders')}>
              {['', ...folders].map((p) => {
                const up = []
                for (let d = dirOf(p); d; d = dirOf(d)) up.push(d)
                if (!up.every((d) => open.has(d))) return null
                const has = p && folders.some((d) => dirOf(d) === p)
                return (
                  <div key={p} className={`rl-browse-mark${!flat && here === p ? ' on' : ''}`} style={{ paddingLeft: p ? 6 + up.length * 13 : 6 }}>
                    {p && (has
                      ? <button type="button" className="rl-fl-fold" aria-expanded={open.has(p)} title={tr(open.has(p) ? 'rk_fl_shut' : 'rk_fl_open')} onClick={() => fold(p)}><Ico name={open.has(p) ? 'caret-down' : 'caret-right'} /></button>
                      : <i className="rl-fl-fold" />)}
                    <button type="button" className="rl-fl-dir" title={p || where} onClick={() => go(p)}>
                      <Icon name={p ? 'folder' : 'home'} size={IC_ROW} /><span>{p ? p.split('/').pop() : top || tr('rk_fl_top')}</span></button>
                  </div>)
              })}
            </nav>)}
          <BrowseList at={{ ...level, more }} go={go} on={at} kind={kinds && ((f) => kinds.name(kinds.of(f)))}
            onFile={(f, stepped) => { setAt(idOf(f)); if (!stepped && APART.test(f.path) && view(f)) openWindow(view(f)) }} fileTitle={tr('rk_click_view')} none={flat ? tr('rk_fl_none') : undefined} />
        </div>
        {shown && <FileView f={shown} src={view(shown)} href={get(shown)} shut={shut}>{tools?.(shown, shut)}</FileView>}
      </div>
    </div>
  )
}

/** The file pressed: what may be done with it, and what is in it. */
function FileView({ f, src, href, shut, children }) {
  const apart = src && APART.test(f.path)
  return (
    <section className={`rl-fl-view${apart ? ' rl-fl-apart' : ''}`} aria-label={f.name}>
      <div className="rl-acts rl-fl-bar">
        <span className="rl-fl-name" title={f.path}>{f.path.split('/').pop()}</span>
        <span className="rl-acts-end">
          {children}
          {src && <IconButton icon="arrow-square-out" title={tr('rk_new_window')} onClick={() => openWindow(src)} />}
          <IconButton icon="download" title={tr('rk_download')} href={href} download />
          <IconButton icon="x" title={tr('rk_close')} onClick={shut} />
        </span>
      </div>
      {apart ? null : !src ? <p className="rl-msg">{tr('rk_cannot_show_download_only')}</p>
        : IMAGE.test(f.path) ? <div className="rl-fl-img"><img src={src} alt={f.name} /></div>
          : <iframe key={idOf(f)} className="rl-pdfview" src={src} title={f.name} />}
    </section>
  )
}
