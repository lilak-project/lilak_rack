import { describe, it, expect } from 'vitest'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { Rendered } from '../note/src-lilak/reading.jsx'
import { cutPages as cut, plainRules, headingNumbers, numberHeadings, pageTexts, ruleLines, blankHeights, tagLine, mathFences, figureList, figureOf, isPicture, commentSpans, blankComments, dropComments, highlightSpans, keepBlanks, ownFiles, homeFiles, deckOf } from '../note/src-lilak/marks.js'

const b = (line, top, bottom, extra = {}) => ({ line, top, bottom, ...extra })
const INF = Infinity
const cutPages = (blocks, room) => cut(blocks, room).map(({ from, to }) => ({ from, to }))

describe('cutting a note into slides', () => {
  it('the title slide holds none of the body: the first line opens slide 2', () => {
    expect(cutPages([b(1, 0, 40), b(3, 50, 90)], 1000)).toEqual([{ from: 0, to: -1 }, { from: 1, to: INF }])
  })
  it('a block that would run past the page starts the next one', () => {
    expect(cutPages([b(1, 0, 10), b(2, 20, 60), b(4, 70, 110), b(6, 120, 160)], 100))
      .toEqual([{ from: 0, to: -1 }, { from: 1, to: 3 }, { from: 4, to: INF }])
  })
  it('`---` ends a slide and is on neither side', () => {
    expect(cutPages([b(1, 0, 10), b(2, 20, 40), b(3, 50, 52, { rule: true }), b(4, 60, 90)], 1000))
      .toEqual([{ from: 0, to: -1 }, { from: 1, to: 2 }, { from: 4, to: INF }])
  })
  it('a `---` before anything leaves the title slide on its own', () => {
    expect(cutPages([b(1, 0, 2, { rule: true }), b(2, 10, 30)], 1000))
      .toEqual([{ from: 0, to: -1 }, { from: 2, to: INF }])
  })
  it('a # heading starts a slide', () => {
    expect(cutPages([b(1, 0, 10), b(2, 20, 30), b(3, 40, 50, { h1: true }), b(4, 60, 70)], 1000))
      .toEqual([{ from: 0, to: -1 }, { from: 1, to: 2 }, { from: 3, to: INF }])
  })
  it('a block too tall for any page stays on its own, to be cut', () => {
    expect(cutPages([b(1, 0, 10), b(2, 20, 500), b(3, 510, 540)], 100))
      .toEqual([{ from: 0, to: -1 }, { from: 1, to: 1 }, { from: 2, to: 2 }, { from: 3, to: INF }])
  })
  it('a slide knows how much of its page it left empty', () => {
    expect(cut([b(1, 0, 10), b(2, 20, 50), b(4, 60, 70), b(6, 80, 400)], 100).map((p) => p.spare)).toEqual([0, 30, 0])
  })
  it('a slide is the lines it covers', () => {
    expect(pageTexts('a\nb\nc\nd', [{ from: 1, to: 2 }, { from: 4, to: INF }])).toEqual(['a\nb', 'd'])
  })
  it('headings number through the note, and code is not a heading', () => {
    const body = '# a\n## b\n### c\n## d\n```\n# no\n```\n# e\n### f'
    expect([...headingNumbers(body).values()]).toEqual(['1', '1.1', '1.1.1', '1.2', '2', '2.0.1'])
    expect(numberHeadings('# a\n\n## b\ntext')).toBe('# 1\u2002 a\n\n## 1.1\u2002 b\ntext')
    expect([...headingNumbers('## a\n## b').values()]).toEqual(['1', '2'])
  })
  it('the rules of a note, code blocks aside', () => {
    expect(ruleLines('a\n---\n```\n---\n```\n----')).toEqual([2, 6])
    // a `---` indented under a list item still ends the slide, and is read as a rule
    expect(ruleLines('- a\n  - b\n    ---\n# c')).toEqual([3])
    expect(plainRules('- a\n    ---\nc')).toBe('- a\n***\nc')
  })
  it('`---` under text is a rule, not a heading; in a fence it is code', () => {
    expect(plainRules('a\n---\n```\n---\n```')).toBe('a\n***\n```\n---\n```')
  })
})

