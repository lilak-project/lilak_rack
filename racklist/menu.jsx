import './strings.js'
import { createContext, useContext, useEffect, useRef, useState } from 'react'
import { tr } from 'lilak-ui/i18n.jsx'
import KitIcon from 'lilak-ui/icons.jsx'

/**
 * The menu at the left of the title bar — 메뉴 ▸. Pressed, a column slides in
 * at the left of the page and pushes everything but the bar over; the button
 * stays where it was, and pressed again the column goes. What the tab can do
 * stands in it, one section per kind of thing (<MenuRow title>).
 *
 *   const m = useRackMenu()
 *   <RackBar open={m.open} menu={<RackMenu m={m} label="메뉴" count={picked} />} … />
 *   <RackRail open={m.open}><MenuRow title="만들기">…</MenuRow></RackRail>
 *
 * It stays open, through a press in it and a change of tab: the page moves when
 * it opens, so it must not do so every press. A page always starts with it shut.
 *
 * A bare page has no bar: the menu is a strip at its top, opened from the page
 * around it. That one is `bare`: Esc shuts it, and so does a button pressed
 * in it, except one marked `data-keep`.
 */
export function useRackMenu(bare = false) {
  const [open, setOpen] = useState(false)
  const ref = useRef(null)
  useEffect(() => {
    if (!open || !bare) return undefined
    const off = (e) => { if (e.key === 'Escape') setOpen(false) }
    document.addEventListener('keydown', off)
    return () => document.removeEventListener('keydown', off)
  }, [open, bare])
  return { open, setOpen, ref }
}

/** One section of the menu — one kind of thing — or nothing when it has none.
 *
 *  THE RULE: what every tab has (the service: +new, reload, settings; then the tabs) stands first and never
 *  moves; what a tab adds is `extra` — its own ground — and goes UNDER all of
 *  those, so changing tabs never shifts a button you know the place of. A
 *  tab's own maker (a tags tab's "new project") is such an addition, not
 *  part of "make". One line per button: a label too long for the column is
 *  cut short (its title says it whole), never wrapped.
 *
 *  In the column a section is a group: its title (after `icon`, a kit icon's name) opens it, its buttons below,
 *  and pressing it again shuts it (useMenuGroups keeps which are shut). Shut, its
 *  buttons stay mounted — a name half typed in one is still there opened again. */
export function MenuRow({ title, icon, extra = false, children }) {
  const groups = useContext(Groups)
  const any = [children].flat(Infinity).some((c) => c !== false && c != null && c !== '')
  if (!any) return null
  const open = !groups || !title || !groups.shut.includes(title)
  return (
    <div className={`rl-menu-row${extra ? ' rl-menu-extra' : ''}${open ? '' : ' shut'}`}>
      {title && (groups
        ? <button type="button" data-keep data-group={title} className="rl-menu-t rl-menu-head" aria-expanded={open} onClick={() => groups.toggle(title)}>
            {icon && <KitIcon name={icon} size={15} className="rl-menu-i" />}<span>{title}</span><KitIcon name="caret-down" size={14} className="rl-menu-caret" />
          </button>
        : <b className="rl-menu-t">{title}</b>)}
      {/* What slides (rack.css): shut, its buttons are out of sight and of Tab's way. */}
      <div className="rl-menu-fold"><div className="rl-menu-btns">{children}</div></div>
    </div>
  )
}

const Groups = createContext(null)

/** Which of the column's groups are shut (by title): none each time the
 *  page is opened, so a group is open until someone shuts it. */
export function useMenuGroups() {
  const [shut, setShut] = useState([])
  return { shut, toggle: (t) => setShut((o) => (o.includes(t) ? o.filter((x) => x !== t) : [...o, t])), set: setShut }
}

/** The column. Always there and only as wide as it is open, so it can slide.
 *  Its sections are groups (`groups`, useMenuGroups). */
export function RackRail({ open, groups, children }) {
  const box = useRef(null)
  // Close all shuts whatever groups the column holds now (their heads carry their titles); open all shuts none.
  const heads = () => [...(box.current?.querySelectorAll('[data-group]') || [])].map((b) => b.dataset.group)
  const allOpen = !groups?.shut.length
  // A label cut short says itself whole on hover (the rule above: one line each).
  const whole = (e) => {
    const b = e.target.closest?.('button')
    if (b && !b.title && b.scrollWidth > b.clientWidth) b.title = b.textContent
  }
  return (
    <aside className={`rl-rail${open ? ' on' : ''}`} onMouseOver={whole}>
      <div className="rl-rail-in rl-menu" ref={box}>
        {groups && (
          <button type="button" data-keep className="rl-menu-all" onClick={() => groups.set(allOpen ? heads() : [])}>
            <span>{tr(allOpen ? 'rk_menu_close_all' : 'rk_menu_open_all')}</span><KitIcon name={allOpen ? 'caret-up' : 'caret-down'} size={14} className="rl-menu-caret" /></button>)}
        <Groups.Provider value={groups}>{children}</Groups.Provider>
      </div>
    </aside>
  )
}

/** `label`: what the button says ("메뉴"); the button is as wide as that.
 *  `count`: a number on it (what is picked). `lit`: something tucked in it
 *  is on (a filter). `onToggle` stands in for the button's own (another page's
 *  menu opened from here). `bare`: no button, only the strip with `children`.
 *  `beside`: what stands right of the button. `off`: the tab has no use for it. */
export function RackMenu({ m, label = '⋯', count = 0, lit = false, bare = false, off = false, onToggle, beside = null, children }) {
  const box = m.open && (
    <div className="rl-menu" onClick={(e) => { if (e.target.closest('button') && !e.target.closest('[data-keep]')) m.setOpen(false) }}>
      {children}
    </div>
  )
  if (bare) return box || null
  return (
    <>
      <button type="button" className={`rl-btn rl-more${m.open ? ' on' : ''}${lit ? ' rl-lit' : ''}`}
        title={tr("rk_more_hint")} aria-expanded={m.open} disabled={off} onClick={onToggle || (() => m.setOpen((o) => !o))}>
        <KitIcon name="menu" size={16} className="rl-more-i" />
        <span className="rl-more-l">{label}</span>
        {count > 0 && <span className="rl-more-n">{count}</span>}
        <KitIcon name={m.open ? 'caret-left' : 'caret-right'} size={14} className="rl-more-c" /></button>
      {beside}
    </>
  )
}
