import { describe, expect, it } from 'vitest'
import { sentences, unitAt, pickMore } from '../note/src-lilak/units.js'

const T = 'The beam was 5 MeV. It worked well!\nNext line\n\n둘째 문단의 첫 문장. 그리고 둘째.\n'

describe('the units a review picks by', () => {
  it('sentences: at . ! ? and a space, and at a line end', () => {
    expect(sentences(T).map(([a, b]) => T.slice(a, b))).toEqual(
      ['The beam was 5 MeV.', 'It worked well!', 'Next line', '둘째 문단의 첫 문장.', '그리고 둘째.'])
  })
  it('a word, a sentence, a paragraph, the whole', () => {
    const at = T.indexOf('beam') + 1
    expect(T.slice(...unitAt(T, at, 'word'))).toBe('beam')
    expect(T.slice(...unitAt(T, at, 'sentence'))).toBe('The beam was 5 MeV.')
    expect(T.slice(...unitAt(T, at, 'paragraph'))).toBe('The beam was 5 MeV. It worked well!\nNext line')
    expect(unitAt(T, T.indexOf('\n\n') + 1, 'paragraph')).toBe(null)
    expect(unitAt(T, 3, 'doc')).toEqual([0, T.length])
    expect(T.slice(...unitAt(T, T.indexOf('문단') + 1, 'word'))).toBe('문단의')
  })
  it('a unit that joins on is added; one apart starts again', () => {
    const s1 = unitAt(T, 1, 'sentence'), s2 = unitAt(T, T.indexOf('It'), 'sentence')
    expect(T.slice(...pickMore(T, s1, s2))).toBe('The beam was 5 MeV. It worked well!')
    const far = unitAt(T, T.indexOf('그리고'), 'sentence')
    expect(pickMore(T, s1, far)).toEqual(far)
  })
})