describe('blankHeights', () => {
  const at = (body, caret = 0, starts = new Set()) => [...blankHeights(body.split('\n'), caret, starts)]
  it('is a line of space between plain text, and past the first one beside a list', () => {
    expect(at('a\n\n\nb')).toEqual([])
    expect(at('- a\n\n\nb')).toEqual([[2, 'line']])
  })
  it('keeps a run of space as it is when the caret comes onto a line of it', () => {
    // list, gap, two lines, list: the caret on either line takes nothing away
    expect(at('- a\n\n\n\n- b')).toEqual([[2, 'line']])
    expect(at('- a\n\n\n\n- b', 3)).toEqual([[2, 'line']])
    expect(at('- a\n\n\n\n- b', 4)).toEqual([[2, 'line']])
    // …and on the first one, the line that ends the list: it is a line as well
    expect(at('- a\n\n\n\n- b', 2)).toEqual([[2, 'line']])
    expect(at('- a\n\nb', 2)).toEqual([[2, 'line']])
  })
  it('adds a line for every Enter at the foot of a slide', () => {
    // `- a`, three empty lines, the next slide: the caret on the last of them
    // has the two above it drawn as lines, as they will be once it is typed on
    const foot = [...blankHeights('- a\n\n\n\n# B'.split('\n'), 4, new Set([5]))]
    // — and the caret's own laid over the slide's rest, in no room (`here`)
    expect(foot).toEqual([[2, 'line'], [4, 'here']])
  })
  it('is a line beside a heading, nothing where a slide ends', () => {
    expect(at('# h\n\na\n\n# i')).toEqual([])
    expect(at('# h\n\na\n\n# i', 2)).toEqual([])
    expect(keepBlanks('a\n\n### h\n\nb')).toBe('a\n&nbsp;\n### h\n&nbsp;\nb')
    expect(at('# h\n\n- a')).toEqual([[2, 'line']])
    expect(at('a\n\nb', 0, new Set([3]))).toEqual([[2, 'none']])
    expect(at('a\n\n---\n')).toEqual([[2, 'none'], [4, 'none']])
  })
  it('leaves the caret\'s line alone', () => {
    expect(at('a\n\nb', 2)).toEqual([])
    expect(at('\na', 1)).toEqual([[1, 'idle']])
  })
  it('draws the lines round an empty caret line as they will be once it has words: typing moves nothing', () => {
    const typing = (body, caret) => new Map(at(body, caret))
    // a, two empty lines, the caret on the third: the first is a paragraph gap,
    // the second a line of space — as with the words typed — and the caret's line drawn.
    const before = typing('a\n\n\n\n', 4)
    const after = typing('a\n\n\nx\n', 4)
    expect(before.get(2)).toBe(after.get(2))
    expect(before.get(3)).toBe(after.get(3))
    expect(before.get(5)).toBe(after.get(5))
    expect(before.get(4)).toBe(after.get(4))       // at the end of the note it is a line of space already
    expect(typing('a\n\nb', 2).size).toBe(0)
  })
  it('keeps the empty lines at the end of the note as lines: a slide of them stays a slide', () => {
    // with the caret elsewhere: all lines but the closing newline's
    expect(at('a\n\n\n\n', 1)).toEqual([[5, 'none']])
    // after a list, the first ends the list and is a line as well — when there is space after it
    expect(at('- a\n\n\n\n', 1)).toEqual([[2, 'line'], [5, 'none']])
    expect(at('- a\n\n', 1)).toEqual([[2, 'none'], [3, 'none']])
  })
  it('draws nothing for the empty lines at a slide\'s foot, though words follow on the next slide', () => {
    expect(at('a\n\n\n\nb', 0, new Set([5]))).toEqual([[2, 'none'], [3, 'none'], [4, 'none']])
    expect(at('a\n\n\n\nb', 0)).toEqual([])      // same slide: a gap, then lines of space
  })
  it('counts a ``` as nothing and the empty lines inside one as lines', () => {
    // the empty line after the block is a line (keepBlanks: a paragraph), so the foot has its .5em
    expect(at('```\nx\n\ny\n```\n\nz')).toEqual([[1, 'none'], [5, 'gap']])
    expect(keepBlanks('a\n\n```\nx\n```\n\nb')).toBe('a\n&nbsp;\n```\nx\n```\n&nbsp;\nb')
    expect(at('```\nx\n```\nz')).toEqual([[1, 'none'], [3, 'gap']])
    expect(at('z\n```\nx\n```')).toEqual([[2, 'gap'], [4, 'none']])
  })
  it('keeps a ``` the same height with the caret in its block', () => {
    expect(at('```\nx\n```', 2)).toEqual([[1, 'none'], [3, 'none']])
  })
  it('takes the tags that open a note off the title slide', () => {
    const lines = '#a #b\n\n부제'.split('\n')
    expect([...blankHeights(lines, 3, new Set(), true)].sort()).toEqual([[1, 'none'], [2, 'none']])
    expect([...blankHeights(lines, 1, new Set(), true)].sort()).toEqual([[1, 'idle'], [2, 'idle']])
  })
})

