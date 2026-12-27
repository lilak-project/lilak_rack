import { describe, expect, it, vi } from 'vitest'

vi.mock('lilak-ui/icons.jsx', () => ({ default: () => null }))
import { EditorState } from '@codemirror/state'
import { EditorView, runScopeHandlers } from '@codemirror/view'
import { markdown } from '@codemirror/lang-markdown'
import { dueKeys, listEnter, tableInput, tableKeys, wrapSel } from '../note/src-lilak/liveedit.js'
import { overdue, tickLine, today } from '../note/src-lilak/marks.js'

/** What the editor review of 2026-11-17 found, each held by one check. */
const view = (doc, extensions) => {
  const el = document.createElement('div')
  document.body.appendChild(el)
  return new EditorView({ state: EditorState.create({ doc, extensions }), parent: el })
}
/** A space typed at `at`, through the input handlers as the keyboard would. */
const space = (v, at) => v.state.facet(EditorView.inputHandler).some((h) => h(v, at, at, ' '))
const enter = (v) => runScopeHandlers(v, new KeyboardEvent('keydown', { key: 'Enter' }), 'editor')

describe('a to-do ticked in the editor', () => {
  it('is dated as the to-do list dates it, and undated when cleared', () => {
    expect(tickLine('- [ ] 보내기 » 2026-11-20', true, '2026-11-18')).toBe('- [x] 보내기 » 2026-11-20 ✓ 2026-11-18')
    expect(tickLine('- [x] 보내기 » 2026-11-20 ✓ 2026-11-18', false)).toBe('- [ ] 보내기 » 2026-11-20')
    expect(tickLine('  * [x] 다시 ✓ 2026-11-01', true, '2026-11-18')).toBe('  * [x] 다시 ✓ 2026-11-18')
    expect(tickLine('그냥 줄', true)).toBe('그냥 줄')
  })
})

describe('overdue', () => {
  it('goes by the day here, not by UTC', () => {
    const d = new Date()
    const local = (by) => { const x = new Date(d.getFullYear(), d.getMonth(), d.getDate() + by); return `${x.getFullYear()}-${x.getMonth() + 1}-${x.getDate()}` }
    expect(today()).toMatch(/^\d{4}-\d{2}-\d{2}$/)
    expect(overdue(local(-1))).toBe(true)
    expect(overdue(local(0))).toBe(false)
  })
})

describe('⌘B', () => {
  it('pressed twice takes the stars off again', () => {
    const v = view('굵게 할 말', [])
    v.dispatch({ selection: { anchor: 0, head: 2 } })
    wrapSel(v, '**')
    expect(v.state.doc.toString()).toBe('**굵게** 할 말')
    wrapSel(v, '**')
    expect(v.state.doc.toString()).toBe('굵게 할 말')
    // an italic asked of bold text goes round it, not through its stars
    wrapSel(v, '**'); wrapSel(v, '*')
    expect(v.state.doc.toString()).toBe('***굵게*** 할 말')
    wrapSel(v, '*')
    expect(v.state.doc.toString()).toBe('**굵게** 할 말')
    v.destroy()
  })
})

describe('the typing rules, in code', () => {
  it('leave `>> ` and `|| ` alone inside a fence', () => {
    const doc = '```sh\necho hi >>\n||\n```\n'
    const v = view(doc, [markdown(), dueKeys, tableInput])
    expect(space(v, doc.indexOf('>>') + 2)).toBe(false)
    expect(space(v, doc.indexOf('||') + 2)).toBe(false)
    // and still work outside it
    const w = view('할 일 >>', [markdown(), dueKeys])
    expect(space(w, w.state.doc.length)).toBe(true)
    v.destroy(); w.destroy()
  })
})

