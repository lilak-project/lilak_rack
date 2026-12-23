import './strings.js'
import { useEffect } from 'react'
import { IC } from './panes.jsx'
import KitIcon from 'lilak-ui/icons.jsx'

// The title bar's two tab buttons: a little larger than its other icons (IC), still in their 22px box.
const TAB_IC = 20
import { tr } from 'lilak-ui/i18n.jsx'
import { ctrlTaken } from './hooks.js'

/**
 * The title bar of a rack service, in the service's own colour (brandStyle on
 * the root): the menu — what the tab can do — then the tabs, then `tools`
 * (the editors' buttons), show all the tabs, close them, ↻ and `last` (⚙). One
 * part, so every service has the same bar. With the menu `open` those buttons
 * stand in its column instead, and the bar has the menu and the tabs.
 *
 *   const box = useRef(null), spread = useTabSpread(box, n, id, true)
 *   <RackBar box={box} spread={spread} menu={<RackMenu label="메뉴" …/>} tabs={<RackTabs …/>}
 *     tools={<RackPaneTools …/>} tabCount={n} onCloseTabs={close} canCloseTabs={opened > 0} />
 *
 * The tabs keep to one row and scroll; shown all, they take the whole width from
 * the second row on, as an editor column's do.
 *
 * ↻ and ⌘R / Ctrl+R reload this service only — inside the portal, the panel,
 * not the portal around it (after a sync, a new build). ⇧⌘R is left to the
 * browser: everything, the hard way.
 */
export function RackBar({ box, spread, menu = null, open = false, tabs = null, tools = null, tabCount = 0, onCloseTabs, canCloseTabs, beforeReload = null, last = null, children }) {
  useReloadKey(true)
  const { all, setAll, over } = spread
  return (
    <header className={`rl-bar${all && tabs ? ' rl-bar-all' : ''}${open ? ' rl-bar-open' : ''}`} ref={box}>
      {menu && <span className="rl-bar-lead">{menu}</span>}
      {/* Before the tabs, so they can flow round it; `order` puts it at the right. */}
      {!open && <span className="rl-bar-end">
        {tools}
        {tabs && tabCount > 0 && (
          <button type="button" className={`rl-bar-ic rl-bar-count${all ? ' on' : ''}`} disabled={!all && !over}
            aria-expanded={all} title={tr(all ? "rk_tabs_one_row" : "rk_tabs_all")} onClick={() => setAll((a) => !a)}>
            <KitIcon name="tabs-tall" size={TAB_IC} />
            <span className="rl-bar-ic-n">{tabCount}</span>
          </button>
        )}
        {tabs && onCloseTabs && (
          <button type="button" className="rl-bar-ic" disabled={!canCloseTabs} title={tr("rk_close_tabs_hint")} onClick={onCloseTabs}>
            <KitIcon name="tabs-x" size={TAB_IC} />
          </button>
        )}
        {beforeReload}
        <button type="button" className="rl-reload" title={tr("rk_reload_service")}
          onClick={() => window.location.reload()}><KitIcon name="arrow-clockwise" size={IC} className="rl-ic" /></button>
        {last}
      </span>}
      {tabs}
      {children}
    </header>
  )
}

/** A button of the title bar that is an icon, standing with the menu's: +new, the filter. `n`: a number in its corner, which takes no room. */
export function BarIcon({ icon, title, n = 0, lit = false, disabled = false, onClick }) {
  return (
    <button type="button" className={`rl-btn rl-new rl-ib${lit ? ' rl-lit' : ''}`} title={title} aria-label={title} disabled={disabled} onClick={onClick}>
      <KitIcon name={icon} size={16} />{n > 0 && <span>{n}</span>}
    </button>
  )
}

/** The search at the foot's left: an icon, and a field that slides out of it while it is in use —
 *  focused (the icon, ⌘F by useFindKey(inputRef), the portal's /) or holding a word. Shut it is only
 *  0 wide (rack.css), so whatever focuses it opens it; a foot's search without this icon can't be seen. */
export function FootFind({ inputRef, value, onChange, hint }) {
  return (
    <span className="rl-foot-find">
      {/* The press keeps the focus where it is, so a second one can shut the field. */}
      <button type="button" className="rl-foot-ic" title={hint} onMouseDown={(e) => e.preventDefault()}
        onClick={() => { const el = inputRef.current; if (document.activeElement === el) el.blur(); else el.focus() }}>
        <KitIcon name="search" size={IC} />
      </button>
      <input ref={inputRef} type="search" className="rl-find" value={value} placeholder={hint} aria-label={hint}
        onChange={(e) => onChange(e.target.value)}
        onKeyDown={(e) => { if (e.key === 'Escape' && !e.nativeEvent.isComposing) { e.stopPropagation(); onChange(''); e.currentTarget.blur() } }} />
    </span>
  )
}

/** ⌘R / Ctrl+R reloads this page only (⇧ left to the browser). `page`: this is
 *  a rack list's page (its title bar). A solo editor framed in one (?solo=, an
 *  activity's note) reloads that page instead — without this the key fell
 *  through to the browser, which reloads the whole portal. */
export function useReloadKey(page = false) {
  useEffect(() => {
    if (page) window.__rackPage = true
    const on = (e) => {
      if ((e.metaKey || e.ctrlKey) && !e.shiftKey && !e.altKey && e.key.toLowerCase() === 'r' && !ctrlTaken(e)) {
        e.preventDefault()
        let w = window
        try { if (!page && window.parent !== window && window.parent.__rackPage) w = window.parent } catch { /* another origin */ }
        w.location.reload()
      }
    }
    window.addEventListener('keydown', on)
    return () => window.removeEventListener('keydown', on)
  }, [page])
}
