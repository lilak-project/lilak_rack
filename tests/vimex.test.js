import { describe, it, expect } from 'vitest'
import { bufferAt } from '../note/src-lilak/vimex.js'
import { lineDiff, ghostAt, reviewMarks, whereOf } from '../note/src-lilak/tools/rounds.jsx'

describe('vim buffers (#9 stage 2)', () => {
  const tabs = [{ id: 'item:a', label: '빔 시험' }, { id: 'item:b', label: 'Plan' }, { id: 'pdf:a', label: 'a.pdf' }]
  it('picks by number and by name', () => {
    expect(bufferAt(tabs, '2')).toBe(1)
    expect(bufferAt(tabs, '9')).toBe(-1)
    expect(bufferAt(tabs, 'plan')).toBe(1)
    expect(bufferAt(tabs, '시험')).toBe(0)
    expect(bufferAt(tabs, 'nope')).toBe(-1)
  })
})

describe('review stage 3 (#6)', () => {
  it('diffs lines', () => {
    const d = lineDiff('a\nb\nc', 'a\nB\nc\nd')
    expect(d.map((x) => x.t + x.text)).toEqual(['samea', 'goneb', 'newB', 'samec', 'newd'])
  })
  it('finds where gone words stood', () => {
    const body = 'The beam was 6 MeV.\n'
    expect(ghostAt(body, { before: 'The beam was 6 MeV.', after: '\n' })).toBe(19)
    expect(ghostAt(body, { before: 'xx', after: 'MeV.' })).toBe(15)
    expect(ghostAt(body, { before: 'xx', after: 'yy' })).toBe(null)
    // both sides changed: what is left of them
    expect(ghostAt('The beam was 6 MeV. Next run.', { before: 'was 5 MeV. It ', after: ' well. Next run.' })).toBe(18)
  })
  it('marks open, gone and accepted reviews', () => {
    const body = 'The beam was 6 MeV.\n'
    const round = { id: 'R' }
    const rs = [
      { id: 'c', state: 'open', kind: 'comment', anchor: { level: 'range', quote: 'beam', before: 'The ', after: ' was' } },
      { id: 'g', state: 'open', kind: 'comment', anchor: { level: 'range', quote: ' It worked well.', before: '6 MeV.', after: '\n' } },
      { id: 's', state: 'accepted', kind: 'suggest', round: 'R', text: '6 MeV', original: '5 MeV', anchor: { level: 'range', quote: '5 MeV', before: 'The beam was ', after: '. It' } },
    ]
    const m = reviewMarks(body, rs, round)
    expect(m.find((x) => x.id === 'c')).toMatchObject({ from: 4, to: 8, kind: 'comment' })
    expect(m.find((x) => x.id === 'g')).toMatchObject({ from: 19, to: 19, kind: 'gone', text: ' It worked well.' })
    expect(m.filter((x) => x.id === 's').map((x) => x.kind)).toEqual(['was', 'accepted'])
    expect(reviewMarks(body, rs, null).some((x) => x.id === 's')).toBe(false)   // only while its round is open
    expect(whereOf(body, rs[2])).toBe(13)
  })
})

describe('/vim only from the portal round this page (2026-11-30 review)', async () => {
  const { vimSays } = await import('../note/src-lilak/vimex.js')
  it('takes the frame around it or the page itself, not another window of the origin', () => {
    const o = window.location.origin
    expect(vimSays({ data: { lilakVim: true }, origin: o, source: window.parent })).toBe(true)
    expect(vimSays({ data: { lilakVim: false }, origin: o, source: window })).toBe(true)
    expect(vimSays({ data: { lilakVim: true }, origin: o, source: {} })).toBe(false)
    expect(vimSays({ data: { lilakVim: true }, origin: 'https://elsewhere.example', source: window.parent })).toBe(false)
  })
})
