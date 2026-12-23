import { describe, it, expect } from 'vitest'
import { MATH, dollarMath, mathFences } from '../note/src-lilak/marks.js'

describe('LaTeX math spellings', () => {
  it('\\( \\) and \\[ \\] become dollars for the renderer, code left alone', () => {
    expect(dollarMath('E = \\(7.401\\ \\mathrm{MeV/u}\\) here')).toBe('E = $7.401\\ \\mathrm{MeV/u}$ here')
    expect(dollarMath('\\[\nx^2\n\\]')).toBe('$$\nx^2\n$$')
    expect(dollarMath('`\\(x\\)`')).toBe('`\\(x\\)`')
  })
  it('the editor finds them', () => {
    const m = [...'a \\(x\\) b \\[y\\]'.matchAll(MATH)]
    expect(m.map((x) => x[3] ?? x[4])).toEqual(['x', 'y'])
  })
  it('a \\[ … \\] block is a formula block', () => {
    expect(mathFences('a\n\\[\nx\n\\]\nb')).toEqual([[2, 4]])
    expect(mathFences('$$\nx\n$$')).toEqual([[1, 3]])
  })
})
