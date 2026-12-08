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
export function RackBar({ box, spread, menu = null, open = false, keepNew = false, tabs = null, tools = null, tabCount = 0, onCloseTabs, canCloseTabs, beforeReload = null, last = null, children }) {
  useReloadKey(true)
  const { all, setAll, over } = spread
  return (
    <header className={`rl-bar${all && tabs ? ' rl-bar-all' : ''}${open ? ' rl-bar-open' : ''}${keepNew ? ' rl-bar-keepnew' : ''}`} ref={box}>
      {menu}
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