describe('what the show and the editor both read', () => {
  it('passes tags over when it looks for the title slide\'s line', () => {
    expect(cutPages([b(1, 0, 10, { tags: true }), b(2, 20, 30), b(5, 40, 50)], 100))
      .toEqual([{ from: 0, to: -1 }, { from: 2, to: INF }])
  })
  it('leaves the title alone when the first line is empty or a # heading', () => {
    const alone = { from: 0, to: -1 }
    expect(cutPages([b(2, 0, 10), b(3, 20, 30)], 100)).toEqual([alone, { from: 2, to: INF }])
    expect(cutPages([b(1, 0, 10, { h1: true }), b(3, 20, 30)], 100)).toEqual([alone, { from: 1, to: INF }])
    expect(cutPages([b(1, 0, 10, { tags: true }), b(3, 20, 30)], 100)).toEqual([alone, { from: 3, to: INF }])
  })
  it('knows a line of tags', () => {
    expect(tagLine('#a #b/c')).toBe(true)
    expect(tagLine('#a 글')).toBe(false)
    expect(tagLine('# 제목')).toBe(false)
    expect(tagLine('')).toBe(false)
  })
  it('finds $$ blocks that are closed and outside code', () => {
    expect(mathFences('$$\nx\n$$\n```\n$$\n```\n$$\ny')).toEqual([[1, 3]])
  })
  it('tells a picture by its address', () => {
    expect(['a.png', 'a.png?x=1', 'https://x/img'].map(isPicture)).toEqual([true, true, true])
    expect(['a.pdf', 'foo', 'https://x/a.pdf'].map(isPicture)).toEqual([false, false, false])
  })
  it('numbers both spellings of a picture, and none in code', () => {
    expect(figureList('![[a.png]]\n`![[b.png]]`\n![글](c.png)\n![글](d.pdf)').map((f) => [f.n, f.line, f.name]))
      .toEqual([[1, 1, 'a.png'], [2, 3, 'c.png']])
  })
  it('rewrites a width in the spelling it was written in', () => {
    expect(figureOf('![[a.png|40]]').sized(300)).toBe('![[a.png|300]]')
    expect(figureOf('![[a.png|40]]').sized(0)).toBe('![[a.png]]')
    expect(figureOf('![글|40](a.png)').sized(300)).toBe('![글|300](a.png)')
  })
  it('asks for files by name and leaves addresses alone', () => {
    const f = (n) => `/f/${n}`
    expect(figureOf('![글](my%20a.png)').url(f)).toBe('/f/my a.png')
    expect(figureOf('![글](https://x/a.png)').url(f)).toBe('https://x/a.png')
  })
})

describe('%% comments and ==highlights==', () => {
  const said = (t) => t.map(([a, b], i) => b - a + i)
  it('finds comments over lines, and none in code', () => {
    expect(commentSpans('a %%b%% c')).toEqual([[2, 7]])
    expect(commentSpans('%%a\nb%%')).toEqual([[0, 7]])
    expect(commentSpans('`%%a%%`\n```\n%%b%%\n```')).toEqual([])
  })
  it('keeps every position, or at least every line', () => {
    expect(blankComments('a %%b%% c')).toBe('a       c')
    expect(dropComments('a\n%%b\nc%%\nd')).toBe('a\n\n\nd')
  })
  it('does not number a picture nobody will see', () => {
    expect(figureList('%%![[a.png]]%%\n![[b.png]]').map((f) => [f.n, f.name])).toEqual([[1, 'b.png']])
  })
  it('highlights words and leaves the other uses of == alone', () => {
    expect(highlightSpans('a ==b c== d')).toEqual([[2, 9]])
    for (const t of ['a == b == c', '=====', '$a==b$ $c==d$', 'https://x/?a==&b==', '`==a==`', '%%==a==%%']) {
      expect(highlightSpans(t)).toEqual([])
    }
    expect(said(highlightSpans('==a== ==b=='))).toEqual([5, 6])
  })
  it('draws them on the page', () => {
    const html = renderToStaticMarkup(createElement(Rendered, null, '앞 ==**굵게** a[b]== %%숨김%% 뒤'))
    expect(html).toContain('<mark class="nt-hl"><strong>굵게</strong> a[b]</mark>')
    expect(html).not.toContain('숨김')
    expect(html).not.toContain('%%')
  })
})

