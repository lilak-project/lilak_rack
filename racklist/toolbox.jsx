import './strings.js'
import { useContext, useEffect, useRef, useState } from 'react'
import { load, save } from './portal.js'
import { press } from './press.js'
import { tr } from 'lilak-ui/i18n.jsx'
import { PaneTabs } from './panes.jsx'

/** 도구함 — a record's tools, hanging off the side of ITS editor tab. note's
 *  first (노트 「관리 도구함」), now any rack service's: lilak_flow's parameter file too.
 *
 *  A tool is { id, label (an i18n key), badge?(ctx), Body } and gets `ctx` as
 *  its props; which tools there are and what ctx holds is the service's.
 *
 *  Not a pane and not a column. Both were tried:
 *
 *  - a column inside the pane cut the pane in half — the text squeezed, the
 *    tab strip hid tabs, and making room moved everything else on screen;
 *  - a pane of its own stood in the tab strip as though it were another
 *    record, and needed the editor's ctx carried across two panes.
 *
 *  So: a panel of its own, drawn OVER whatever is beside the editor. Nothing
 *  else is resized — it covers, it does not push. It belongs to this one
 *  editor, so moving to another tab takes it away with the editor, and that
 *  tab opens and shuts its own.
 *
 *  `position: fixed`, because the pane clips (`.rl-epane { overflow: hidden }`)
 *  and this hangs outside it. Top and bottom are the PANE's, so it stands
 *  exactly as tall as the tab it belongs to.
 *
 *  Where there is no room beside the pane — the tab is full width, or this
 *  note is a guest in another service's frame — it stands inside the pane's
 *  edge and the editor is pushed over by its width: covering the text is no
 *  use to anybody. Inside a frame it also ASKS the host for that much room
 *  (`frame-room`, racklist/frame.jsx); a host that answers draws the frame
 *  wider over its own list, and the push then costs the text nothing. A host
 *  that does not answer costs us nothing either.
 */
/** The tabs tab (#40): the open tabs of the pane this editor stands in, one a line —
 *  pressed, that tab; × closes it. The same in a service's own list and framed in another
 *  service's pane (?solo=), where the frame holds one record and so lists that one. */
function OpenTabs({ here }) {
  const pt = useContext(PaneTabs)
  const tabs = pt?.tabs || [{ id: 'here', label: here || tr('rk_box_tabs_this') }]
  const active = pt ? pt.active : 'here'
  return (
    <div className="rl-box-tablist">
      <div className="rl-tabs">
        {tabs.map((t) => (
          <span key={t.id} className={`rl-tab rl-opened${t.id === active ? ' on' : ''}`}
            style={t.color ? { '--tone': t.color } : undefined}>
            <button type="button" className="rl-tabname" title={t.label}
              {...press(() => { if (t.id !== active) pt?.pick(t.id) })}>{t.label}</button>
            {pt?.leave && (
              <button type="button" className="rl-x" title={tr('rk_close')} aria-label={tr('rk_close_named', t.label)}
                {...press(() => pt.leave(t.id))}>×</button>
            )}
          </span>
        ))}
      </div>
    </div>
  )
}

const WIDE = 'nt-toolbox-w'   // the stored width's key, kept so note's choice stays
const WIDTHS = [320, 620]

/** A toolbox: a box with a handle. Drawn, not an emoji — it sits in a bar with
 *  text and has to match its weight. */
const Box = () => (
  <svg viewBox="0 0 16 16" width="13" height="13" aria-hidden="true">
    <path d="M6 3.5h4v2M2.5 5.5h11v7h-11zM2.5 8.5h11" fill="none"
      stroke="currentColor" strokeWidth="1.3" strokeLinejoin="round" />
  </svg>
)

/** Wider / narrower: two walls and the arrows between them, pointing out when
 *  there is room to take and in when there is room to give. An arrow alone
 *  said "go there", which is not what this does. */
const Span = ({ out }) => (
  <svg viewBox="0 0 16 16" width="14" height="12" aria-hidden="true">
    <path d="M1.5 2.5v11M14.5 2.5v11" fill="none" stroke="currentColor" strokeWidth="1.3" />
    {out ? (
      <path d="M4.5 8h-2.5M11.5 8h2.5M5.5 5.5 3 8l2.5 2.5M10.5 5.5 13 8l-2.5 2.5"
        fill="none" stroke="currentColor" strokeWidth="1.3" strokeLinejoin="round" />
    ) : (
      <path d="M3.5 8h3M12.5 8h-3M5 5.5 7.5 8 5 10.5M11 5.5 8.5 8 11 10.5"
        fill="none" stroke="currentColor" strokeWidth="1.3" strokeLinejoin="round" />
    )}
  </svg>
)