describe('Enter in a table', () => {
  const TABLE = '| a | b |\n| --- | --- |\n|   |   |'
  it('leaves by an empty last row', () => {
    const v = view(TABLE, [tableKeys])
    v.dispatch({ selection: { anchor: v.state.doc.length - 2 } })
    expect(enter(v)).toBe(true)
    expect(v.state.doc.toString()).toBe('| a | b |\n| --- | --- |\n\n')
    expect(v.state.selection.main.head).toBe(v.state.doc.length)
    v.destroy()
  })
  it('is not taken by a line of prose that begins with a pipe', () => {
    const v = view('|x| = 3', [tableKeys])
    v.dispatch({ selection: { anchor: 7 } })
    expect(enter(v)).toBe(false)
    v.destroy()
  })
})

describe('the caret and a list item\'s marker', async () => {
  const { EditorState } = await import('@codemirror/state')
  const { markdown } = await import('@codemirror/lang-markdown')
  const { listCaret } = await import('../note/src-lilak/liveedit.js')
  const make = (doc, head) => EditorState.create({ doc, selection: { anchor: head }, extensions: [markdown(), listCaret] })
  it('lands in front of the words, not inside `- [ ] `', () => {
    const s = make('a\n- [ ] 일\n', 0)
    expect(s.update({ selection: { anchor: 3 } }).state.selection.main.head).toBe(8)   // in `- [`
    expect(s.update({ selection: { anchor: 2 } }).state.selection.main.head).toBe(8)   // Home on the item
  })
  it('a step left from the words goes to the line above', () => {
    const s = make('a\n- b\n', 4)
    expect(s.update({ selection: { anchor: 3 } }).state.selection.main.head).toBe(1)
  })
  it('a `- x` in code is text', () => {
    const s = make('```\n- x\n```\n', 0)
    expect(s.update({ selection: { anchor: 4 } }).state.selection.main.head).toBe(4)
  })
})

describe('Backspace in front of a list item\'s words', async () => {
  const { keymap } = await import('@codemirror/view')
  const { markdownKeymap } = await import('@codemirror/lang-markdown')
  const { listKeys } = await import('../note/src-lilak/liveedit.js')
  const press = (doc, head) => {
    const v = new EditorView({ state: EditorState.create({ doc, selection: { anchor: head },
      extensions: [markdown(), keymap.of(markdownKeymap), listKeys] }) })
    runScopeHandlers(v, new KeyboardEvent('keydown', { key: 'Backspace' }), 'editor')
    const out = v.state.doc.toString()
    v.destroy()
    return out
  }
  it('takes the marker, its space and the indent — no second press', () => {
    expect(press('- a\n  - b\n', 8)).toBe('- a\nb\n')
    expect(press('- a\n\t- [ ] b\n', 11)).toBe('- a\nb\n')
    expect(press('- b\n', 2)).toBe('b\n')
  })
})

describe('Enter inside a list item\'s paragraph', async () => {
  const { keymap } = await import('@codemirror/view')
  const { markdownKeymap } = await import('@codemirror/lang-markdown')
  const { listKeys } = await import('../note/src-lilak/liveedit.js')
  const enter = (doc, at) => {
    const v = new EditorView({ state: EditorState.create({ doc, selection: { anchor: doc.indexOf(at) },
      extensions: [markdown(), keymap.of(markdownKeymap), listKeys] }) })
    runScopeHandlers(v, new KeyboardEvent('keydown', { key: 'Enter' }), 'editor')
    const out = [v.state.doc.toString(), v.state.selection.main.head]
    v.destroy()
    return out
  }
  it('is one line break — no blank line, no renumbering', () => {
    const doc = '1. a\n\n2. b\n![[p.png]]\nWe understand that, with the peak\n\n3. c\n'
    const [out, head] = enter(doc, 'with the')
    expect(out).toBe('1. a\n\n2. b\n![[p.png]]\nWe understand that, \nwith the peak\n\n3. c\n')
    expect(head).toBe(out.indexOf('with the'))
  })
  it('on an item\'s marker line it still makes the next item', () => {
    expect(enter('1. a\n2. bc\n', 'c')[0]).toBe('1. a\n2. b\n3. c\n')
  })
})

