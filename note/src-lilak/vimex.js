import { Vim } from '@replit/codemirror-vim'

/** vim keys, stage 2 (#9): the open note tabs as vim's buffers.
 *
 *    :w          save now               :bn :bp      next / previous tab
 *    :q :bd      close this tab         :ls          the tabs, numbered
 *    :wq :x      save and close         :b 2  :b 이름  that tab
 *    :e 이름      open a note (title or file name)
 *
 *  The commands are vim's, defined once for every editor; each one is handed
 *  to the editor it was typed in as an `nt-ex` event on its view, so the
 *  editor (App.jsx Editor) does it with what it has: its save, its tab, the
 *  pane's other tabs. */

const ALL = [
  ['write', 'w'], ['quit', 'q'], ['wq', 'wq'], ['xit', 'x'], ['bdelete', 'bd'],
  ['bnext', 'bn'], ['bprevious', 'bp'], ['ls', 'ls'], ['buffer', 'b'], ['edit', 'e'],
]

let defined = false
export function defineNoteEx() {
  if (defined) return
  defined = true
  for (const [name, short] of ALL) {
    Vim.defineEx(name, short, (cm, p) => {
      cm.cm6?.dom?.dispatchEvent(new CustomEvent('nt-ex', { bubbles: true, detail: { cmd: name, arg: (p.argString || '').trim() } }))
    })
  }
}

/** The tab `arg` names among `tabs` ([{ id, label }]), from `cur` (its index):
 *  a number is its place in :ls (1 = first), anything else the first whose
 *  label holds it. → index, or -1. */
export function bufferAt(tabs, arg) {
  if (/^\d+$/.test(arg)) { const i = Number(arg) - 1; return i >= 0 && i < tabs.length ? i : -1 }
  const k = arg.toLowerCase()
  return tabs.findIndex((t) => String(t.label || '').toLowerCase().includes(k))
}
