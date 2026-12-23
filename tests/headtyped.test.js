import { describe, expect, it } from 'vitest'
import { EditorState } from '@codemirror/state'
import { typedNumbers } from '../note/src-lilak/livemd.js'

// 2026-12-17: an empty `# ` the caret is on already has its number (and so its number's room), so the
// first letter — a 한글 syllable still being composed — changes nothing around it (the `#`s were drawn
// over the words until the caret left).
describe('typedNumbers', () => {
  const at = (doc, pos = doc.length) => typedNumbers(EditorState.create({ doc, selection: { anchor: pos } }))
  it('counts the empty heading the caret is on', () => {
    expect(at('# 하나\n\n# ').get(3)).toBe('2')
    expect(at('# 하나\n\n### ').get(3)).toBe('1.0.1')
  })
  it('the number does not change when the first letter arrives', () => {
    expect(at('# 하나\n\n# 둘').get(3)).toBe(at('# 하나\n\n# ').get(3))
  })
  it('an empty heading elsewhere is still not counted', () => {
    expect(at('# \n\n# 둘', 7).get(1)).toBeUndefined()
    expect(at('# \n\n# 둘', 7).get(3)).toBe('1')
  })
})

// 2026-12-17: a $$ block's box holds KaTeX's display margin (flow-root), so the box CodeMirror
// measures is the room it takes; as a plain block the margin went through and every formula put the
// height map 30px behind — clicks landed lines below. (The browser check: checks/editor-audit.js clicks().)
describe('formula block keeps its margin inside', () => {
  it('nt-cm-math-flow is a flow-root', async () => {
    const { readFileSync } = await import('node:fs')
    const css = readFileSync('note/src-lilak/note.css', 'utf8')   // vitest runs in lilak_rack/
    expect(css).toMatch(/\.nt-cm-math-flow \{ display: flow-root; \}/)
    expect(css).not.toMatch(/\.nt-cm-math-flow \{ display: block; \}/)
  })
})

// 2026-12-17: while the button is down the lines stay open as they were, so the text does not move
// under the pointer (CodeMirror re-reads it on every mousemove of the press: the selection ran on to
// the line below). On release they follow the caret.
describe('a press holds the open lines', () => {
  it('holds from mousedown to mouseup', async () => {
    const { EditorView } = await import('@codemirror/view')
    const { pressHold, openLines } = await import('../note/src-lilak/livemd.js')
    const view = new EditorView({ parent: document.body, state: EditorState.create({ doc: 'a\nb\nc\nd', selection: { anchor: 0 }, extensions: [pressHold] }) })
    view.contentDOM.dispatchEvent(new MouseEvent('mousedown', { button: 0, bubbles: true }))
    view.dispatch({ selection: { anchor: view.state.doc.line(3).from } })
    expect([...openLines(view.state)]).toEqual([1])          // still the line it was on
    document.dispatchEvent(new MouseEvent('mouseup', { bubbles: true }))
    await new Promise((r) => setTimeout(r, 10))
    expect([...openLines(view.state)]).toEqual([3])          // let go: where the caret is
    view.destroy()
  })
})
