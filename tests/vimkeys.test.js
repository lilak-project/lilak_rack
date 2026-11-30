// @vitest-environment jsdom
import { describe, expect, it } from 'vitest'
import { EditorState } from '@codemirror/state'
import { EditorView } from '@codemirror/view'
import { defineNoteEx, letterOf, noteVim } from '../note/src-lilak/vimex.js'

// jsdom has no layout: what CodeMirror measures with, answered empty.
Range.prototype.getClientRects = () => []
Range.prototype.getBoundingClientRect = () => ({ left: 0, right: 0, top: 0, bottom: 0, width: 0, height: 0 })

describe('vim keys under the 한글 input method (#9)', () => {
  it('a key is the letter of its place on the board', () => {
    expect(letterOf('KeyJ', false)).toBe('j')
    expect(letterOf('KeyG', true)).toBe('G')
    expect(letterOf('Digit1', false)).toBe('')
  })
  it('ㅣ on KeyL moves right in normal mode, ⇧ㅎ is G; Hangul goes in as typed in insert mode', () => {
    const parent = document.createElement('div')
    document.body.append(parent)
    const view = new EditorView({ parent, state: EditorState.create({ doc: 'ab\ncd\n', extensions: noteVim() }) })
    const key = (k, code, shiftKey = false) => view.contentDOM.dispatchEvent(new KeyboardEvent('keydown', { key: k, code, shiftKey, bubbles: true, cancelable: true }))
    key('ㅣ', 'KeyL')
    expect(view.state.selection.main.head).toBe(1)
    key('ㅎ', 'KeyG', true)                             // ⇧ㅎ is G: the last line
    expect(view.state.doc.lineAt(view.state.selection.main.head).number).toBe(3)
    key('ㅑ', 'KeyI')                                    // i: insert mode
    const ev = new KeyboardEvent('keydown', { key: 'ㅓ', code: 'KeyJ', bubbles: true, cancelable: true })
    view.contentDOM.dispatchEvent(ev)
    expect(ev.defaultPrevented).toBe(false)              // left to the input method
    view.destroy()
  })
  it('a key the browser names only "Process" (the input method\'s) is read by its place', () => {
    const parent = document.createElement('div')
    document.body.append(parent)
    const view = new EditorView({ parent, state: EditorState.create({ doc: 'abc\n', extensions: noteVim() }) })
    const ev = new KeyboardEvent('keydown', { key: 'Process', code: 'KeyL', bubbles: true, cancelable: true })
    view.contentDOM.dispatchEvent(ev)
    expect(ev.defaultPrevented).toBe(true)
    expect(view.state.doc.toString()).toBe('abc\n')
    expect(view.state.selection.main.head).toBe(1)            // l: one to the right
    view.destroy()
  })
  it('outside insert mode the text cannot be typed into (no input method there); i makes it typable', async () => {
    const parent = document.createElement('div')
    document.body.append(parent)
    const view = new EditorView({ parent, state: EditorState.create({ doc: 'abc\n', extensions: noteVim() }) })
    expect(view.contentDOM.getAttribute('contenteditable')).toBe('false')
    expect(view.contentDOM.getAttribute('tabindex')).toBe('0')
    view.contentDOM.dispatchEvent(new KeyboardEvent('keydown', { key: 'i', code: 'KeyI', bubbles: true, cancelable: true }))
    await Promise.resolve()
    expect(view.contentDOM.getAttribute('contenteditable')).toBe('true')
    view.contentDOM.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', code: 'Escape', bubbles: true, cancelable: true }))
    await Promise.resolve()
    expect(view.contentDOM.getAttribute('contenteditable')).toBe('false')
    view.destroy()
  })
  it('gt / gT / 3gt ask for the next, previous, third tab; Ctrl keys are marked as the editor\'s', () => {
    defineNoteEx()
    const parent = document.createElement('div')
    document.body.append(parent)
    const view = new EditorView({ parent, state: EditorState.create({ doc: 'abc\n', extensions: noteVim() }) })
    const got = []
    view.dom.addEventListener('nt-ex', (e) => got.push(`${e.detail.cmd}${e.detail.arg}`))
    const key = (k, o = {}) => view.contentDOM.dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true, cancelable: true, ...o }))
    key('g'); key('t'); key('g'); key('T', { shiftKey: true }); key('3'); key('g'); key('t')
    expect(got).toEqual(['bnext', 'bprevious', 'buffer3'])
    expect(view.dom.hasAttribute('data-ctrl-keys')).toBe(true)
    view.destroy()
  })
  it('Ctrl-V picks a block: a range on each line', () => {
    const parent = document.createElement('div')
    document.body.append(parent)
    const view = new EditorView({ parent, state: EditorState.create({ doc: 'abc\ndef\n', extensions: noteVim() }) })
    const key = (k, code, o = {}) => view.contentDOM.dispatchEvent(new KeyboardEvent('keydown', { key: k, code, bubbles: true, cancelable: true, ...o }))
    key('v', 'KeyV', { ctrlKey: true })
    key('l', 'KeyL')
    key('j', 'KeyJ')
    expect(view.state.selection.ranges.length).toBeGreaterThan(1)   // (jsdom has no layout: j may go a line further)
    view.destroy()
  })
  it('the selection is drawn (v shows what it picks)', () => {
    const parent = document.createElement('div')
    document.body.append(parent)
    const view = new EditorView({ parent, state: EditorState.create({ doc: 'abc', extensions: noteVim() }) })
    expect(view.dom.classList.contains('nt-vimed')).toBe(true)
    expect(view.dom.querySelector('.cm-selectionLayer')).not.toBe(null)
    view.destroy()
  })
})
