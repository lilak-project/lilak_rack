import { describe, expect, it } from 'vitest'
import { parseBoard } from '../note/src-lilak/marks.js'

describe('parseBoard', () => {
  it('reads boxes, their options and their words', () => {
    const b = parseBoard('720x405', '[box 66 0 182.4 23 18 center middle]\n**CsI**\n\n- a\n[box -1 30 127 134 crop=11.1,34.9,36.4,23.5]\n![[gs-2-1.jpg]]\n')
    expect([b.w, b.h]).toEqual([720, 405])
    expect(b.boxes[0]).toMatchObject({ x: 66, y: 0, w: 182.4, h: 23, size: 18, align: 'center', anchor: 'middle', md: '**CsI**\n\n- a', pic: null })
    expect(b.boxes[1]).toMatchObject({ x: -1, crop: [11.1, 34.9, 36.4, 23.5], pic: 'gs-2-1.jpg' })
  })
  it('has a size when the fence gives none, and drops words before any box', () => {
    const b = parseBoard('', 'loose\n[box 0 0 10 10]\nx')
    expect([b.w, b.h, b.boxes.length, b.boxes[0].md]).toEqual([960, 540, 1, 'x'])
  })
})
