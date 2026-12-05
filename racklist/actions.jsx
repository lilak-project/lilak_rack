import './strings.js'
import { useRef, useState } from 'react'
import { tr } from 'lilak-ui/i18n.jsx'
import { RackToolbox } from './toolbox.jsx'
import { press } from './press.js'
import { McpRoute } from './mcproute.jsx'
import { PathLine } from './pathline.jsx'

/** The default toolbox's one tab: what is done to the record as a whole but not
 *  often — back to how it opened, the star — out of the bar (2026-11-30). */
function Basic({ onRevert, revertTitle, box, path }) {
  return (
    <div className="rl-box-basic">
      {/* the record's address and which MCP connection reaches it: what an agent is handed */}
      {path && <PathLine kind={path.kind} id={path.id} />}
      <McpRoute />
      {box}
      {onRevert && (
        <div className="rl-box-line">
          <button type="button" className="rl-btn" {...press(onRevert)}>revert</button>
          <span className="rl-hint">{revertTitle || tr('rk_revert_hint')}</span>
        </div>
      )}
    </div>
  )
}
const BASIC = [{ id: 'basic', label: 'rk_box_basic', Body: Basic }]

/**
 * The bar at the foot of an editor. Every record in every rack-list service is
 * left the same way, so the buttons, their words and their sides are one
 * component rather than a shape each editor redraws from memory.
 *
 *   [등록] [그 editor의 것들] ……… [cancel]                  while the record is a draft
 *   [그 editor의 것들] ……… [tool] [close] [delete]           saves as you type
 *   [save] [그 editor의 것들] ……… [tool] [cancel] [delete]   saves when told
 *
 * The left is each service's own; the right is the same everywhere: tool,
 * the way out, delete. Revert and the star are not in the bar but in the
 * toolbox the tool button opens — the record's own default one (`onRevert`,
 * `box`, and the record address `path` beside the MCP line), or, where an editor has a
 * toolbox of its own (note, lilak flow), that one (`tool`: { on, onPress, dot, title }),
 * which then holds them.
 *
 * An editor that saves as you type passes `onClose`, not `onSave`: there is
 * nothing to press, and closing keeps what is there. The one whose saving is a
 * decision (one form over many records, a rename that travels) passes `onSave`
 * and `onCancel`: save SAVES and stays, cancel leaves and keeps nothing. So the
 * word on the button always says what happens to what you typed.
 *
 * Deleting asks in place — window.confirm never appears inside the portal's
 * frame, so a dialog would delete with no question asked at all. The question
 * is this component's own state; give it a `key` that changes with the record
 * so a half-asked question does not follow you to the next one.
 */
export function RackActions({
  draft, createLabel = tr("rk_create"), onCreate, createDisabled, hint,
  saveLabel = 'save', onSave, saveDisabled,
  // Changed and about to save on its own: the close button's border runs
  // round it, and it says `save` meanwhile (#29) — the same width, so the
  // bar does not move.
  pending, onClose, closeDisabled,
  // `deleteWarn`: only what is worth reading before it goes (what else goes with
  // it); none by default — "Really?" says the rest (#39).
  onCancel, onRevert, revertTitle, onDelete, deleteWarn = null, onClone,
  // Anything this one editor can do that the others cannot — a preview, a
  // paste, a re-scan. It rides with save and cancel, which are also about
  // this record, and never with revert and delete.
  extra,
  // A toolbox of the editor's own behind the tool button (see above); `box`:
  // more for the default one, after revert (the star).
  tool, box,
  // { kind, id }: the record's address, shown in the default toolbox (not in the record's body)
  path,
  // What rides right before close: not something done to this record but
  // something done to the TAB — note's flow walks the tab to another note, and
  // that belongs beside the button that empties it, not among the record's own.
  after,
}) {
  const [sure, setSure] = useState(false)
  // The default toolbox, when the editor brings none: shut until pressed, by the editor's side.
  const [boxOpen, setBoxOpen] = useState(false)
  const acts = useRef(null)
  const anchor = useRef({ get current() { return acts.current?.parentElement || null } }).current
  const own = !tool && (onRevert || box || path)
  // No room beside the editor (a full-width tab): the toolbox stands inside it, and the editor
  // steps aside by its width, so the bar's right end (tool, close) is not under it.
  const push = useRef((p) => {
    const el = anchor.current
    if (!el) return
    el.style.paddingLeft = p && p.side === 'left' ? `${p.px}px` : ''
    el.style.paddingRight = p && p.side !== 'left' ? `${p.px}px` : ''
  }).current
  const toolBtn = tool
    ? (<button type="button" data-keep className={`rl-btn${tool.on ? ' on' : ''}`} aria-expanded={!!tool.on} title={tool.title || tr('rk_tool_hint')}
        {...press(tool.onPress)}>tool{tool.dot ? <i className="rl-dot">●</i> : null}</button>)
    : own
      ? (<button type="button" data-keep className={`rl-btn${boxOpen ? ' on' : ''}`} aria-expanded={boxOpen} title={tr('rk_tool_hint')}
          {...press(() => setBoxOpen(!boxOpen))}>tool</button>)
      : null
  const close = () => (<>
    <button type="button" data-keep className={`rl-btn${pending ? ' rl-pending' : ''}`} disabled={closeDisabled}
      title={pending ? tr("rk_saving_soon") : tr("rk_close_saves")} onClick={onClose}>{pending ? 'save' : 'close'}</button>
  </>)
  if (draft) {
    return (
      <div className="rl-acts">
        {onCreate && <button type="button" className="rl-btn rl-go" disabled={createDisabled}
          onClick={onCreate}>{createLabel}</button>}
        {extra}
        {hint && <span className="rl-hint">{hint}</span>}
        <span className="rl-sp" />
        {onCancel && <button type="button" className="rl-btn" onClick={onCancel}>cancel</button>}
      </div>
    )
  }
  return (
    <div className="rl-acts" ref={acts}>
      {onSave && (
        <button type="button" className="rl-btn rl-go" disabled={saveDisabled} onClick={onSave}>{saveLabel}</button>
      )}
      {onClone && <button type="button" className="rl-btn" title={tr("rk_clone_hint")} onClick={onClone}>clone</button>}
      {extra}
      {hint && <span className="rl-hint">{hint}</span>}
      <span className="rl-sp" />
      {onClose ? after : null}
      {/* tool · the way out · delete: one group that never comes apart — when the
          bar is too narrow it goes down to a line of its own whole, kept right. */}
      <span className="rl-acts-end">
        {toolBtn}
        {onClose ? close() : onCancel ? <button type="button" className="rl-btn" onClick={onCancel}>cancel</button> : null}
        {onDelete && (sure ? (
          <>
            {deleteWarn && <span className="rl-warn">{deleteWarn}</span>}
            <button type="button" className="rl-btn rl-danger" onClick={onDelete}>{tr("rk_really_delete")}</button>
            <button type="button" className="rl-btn" onClick={() => setSure(false)}>{tr("rk_cancel")}</button>
          </>
        ) : (
          <button type="button" className="rl-btn rl-danger" onClick={() => setSure(true)}>delete</button>
        ))}
      </span>
      {own && boxOpen && (
        <RackToolbox anchor={anchor} kit={BASIC} at={BASIC[0]} onPick={() => {}} onShut={() => setBoxOpen(false)} onPush={push}
          ctx={{ onRevert: onRevert && (() => onRevert()), revertTitle, box, path }} />
      )}
    </div>
  )
}