describe('Backspace on a quote\'s `> `', async () => {
  const { keymap } = await import('@codemirror/view')
  const { markdownKeymap } = await import('@codemirror/lang-markdown')
  const { listKeys } = await import('../note/src-lilak/liveedit.js')
  const back = (doc, head) => {
    const v = new EditorView({ state: EditorState.create({ doc, selection: { anchor: head },
      extensions: [markdown(), keymap.of(markdownKeymap), listKeys] }) })
    runScopeHandlers(v, new KeyboardEvent('keydown', { key: 'Backspace' }), 'editor')
    const out = [v.state.doc.toString(), v.state.selection.main.head]
    v.destroy()
    return out
  }
  it('ends the quote: a blank line above, so the line is not the quote going on', () => {
    expect(back('> a\n> b\n', 6)).toEqual(['> a\n\nb\n', 5])
  })
  it('a quote\'s first line just loses its mark', () => {
    expect(back('x\n\n> a\n', 5)).toEqual(['x\n\na\n', 3])
  })
})

describe('Enter after a comma in a list item', async () => {
  const { keymap } = await import('@codemirror/view')
  const { markdownKeymap } = await import('@codemirror/lang-markdown')
  const { listKeys } = await import('../note/src-lilak/liveedit.js')
  it('the space after the comma does not ride into the new item', () => {
    const doc = '- a, b\n'
    const v = new EditorView({ state: EditorState.create({ doc, selection: { anchor: 4 },
      extensions: [markdown(), keymap.of(markdownKeymap), listKeys] }) })
    runScopeHandlers(v, new KeyboardEvent('keydown', { key: 'Enter' }), 'editor')
    expect(v.state.doc.toString()).toBe('- a,\n- b\n')
    v.destroy()
  })
})

describe('a new item of the same level (a bullet pressed)', async () => {
  const { itemAfter } = await import('../note/src-lilak/livemd.js')
  const after = (doc, line) => {
    const s = EditorState.create({ doc })
    const at = itemAfter(s, s.doc.line(line).from)
    return at && doc.slice(0, at.pos) + at.text + doc.slice(at.pos)
  }
  it('goes after the item and all under it', () => {
    expect(after('- a\n  - a1\n    more\n- b\n', 1)).toBe('- a\n  - a1\n    more\n- \n- b\n')
    expect(after('- a\n  - a1\n  - a2\n- b\n', 2)).toBe('- a\n  - a1\n  - \n  - a2\n- b\n')
  })
  it('numbers on, and a box makes a box', () => {
    expect(after('1. a\n2. b\n', 1)).toBe('1. a\n2. \n2. b\n')
    expect(after('- [x] a\n', 1)).toBe('- [x] a\n- [ ] \n')
  })
})

describe('Enter in a list', () => {
  it('adds one line, also where the first two items have an empty line between them', () => {
    const v = view('- a\n\n- b\n- c\n- d', [listEnter, markdown()])
    v.dispatch({ selection: { anchor: 12 } })                 // after `- c`
    expect(enter(v)).toBe(true)
    expect(v.state.doc.toString()).toBe('- a\n\n- b\n- c\n- \n- d')
    expect(v.state.selection.main.head).toBe(15)
    v.destroy()
  })
  it('keeps the numbers of the items below right', () => {
    const v = view('1. a\n\n2. b\n3. c', [listEnter, markdown()])
    v.dispatch({ selection: { anchor: 10 } })                 // after `2. b`
    expect(enter(v)).toBe(true)
    expect(v.state.doc.toString()).toBe('1. a\n\n2. b\n3. \n4. c')
    expect(v.state.selection.main.head).toBe(14)
    v.destroy()
  })
  it('leaves a line that is no list to the keys after it', () => {
    const v = view('words', [listEnter, markdown()])
    v.dispatch({ selection: { anchor: 5 } })
    expect(enter(v)).toBe(false)
    v.destroy()
  })
})