export function RackToolbox({ anchor, kit, at, onPick, onShut, onPush, ctx, title }) {
  const [spot, setSpot] = useState(null)
  // The tabs tab is the toolbox's own, beside the service's tools: picking it does not
  // change which tool the service has open, so going back finds that one as it was.
  const [onTabs, setOnTabs] = useState(false)
  // ONE width for the toolbox, whatever tool is open: a panel that resized
  // itself as you looked through its tabs was a panel that would not sit
  // still. The button in the bar is the only thing that changes it.
  const [wide, setWide] = useState(() => (Number(load(WIDE, WIDTHS[0])) === WIDTHS[1] ? WIDTHS[1] : WIDTHS[0]))
  useEffect(() => { save(WIDE, wide) }, [wide])
  const pushed = useRef(0)
  // Which end of this window the host opened for us (`frame.jsx`). Right is
  // what a window with no host has, and what a host gives when it can.
  const [side, setSide] = useState('right')
  useEffect(() => {
    const heard = (e) => {
      if (e.origin !== window.location.origin || e.source !== window.parent) return
      if (e.data?.rack === 'frame-side') setSide(e.data.side === 'left' ? 'left' : 'right')
    }
    window.addEventListener('message', heard)
    return () => window.removeEventListener('message', heard)
  }, [])
  // Asking the host for room. Only from inside a frame, and only our origin.
  const beg = (px) => {
    if (window.parent === window) return
    try { window.parent.postMessage({ rack: 'frame-room', px }, window.location.origin) } catch { /* no host */ }
  }

  useEffect(() => {
    const place = () => {
      // The EDITOR's own box, top and bottom — not the pane's.
      //
      // The tab strip above it belongs to the app that owns the tabs, and
      // this note is shown two ways: in its own list (the strip is note's own
      // and could be drawn over) and inside another service's frame
      // (`?solo=`, where the strip is the host's, in another document, and
      // cannot be reached at all). Standing where the EDITOR stands is the
      // one answer that looks the same both times.
      const r = anchor.current?.getBoundingClientRect()
      if (!r) return
      const box = { top: r.top, height: r.height }
      let next
      // The side with MORE room wins, not the right one first: an editor that
      // sits in the right half has the window's edge a few pixels away, and a
      // panel drawn there is cut off by it (a frame makes this worse — the
      // guest's `innerWidth` is the frame's, which can run past what the host
      // shows). The list is usually to the left, and covering the list is
      // what this panel is for.
      const roomL = r.left
      const roomR = window.innerWidth - r.right
      const right = () => ({ ...box, left: Math.max(0, Math.min(r.right, window.innerWidth - wide)) })
      if (roomR >= wide && roomR >= roomL) next = right()
      else if (roomL >= wide) next = { ...box, right: Math.max(0, window.innerWidth - r.left) }
      else if (roomR >= wide) next = right()
      // No room either side (a full-width tab): stand inside its edge and let
      // the editor be pushed over.
      else if (side === 'left') next = { ...box, left: Math.max(0, r.left), push: true }
      else next = { ...box, left: Math.max(0, r.right - wide), push: true }
      const want = next.push ? wide : 0
      if (want !== pushed.current || (want && pushed.side !== side)) {
        pushed.current = want
        pushed.side = side
        onPush?.(want ? { px: want, side } : 0)
        beg(want)
      }
      setSpot(next)
    }
    place()
    const ro = new ResizeObserver(place)
    if (anchor.current) ro.observe(anchor.current)
    window.addEventListener('resize', place)
    return () => { ro.disconnect(); window.removeEventListener('resize', place) }
  }, [anchor, wide, onPush, side])

  // Shut, pushed or not, the editor gets its width back — and the host its room.
  useEffect(() => () => { if (pushed.current) { onPush?.(0); beg(0) } }, [onPush])

  if (!spot) return null
  const { push, ...style } = spot
  return (
    <div className="rl-toolbox" style={{ ...style, width: wide }}>
      {/* Its own title bar, as tall as the pane's tab strip beside it, so the
          two read as one row. What it is, and the two things it can do. */}
      <div className="rl-toolbox-bar">
        <Box />
        <span className="rl-toolbox-name">{title || tr("rk_box_title")}</span>
        <span className="rl-sp" />
        <button type="button" className="rl-btn rl-toolbox-btn rl-toolbox-span"
          title={tr(wide === WIDTHS[1] ? "rk_box_narrow" : "rk_box_wide")}
          {...press(() => setWide(wide === WIDTHS[1] ? WIDTHS[0] : WIDTHS[1]))}>
          <Span out={wide !== WIDTHS[1]} />
        </button>
        <button type="button" className="rl-btn rl-toolbox-btn" title={tr("rk_box_fold")}
          {...press(onShut)}>×</button>
      </div>
      <div className="rl-tabs rl-toolbox-tabs">
        {/* First: a service with many tools (note's) scrolls the rest off the end. */}
        <span className={`rl-tab rl-toolbox-tabstab${onTabs ? ' on' : ''}`}>
          <button type="button" className="rl-tabname" title={tr('rk_box_tabs_hint')} {...press(() => setOnTabs(true))}>
            {tr('rk_box_tabs')}
          </button>
        </span>
        {kit.map((t) => {
          const mark = t.badge?.(ctx)
          return (
            <span key={t.id} className={`rl-tab${!onTabs && at?.id === t.id ? ' on' : ''}`}>
              <button type="button" className="rl-tabname" {...press(() => { setOnTabs(false); onPick(t.id) })}>
                {tr(t.label)}{mark ? <i className="rl-dot">{mark === 'dot' ? '●' : mark}</i> : null}
              </button>
            </span>
          )
        })}
      </div>
      <div className="rl-toolbox-body">
        {onTabs ? <OpenTabs here={ctx?.note?.title} /> : at ? <at.Body {...ctx} /> : null}
      </div>
    </div>
  )
}
