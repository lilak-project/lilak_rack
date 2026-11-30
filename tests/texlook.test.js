import { describe, expect, it } from 'vitest'
import { texMarks } from '../note/src-lilak/texlook.js'

const kinds = (t) => texMarks(t).map((m) => m.kind + (m.from != null ? `@${m.from}-${m.to}` : ''))

describe('a LaTeX line, as it reads', () => {
  it('a heading: the command goes, the title stays', () => {
    expect(texMarks('\\section{Intro}')).toEqual([
      { kind: 'head', level: 1 }, { kind: 'hide', from: 0, to: 9 }, { kind: 'hide', from: 14, to: 15 }])
  })
  it('bold, a cite, a formula, an item', () => {
    const m = texMarks('\\item \\textbf{x} as in \\cite{a, b} with $E=mc^2$')
    expect(m.map((x) => x.kind)).toEqual(['item', 'hide', 'style', 'hide', 'chip', 'math'])
    expect(m.find((x) => x.kind === 'chip').keys).toEqual(['a', 'b'])
    expect(m.find((x) => x.kind === 'math').tex).toBe('E=mc^2')
  })
  it('a comment is dimmed, and nothing in it is read', () => {
    expect(kinds('x % \\textbf{no}')).toEqual(['comment@2-15'])
    expect(kinds('100\\% sure')).toEqual([])
  })
  it('braces that run onto the next line are left as written', () => {
    expect(kinds('\\textbf{open')).toEqual([])
  })
  it('an environment is a label', () => {
    expect(texMarks('\\begin{figure}[t]')[0]).toMatchObject({ kind: 'env', name: 'figure', end: false })
  })
})

describe('a review round finds what was picked (tools/rounds.jsx)', async () => {
  const { locateRange } = await import('../note/src-lilak/tools/rounds.jsx')
  it('the place whose surroundings match, of several', () => {
    const body = 'a 5 MeV b\nc 5 MeV d\n'
    expect(locateRange(body, { quote: '5 MeV', before: 'c ', after: ' d' })).toEqual([12, 17])
    expect(locateRange(body, { quote: '5 MeV', before: 'a ', after: ' b' })).toEqual([2, 7])
    expect(locateRange(body, { quote: 'gone' })).toBe(null)
  })
})

describe('one review box: a suggestion and why, or a comment (2026-11-30)', async () => {
  const { reviewOf, reviewMarks } = await import('../note/src-lilak/tools/rounds.jsx')
  it('sends what is written, and nothing for a box left as it started', () => {
    expect(reviewOf({ comment: ' why ', suggest: 'TWO', quote: 'two' })).toEqual({ kind: 'suggest', text: 'TWO', why: 'why' })
    expect(reviewOf({ comment: 'just this', suggest: 'two', quote: 'two' })).toEqual({ kind: 'comment', text: 'just this' })
    expect(reviewOf({ comment: '', suggest: '', quote: 'two' })).toBe(null)
    expect(reviewOf({ comment: 'gone', suggest: 'x', del: true, quote: 'two' })).toEqual({ kind: 'delete', text: '', why: 'gone' })
  })
  it('keeps a faint mark where a refused one\'s words still stand', () => {
    const r = { id: 'a', kind: 'suggest', state: 'rejected', text: 'X', anchor: { level: 'range', quote: 'two', before: 'one ', after: ' three' } }
    expect(reviewMarks('one two three', [r], null)).toEqual([{ from: 4, to: 7, kind: 'rejected', id: 'a' }])
  })
})
