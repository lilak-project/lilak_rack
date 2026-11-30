import { EditorState, Prec, StateEffect, StateField } from '@codemirror/state'
import { EditorView, ViewPlugin, drawSelection } from '@codemirror/view'
import { Vim, getCM, vim } from '@replit/codemirror-vim'

/** vim keys, stage 2 (#9): the open note tabs as vim's buffers.
 *
 *    :w          save now               :bn :bp      next / previous tab
 *    :q :bd      close this tab         :ls          the tabs, numbered
 *    :wq :x      save and close         :b 2  :b 이름  that tab
 *    :e 이름      open a note (title or file name)
 *    gt gT       next / previous tab    3gt          the third tab
 *    :tabn :tabp next / previous tab    :exit        vim keys off
 *
 *  The commands are vim's, defined once for every editor; each one is handed
 *  to the editor it was typed in as an `nt-ex` event on its view, so the
 *  editor (App.jsx Editor) does it with what it has: its save, its tab, the
 *  pane's other tabs. */

const ALL = [
  ['write', 'w'], ['quit', 'q'], ['wq', 'wq'], ['xit', 'x'], ['bdelete', 'bd'],
  ['bnext', 'bn'], ['bprevious', 'bp'], ['ls', 'ls'], ['buffer', 'b'], ['edit', 'e'],
  ['tabnext', 'tabn'], ['tabprevious', 'tabp'],
]
// vim's tab commands are the buffer ones here: a note tab is both.
const AS = { tabnext: 'bnext', tabprevious: 'bprevious' }
const send = (cm, cmd, arg = '') =>
  cm.cm6?.dom?.dispatchEvent(new CustomEvent('nt-ex', { bubbles: true, detail: { cmd: AS[cmd] || cmd, arg } }))

let defined = false
export function defineNoteEx() {
  if (defined) return
  defined = true
  for (const [name, short] of ALL) {
    Vim.defineEx(name, short, (cm, p) => send(cm, name, (p.argString || '').trim()))
  }
  // gt / gT, and 3gt for the third tab.
  Vim.defineAction('ntTab', (cm, a) => {
    if (a.forward && a.repeatIsExplicit) send(cm, 'buffer', String(a.repeat))
    else send(cm, a.forward ? 'bnext' : 'bprevious')
  })
  Vim.mapCommand('gt', 'action', 'ntTab', { forward: true }, {})
  Vim.mapCommand('gT', 'action', 'ntTab', { forward: false }, {})
  // :exit leaves vim keys, as /vim in the portal's chat does (App.jsx, its message).
  Vim.defineEx('exit', 'exi', () => window.postMessage({ lilakVim: false }, window.location.origin))
}

/** The tab `arg` names among `tabs` ([{ id, label }]), from `cur` (its index):
 *  a number is its place in :ls (1 = first), anything else the first whose
 *  label holds it. → index, or -1. */
export function bufferAt(tabs, arg) {
  if (/^\d+$/.test(arg)) { const i = Number(arg) - 1; return i >= 0 && i < tabs.length ? i : -1 }
  const k = arg.toLowerCase()
  return tabs.findIndex((t) => String(t.label || '').toLowerCase().includes(k))
}

// ── the keys themselves: Hangul, the selection, the focus (#9, 2026-11-30) ──

/** What a key press is to vim outside insert mode, by where the key is on the
 *  board (`code`): KeyJ is `j` (⇧ `J`). '' for a key that is no letter. */
export function letterOf(code, shift) {
  const m = /^Key([A-Z])$/.exec(code || '')
  return m ? (shift ? m[1] : m[1].toLowerCase()) : ''
}

/** With the input method on 한글, normal and visual mode still take commands.
 *  The input method only works on text that can be typed into: outside insert
 *  mode the text is made untypable (still focused, still selectable), so the
 *  key comes to vim as a key and never becomes a syllable in the text. vim
 *  reads a Hangul key by its place on the board; a key the browser names only
 *  `Process` is given its letter here. In insert mode, Hangul goes in as typed. */
const typing = StateEffect.define()
const typingField = StateField.define({
  create: () => false,
  update: (v, tr) => tr.effects.reduce((x, e) => (e.is(typing) ? e.value : x), v),
  provide: (f) => EditorView.contentAttributes.from(f, (on) => (on ? {} : { contenteditable: 'false', tabindex: '0' })),
})
const modes = ViewPlugin.define((view) => {
  getCM(view)?.on('vim-mode-change', ({ mode }) => {
    const on = mode === 'insert' || mode === 'replace'
    // Told from inside vim's own key handling: change the editor once that is done.
    queueMicrotask(() => { if (view.state.field(typingField) !== on) view.dispatch({ effects: typing.of(on) }) })
  })
  return {}
})
const hangul = Prec.highest(EditorView.domEventHandlers({
  keydown(e, view) {
    const cm = getCM(view)
    if (!cm?.state?.vim || cm.state.vim.insertMode || e.ctrlKey || e.metaKey || e.altKey) return false
    if (e.key !== 'Process' && e.key !== 'Unidentified' && e.keyCode !== 229) return false
    const key = letterOf(e.code, e.shiftKey)
    if (!key) return false
    e.preventDefault()
    cm.state.vimPlugin?.handleKey({ key, code: e.code, shiftKey: e.shiftKey, preventDefault() {}, stopPropagation() {} }, view)
    return true
  },
}))

/** The note's vim: vim, its Hangul, and a selection drawn where it can be seen.
 *  vim hides the browser's selection and leaves the drawing to CodeMirror's
 *  `drawSelection`, which the note's editors did not have — so `v` and Ctrl-V
 *  selected, and showed nothing (note.css .nt-vimed); and Ctrl-V's block, a
 *  range per line, needs an editor that holds more than one. */
export const noteVim = () => [
  hangul,
  vim(),
  typingField,
  modes,
  drawSelection(),
  // Ctrl-V's block is a selection per line: one editor state must hold several.
  EditorState.allowMultipleSelections.of(true),
  // data-ctrl-keys: Ctrl+F, Ctrl+R … are vim's here, not the page's (racklist ctrlTaken).
  EditorView.editorAttributes.of({ class: 'nt-vimed', 'data-ctrl-keys': '' }),
]

/** A `/vim` message, from the portal this page sits in — its origin, and
 *  the frame around this one, not another window of that origin — or from
 *  this page itself (`:exit`). */
export const vimSays = (e) => e.data?.lilakVim !== undefined && e.origin === window.location.origin
  && (e.source === window.parent || e.source === window)

/** `/vim` from the portal's chat: the keys go straight into the editor last
 *  used (the portal has already put the focus in this frame). Once per page. */
let focusing = false
export function focusOnVim() {
  if (focusing) return
  focusing = true
  let last = null
  window.addEventListener('focusin', (e) => { if (e.target?.classList?.contains('cm-content')) last = e.target }, true)
  window.addEventListener('message', (e) => {
    if (!vimSays(e)) return
    // After the editors are drawn again with vim on or off (SourceArea is keyed by it).
    setTimeout(() => {
      const pane = last?.closest?.('.rl-epane')
      const to = (last?.isConnected && last) || pane?.querySelector('.cm-content') || document.querySelector('.cm-content')
      to?.focus()
    }, 120)
  })
}