describe('empty lines on a slide', () => {
  it('between plain text every empty line is a line of space, as it is while typed on', () => {
    expect(keepBlanks('A\n\nB')).toBe('A\n&nbsp;\nB')
    expect(keepBlanks('A\n\n\n\nB')).toBe('A\n&nbsp;\n&nbsp;\n&nbsp;\nB')
    const h = blankHeights(['A', '', '', '', 'B'], 0, new Set())
    expect([h.get(2), h.get(3), h.get(4)]).toEqual([undefined, undefined, undefined])
    expect(blankHeights(['A', '', 'B'], 2, new Set()).get(2)).toBe(undefined)   // the same, caret on it or not
  })
  it('beside a list, quote, table or heading the first empty line still ends the block', () => {
    expect(keepBlanks('- a\n\n\nB')).toBe('- a\n\n&nbsp;\nB')
    expect(keepBlanks('> q\n\nB')).toBe('> q\n\nB')
    expect(keepBlanks('A\n\n| x | y |\n|---|---|')).toBe('A\n\n| x | y |\n|---|---|')
    expect(keepBlanks('A\n\nx | y\n--|--')).toBe('A\n\nx | y\n--|--')
    expect(keepBlanks('A\n\n![p](a.png)')).toBe('A\n\n![p](a.png)')
  })
  it('at the end too (all but the closing newline), not around a ---, after the opening tags or in code', () => {
    expect(keepBlanks('A\n\n\n')).toBe('A\n&nbsp;\n&nbsp;\n')
    expect(keepBlanks('A\n')).toBe('A\n')
    expect(keepBlanks('- a\n\n\n\n')).toBe('- a\n\n&nbsp;\n&nbsp;\n')
    expect(keepBlanks('A\n\n\n---\n\n\nB')).toBe('A\n\n\n---\n\n\nB')
    expect(keepBlanks('#t\n\n\nA')).toBe('#t\n\n\nA')
    expect(keepBlanks('```\nx\n\n\ny\n```')).toBe('```\nx\n\n\ny\n```')
  })
  it('the show draws them', () => {
    const html = renderToStaticMarkup(createElement(Rendered, null, keepBlanks('A\n\n\n\nB')))
    expect(html).toContain(' ')
  })
})

describe('pictures on the line under a list item', () => {
  const html = (md) => renderToStaticMarkup(createElement(Rendered, { lines: true, figures: 0 }, md))
  it('stand after the list, not in its last item, as the editor draws them', () => {
    const h = html('- Prob > 70 %\n![[a.png|440]] ![[b.png|439]]\n\nEND')
    expect(h).toMatch(/<\/ul>\s*<p[^>]*data-line="2"/)
    expect(h.match(/<li[\s\S]*?<\/li>/)[0]).not.toContain('<img')
  })
  it('split a list they stand in the middle of, the numbers going on', () => {
    const h = html('1. one\n![[a.png]]\n2. two')
    expect(h).toMatch(/<\/ol>\s*<p[^>]*>[\s\S]*<img[\s\S]*<\/p>\s*<ol start="2"/)
  })
  it('leave a picture written in the item\'s own line where it is', () => {
    expect(html('- see ![[a.png]] here').match(/<li[\s\S]*?<\/li>/)[0]).toContain('<img')
  })
})

describe('picture lines between notes', () => {
  it('say their note going out, and lose it coming home', () => {
    const out = ownFiles('a ![[x.png|440]] ![[o/y.png]] ![b](z.png)', 'ha')
    expect(out).toBe('a ![[ha/x.png|440]] ![[o/y.png]] ![b](z.png)')
    expect(homeFiles(out, 'ha')).toBe('a ![[x.png|440]] ![[o/y.png]] ![b](z.png)')
    expect(homeFiles(out, 'ho')).toBe(out)
  })
})

it('a PDF shown as slides: `|slides` names the PDF, nothing else is a deck', () => {
  expect(deckOf('talk.pdf|slides')).toBe('talk.pdf')
  expect(deckOf('talk.pdf')).toBe(null)
  expect(deckOf('a.png|400')).toBe(null)
  expect(figureOf('![[my talk.pdf|slides]]').url((x) => x)).toBe('my talk.pdf')
})
