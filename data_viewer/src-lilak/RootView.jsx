/**
 * One .root, in a tab: its keys on the left (folders and trees open in place, a tree to its
 * branches), the object picked drawn on the right by JSROOT — zoom, values and the stats box
 * as ROOT's own. A tree draws an expression (`fX`, `fX:fY`, `Hit.fX`, with an optional cut);
 * an object JSROOT cannot draw is shown as its members (inspect).
 */
import './strings.js'
import { useEffect, useRef, useState } from 'react'
import { tr } from 'lilak-ui/i18n.jsx'
import { openRoot } from './rootfile.js'
import DrawingView from './DrawingView.jsx'
import './root.css'

const DRAWABLE = /^(TCanvas|TH[123]|TGraph|TMultiGraph|TProfile|TF[123]|THStack|TEfficiency|TPad|TEllipse|TLine|TBox|TPaveText|TLatex|TGeo)/
const isDir = (cls) => /^TDirectory/.test(cls)
const isTree = (cls) => /^(TTree|TNtuple|TChain)/.test(cls)
/** LILAK's drawings: shown as LKDataViewer does (tabs of pads), DrawingView. */
const isDrawings = (cls) => /^LKDrawing/.test(cls)

const keysOf = (dir, at) => (dir.fKeys || []).map((k) => ({
  path: `${at}${k.fName};${k.fCycle}`, name: k.fName, cycle: k.fCycle, cls: k.fClassName, title: k.fTitle,
}))
const branchesOf = (b) => (b?.fBranches?.arr || []).map((x) => ({ name: x.fName, cls: x.fClassName || '', kids: x }))

/** A tree's branches, nested; pressing one draws it. */
function Branches({ of, draw, depth = 1 }) {
  return branchesOf(of).map((b) => {
    const kids = branchesOf(b.kids)
    return (
      <div key={b.name}>
        <button type="button" className="rv-key" style={{ paddingLeft: 6 + depth * 14 }} title={b.cls} onClick={() => draw(b.name)}>
          <span className="rv-name">{b.name}</span><span className="rv-cls">{b.cls}</span>
        </button>
        {kids.length > 0 && <Branches of={b.kids} draw={draw} depth={depth + 1} />}
      </div>
    )
  })
}

