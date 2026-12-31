import './strings.js'
import { useRef, useState } from 'react'
import { tr } from 'lilak-ui/i18n.jsx'
import { IconButton } from './iconbutton.jsx'
import { RackToolbox } from './toolbox.jsx'
import { BoxActs, BoxSec } from './boxparts.jsx'
import { press } from './press.js'
import { McpRoute } from './mcproute.jsx'
import { PathLine } from './pathline.jsx'

/** The same, on an editor's bar and leading to another service (its note, its report, the calendar). */
export const LinkButton = IconButton

/** The default toolbox's one tab: what is done to the record as a whole but not
 *  often — back to how it opened, the star — out of the bar (2026-11-30). */
function Basic({ onRevert, revertTitle, box, path }) {
  return (
    <>
      {(box || onRevert) && (
        <BoxActs>
          {box}
          {onRevert && <IconButton icon="arrow-counter-clockwise" title={`${tr('rk_revert')} — ${revertTitle || tr('rk_revert_hint')}`} {...press(onRevert)} />}
        </BoxActs>
      )}
      {/* the record's address and which MCP connection reaches it: what an agent is handed */}
      <BoxSec id="address" label={tr('rk_box_address')}>
        <div className="rl-rec">
          {path && <PathLine kind={path.kind} id={path.id} />}
          <McpRoute />
        </div>
      </BoxSec>
    </>
  )
}
const BASIC = [{ id: 'basic', label: 'rk_box_basic', Body: Basic }]

/**
 * The bar at the foot of an editor. Every record in every rack-list service is
 * left the same way, so the buttons, their words and their sides are one
 * component rather than a shape each editor redraws from memory.
 *
 *   [등록] [그 editor의 것들] ……… [cancel]                  while the record is a draft
 *   [그 editor의 것들] ……… [tool] [clone] [close] [delete]           saves as you type
 *   [save] [그 editor의 것들] ……… [tool] [clone] [cancel] [delete]   saves when told
 *
 * The left is each service's own; the right is the same everywhere: tool,
 * clone (a record that can be), the way out, delete. Revert and the star are not in the bar but in the
 * toolbox the tool button opens — the record's own default one (`onRevert`,
 * `box`, and the record address `path` beside the MCP line), or, where an editor has a
 * toolbox of its own (note, lilak flow), that one (`tool`: { on, onPress, dot, title }),
 * which then holds them.
 *
 * An editor that saves as you type passes `onClose`, not `onSave`: there is
 * nothing to press, and closing keeps what is there. The one whose saving is a
 * decision (one form over many records, a rename that travels) passes `onSave`
 * and `onCancel`: save SAVES and stays, cancel leaves and keeps nothing. So the
 * word on the button always says what happens to what you typed — create stays a word;
 * tool, clone, close and delete are icons, delete a little apart. Leaving that keeps nothing is not the ×
 * of close but a sheet with a × on it (file-discard).
 *
 * Deleting asks in place — window.confirm never appears inside the portal's
 * frame, so a dialog would delete with no question asked at all. The question
 * is this component's own state; give it a `key` that changes with the record
 * so a half-asked question does not follow you to the next one.
 */
export function RackActions({
  draft, onCreate, createDisabled, hint,
  saveLabel, onSave,      // saveLabel: a word of its own (merge, move); none, the floppy
  saveDisabled,
  // Changed and about to save on its own: the close button's border runs
  // round it, and it shows a floppy meanwhile (#29) — the same width, so the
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
    ? (<IconButton icon="wrench" data-keep className={tool.on ? ' on' : ''} aria-expanded={!!tool.on} title={tool.title || tr('rk_tool_hint')}
        {...press(tool.onPress)}>{tool.dot ? <i className="rl-dot">●</i> : null}</IconButton>)
    : own
      ? (<IconButton icon="wrench" data-keep className={boxOpen ? ' on' : ''} aria-expanded={boxOpen} title={tr('rk_tool_hint')}
          {...press(() => setBoxOpen(!boxOpen))} />)
      : null
  const close = () => (
    <IconButton icon={pending ? 'save' : 'close'} data-keep className={pending ? ' rl-pending' : ''} disabled={closeDisabled}
      title={pending ? tr("rk_saving_soon") : tr("rk_close_saves")} onClick={onClose} />
  )
  // Nothing is saved by going out: a bin for a new record, a sheet with a × where delete's bin may stand beside it —
  // but the × for a draft that makes itself (no onCreate).
  const saves = draft && !onCreate
  const cancel = () => <IconButton icon={saves ? 'close' : draft ? 'trash-simple' : 'file-discard'} title={tr(saves ? "rk_close_saves" : "rk_close_nosave")} onClick={onCancel} />
  if (draft) {
    return (
      <div className="rl-acts">
        {onCreate && <IconButton icon="check-fat" className="rl-save rl-create" title={tr("rk_create")} disabled={createDisabled} onClick={onCreate} />}
        {extra}
        {hint && <span className="rl-hint">{hint}</span>}
        <span className="rl-sp" />
        {onCancel && <span className="rl-acts-end">{cancel()}</span>}
      </div>
    )
  }
  return (
    <div className="rl-acts" ref={acts}>
      {onSave && (saveLabel
        ? <button type="button" className="rl-btn rl-go" disabled={saveDisabled} onClick={onSave}>{saveLabel}</button>
        : <IconButton icon="save" className="rl-save" title={tr("rk_save")} disabled={saveDisabled} onClick={onSave} />
      )}
      {extra}
      {hint && <span className="rl-hint">{hint}</span>}
      <span className="rl-sp" />
      {onClose ? after : null}
      {/* tool · clone · the way out · delete: one group that never comes apart — when the
          bar is too narrow it goes down to a line of its own whole, kept right. */}
      <span className="rl-acts-end">
        {toolBtn}
        {onClone && <IconButton icon="copy" title={tr("rk_clone_hint")} onClick={onClone} />}
        {onClose ? close() : onCancel ? cancel() : null}
        {onDelete && (sure ? (
          <>
            {deleteWarn && <span className="rl-warn">{deleteWarn}</span>}
            <button type="button" className="rl-btn rl-danger" onClick={onDelete}>{tr("rk_really_delete")}</button>
            <button type="button" className="rl-btn" onClick={() => setSure(false)}>{tr("rk_cancel")}</button>
          </>
        ) : (
          <IconButton icon="trash" className=" rl-danger" title={tr("rk_delete")} onClick={() => setSure(true)} />
        ))}
      </span>
      {own && boxOpen && (
        <RackToolbox anchor={anchor} kit={BASIC} at={BASIC[0]} onPick={() => {}} onShut={() => setBoxOpen(false)} onPush={push}
          ctx={{ onRevert: onRevert && (() => onRevert()), revertTitle, box, path }} />
      )}
    </div>
  )
}