export default function RootView({ path }) {
  const [keys, setKeys] = useState(null)
  const [error, setError] = useState('')
  const [open, setOpen] = useState({})        // path → keys (a folder) | tree object (a tree)
  const [pick, setPick] = useState(null)      // { key, expr? }
  const [tree, setTree] = useState(null)      // the tree whose expression is being drawn
  const [expr, setExpr] = useState('')
  const [cut, setCut] = useState('')
  const [busy, setBusy] = useState(false)
  const [dv, setDv] = useState(null)          // a LKDrawingGroup / LKDrawing picked
  const file = useRef(null)
  const lib = useRef(null)
  const box = useRef(null)

  useEffect(() => {
    let alive = true
    setKeys(null); setError(''); setOpen({}); setPick(null); setTree(null)
    ;(async () => {
      try {
        lib.current = await import('jsroot')
        const f = await openRoot(path)
        if (!alive) return
        file.current = f
        const ks = keysOf(f, '')
        setKeys(ks)
        const first = ks.find((k) => isDrawings(k.cls)) || ks.find((k) => k.cls === 'TCanvas') || ks.find((k) => DRAWABLE.test(k.cls))
        if (first) setPick({ key: first })
      } catch (e) { if (alive) setError(String(e?.message || e)) }
    })()
    return () => { alive = false; if (box.current && lib.current) lib.current.cleanup(box.current) }
  }, [path])

  useEffect(() => {
    if (!pick || !file.current || !box.current) return
    let alive = true
    setBusy(true); setError('')
    ;(async () => {
      try {
        const { key, expr: ex } = pick
        const obj = tree && ex != null && tree.key.path === key.path ? tree.obj : await file.current.readObject(key.path)
        if (isDrawings(key.cls)) {
          if (box.current) lib.current.cleanup(box.current)
          if (alive) { setDv(obj); setBusy(false) }
          return
        }
        if (alive) setDv(null)
        // JSROOT hides a canvas it measures too small: draw once the box is laid out.
        await new Promise((r) => setTimeout(r, 30))
        if (!alive || !box.current) return
        lib.current.cleanup(box.current)
        const opt = ex != null ? ex : DRAWABLE.test(key.cls) ? '' : isTree(key.cls) ? null : 'inspect'
        if (opt !== null) {
          await lib.current.draw(box.current, obj, opt)
          lib.current.resize(box.current)
        }
      } catch (e) { if (alive) setError(String(e?.message || e)) }
      if (alive) setBusy(false)
    })()
    return () => { alive = false }
  }, [pick])   // eslint-disable-line react-hooks/exhaustive-deps

  // The box follows its pane (a column dragged, a window resized): JSROOT redraws to fit.
  useEffect(() => {
    const ro = new ResizeObserver(() => { if (box.current?.firstChild && lib.current) lib.current.resize(box.current) })
    ro.observe(box.current)
    return () => ro.disconnect()
  }, [])

  /** A folder or a tree: open it in place (read once), shut it again. */
  const toggle = async (k) => {
    if (open[k.path]) { setOpen((o) => { const n = { ...o }; delete n[k.path]; return n }); return }
    try {
      if (isDir(k.cls)) {
        const d = await file.current.readDirectory(k.path)
        setOpen((o) => ({ ...o, [k.path]: keysOf(d, `${k.path.replace(/;\d+$/, '')}/`) }))
      } else {
        const t = await file.current.readObject(k.path)
        setOpen((o) => ({ ...o, [k.path]: t }))
        setTree({ key: k, obj: t })
      }
    } catch (e) { setError(String(e?.message || e)) }
  }
  const drawTree = (k, obj, ex) => {
    setTree({ key: k, obj })
    setExpr(ex)
    setPick({ key: k, expr: cut.trim() ? `${ex}::${cut.trim()}` : ex })   // JSROOT: the cut after '::'
  }

  const list = (ks, depth = 0) => ks.map((k) => {
    const sub = open[k.path]
    const folds = isDir(k.cls) || isTree(k.cls)
    const on = pick?.key.path === k.path
    return (
      <div key={k.path}>
        <button type="button" className={`rv-key${on ? ' on' : ''}`} style={{ paddingLeft: 6 + depth * 14 }} title={k.title || k.cls}
          onClick={() => (folds ? toggle(k) : setPick({ key: k }))}>
          <span className="rv-fold">{folds ? (sub ? '▾' : '▸') : ''}</span>
          <span className="rv-name">{k.name}{k.cycle > 1 ? `;${k.cycle}` : ''}</span><span className="rv-cls">{k.cls}</span>
        </button>
        {sub && isDir(k.cls) && list(sub, depth + 1)}
        {sub && isTree(k.cls) && <Branches of={sub} depth={depth + 1} draw={(b) => drawTree(k, sub, b)} />}
      </div>
    )
  })

  return (
    <div className="rv">
      <div className="rv-keys">
        <div className="rv-path" title={path}>{path}</div>
        {!keys && !error && <p className="rl-msg">{tr('rv_opening')}</p>}
        {keys && !keys.length && <p className="rl-msg">{tr('rv_empty')}</p>}
        {keys && list(keys)}
      </div>
      <div className="rv-main">
        {tree && (
          <form className="rv-draw" onSubmit={(e) => { e.preventDefault(); if (expr.trim()) drawTree(tree.key, tree.obj, expr.trim()) }}>
            <span className="rv-tree">{tree.key.name}</span>
            <input className="rl-in rv-expr" value={expr} placeholder={tr('rv_expr_ph')} onChange={(e) => setExpr(e.target.value)} />
            <input className="rl-in rv-cut" value={cut} placeholder={tr('rv_cut_ph')} onChange={(e) => setCut(e.target.value)} />
            <button type="submit" className="rl-btn" disabled={!expr.trim()}>{tr('rv_draw')}</button>
          </form>
        )}
        {(error || busy) && <p className={`rl-msg${error ? ' rv-err' : ''}`}>{error ? tr('rv_failed', error) : tr('rv_reading')}</p>}
        {dv && <DrawingView obj={dv} lib={lib.current} />}
        <div ref={box} className="rv-box" hidden={!!dv} />
      </div>
    </div>
  )
}
